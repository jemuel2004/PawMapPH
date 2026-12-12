// The basics: the API answers, says clearly what is wrong with a bad request, keeps its
// pages of results in order, and shows visitors only what is public.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { start } from "./support/harness.mjs";

let t;
let admin;
let visitor;
/** A protected species with one record, next to an ordinary one. */
let eagle;
before(async () => {
  t = await start();
  admin = await t.signedIn("admin");
  visitor = t.browser();
  const [source] = await t.sql`SELECT id FROM data_sources WHERE slug = 'pawmap-community'`;
  const species = await t.sql`
    INSERT INTO species ${t.sql([
      { scientific_name: "Pithecophaga jefferyi", slug: "pithecophaga-jefferyi", common_name: "Philippine Eagle", is_sensitive: true, observation_count: 1 },
      { scientific_name: "Passer montanus", slug: "passer-montanus", common_name: "Eurasian Tree Sparrow", is_sensitive: false, observation_count: 1 },
    ])} RETURNING id, scientific_name, is_sensitive`;
  const places = [{ latitude: 14.612345, longitude: 121.034567 }, { latitude: 14.598765, longitude: 120.987654 }];
  const rows = await t.sql`
    INSERT INTO observations ${t.sql(species.map((s, i) => ({
      species_id: s.id, scientific_name: s.scientific_name, observed_on: "2026-01-05", ...places[i], locality: "Behind the old church",
      source_id: source.id, source_record_id: `api-${i}`, verification_status: "verified", is_sensitive: s.is_sensitive,
    })))} RETURNING id::text, scientific_name`;
  eagle = rows.find((r) => r.scientific_name === "Pithecophaga jefferyi").id;
});
after(() => t?.stop());

describe("health and errors", () => {
  it("reports the database as reachable", async () => {
    const { status, data } = await visitor.get("/health");
    assert.equal(status, 200);
    assert.equal(data.database, "ok");
  });

  it("answers what it can't handle with a message, not a page of code", async () => {
    const send = (body, type = "application/json") => fetch(`http://127.0.0.1:${t.port}/api/auth/login`, { method: "POST", headers: { "content-type": type }, body });
    const tries = {
      "an unknown address": [await fetch(`http://127.0.0.1:${t.port}/api/does-not-exist`), 404],
      "broken JSON": [await send('{"email":'), 400],
      "a body that is too large": [await send(JSON.stringify({ email: "x".repeat(3_000_000) })), 413],
    };
    for (const [what, [res, expected]] of Object.entries(tries)) {
      assert.equal(res.status, expected, what);
      const data = await res.json();
      assert.ok(data.error && data.code, what);
      assert.doesNotMatch(JSON.stringify(data), /node_modules|at \w+ \(/, what);
    }
  });

  it("keeps the technical details of its headers to itself", async () => {
    const { res } = await visitor.get("/health");
    assert.equal(res.headers.get("x-powered-by"), null);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
  });
});

describe("signing in and out", () => {
  it("treats visitors as signed out", async () => {
    assert.equal((await visitor.get("/auth/me")).data.user, null);
    for (const address of ["/admin/dashboard", "/account/overview", "/rescuer/dashboard", "/shelter/dashboard", "/notifications"]) {
      assert.equal((await visitor.get(address)).status, 401, address);
    }
  });

  it("gives the browser a cookie that scripts can't read, and ends it on the server", async () => {
    const person = await t.person();
    const browser = t.browser();
    const { res } = await browser.signIn(person.email, person.password);
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("pawmap_session="));
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    const kept = `pawmap_session=${browser.jar.get("pawmap_session")}`;
    await browser.post("/auth/logout");
    assert.equal((await visitor.get("/auth/me", { cookie: kept })).data.user, null, "the old cookie no longer works");
  });
});

describe("lists", () => {
  it("come in pages that don't repeat or skip anyone", async () => {
    await Promise.all(Array.from({ length: 28 }, () => t.person("client", { full_name: "Same Name" })));
    const first = (await admin.get("/admin/users?size=25&sort=name")).data;
    const second = (await admin.get("/admin/users?size=25&sort=name&page=2")).data;
    assert.equal(first.rows.length, 25);
    assert.ok(second.rows.length > 0);
    const ids = [...first.rows, ...second.rows].map((u) => u.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(first.total, ids.length);
  });

  it("never include password hashes", async () => {
    const { rows } = (await admin.get("/admin/users")).data;
    const one = (await admin.get(`/admin/users/${rows[0].id}`)).data;
    assert.doesNotMatch(JSON.stringify([rows, one]), /password_hash|scrypt\$/);
  });

  it("work on an empty system", async () => {
    const dashboard = await admin.get("/admin/dashboard");
    assert.equal(dashboard.status, 200);
    assert.equal(dashboard.data.s.records, 2);
    const analytics = await admin.get("/admin/analytics?period=12m");
    assert.equal(analytics.status, 200);
    assert.ok(Array.isArray(analytics.data.rescue.trend));
  });

  it("answer an address that doesn't lead anywhere with 400 or 404", async () => {
    assert.equal((await admin.get("/admin/users/not-a-uuid")).status, 400);
    assert.equal((await admin.get("/admin/records/999999999")).status, 404);
  });
});

describe("what visitors see", () => {
  it("is the directory, the species search and the map", async () => {
    await t.sql`
      INSERT INTO shelters (slug, name, verification_status, verification_note, latitude, longitude)
      VALUES ('open-door', 'Open Door Shelter', 'verified', 'Called them on Monday', 14.6, 121), ('hidden', 'Hidden Shelter', 'suspended', NULL, 14.6, 121)`;
    const { results } = (await visitor.get("/directory/locator")).data;
    assert.deepEqual(results.map((r) => r.slug), ["open-door"]);
    const { status, data } = await visitor.get("/directory/shelters/open-door");
    assert.equal(status, 200);
    for (const key of ["verification_note", "verified_by", "created_by"]) assert.ok(!(key in data.shelter), `${key} stays inside`);
    assert.equal((await visitor.get("/directory/shelters/hidden")).status, 404);

    const found = (await visitor.get("/species/search?q=eagle")).data;
    assert.deepEqual(found.map((s) => s.slug), ["pithecophaga-jefferyi"]);
    const { res } = await visitor.get("/tiles/observations/5/26/14");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "application/vnd.mapbox-vector-tile");
    assert.equal((await visitor.get("/map/observations/count")).data.count, 2);
  });

  it("never holds the exact place of a protected species", async () => {
    const answers = await Promise.all([
      visitor.get(`/records/${eagle}`),
      visitor.get("/records/at?lng=121.034567&lat=14.612345&z=15"),
      visitor.get("/species/by-slug/pithecophaga-jefferyi"),
    ]);
    for (const { data } of answers) assert.doesNotMatch(JSON.stringify(data), /14\.6123|121\.0345|old church/);
    assert.equal((await visitor.get(`/records/${eagle}/position`)).status, 401);
  });

  it("shows rescue cases only roughly where they are", async () => {
    const reporter = await t.person();
    await t.sql`
      INSERT INTO rescue_reports (reporter_id, animal_type, situation, urgency, description, latitude, longitude, contact_name, contact_phone, status)
      VALUES (${reporter.id}, 'dog', 'injured', 'high', 'A hurt dog beside the road.', 14.654321, 121.054321, 'Ana Reyes', '09171234567', 'approved')`;
    const rough = await visitor.get("/map/rescues");
    assert.equal(rough.data.features.length, 1);
    assert.doesNotMatch(JSON.stringify(rough.data), /14\.654321|Ana Reyes|0917/);
    const exact = (await admin.get("/map/rescues")).data.features[0].geometry.coordinates;
    assert.deepEqual(exact, [121.054321, 14.654321]);
  });
});
