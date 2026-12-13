// Finding and downloading data, pins on the map, and photos: searches that ignore accents,
// downloads that hold what their list shows, protected species that can't be traced through a
// filter, and files that never outlive the record they belong to.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { start, waitFor } from "./support/harness.mjs";

let t;
let admin;
let visitor;

// Next to the square of land every test has (see harness.mjs), two towns that both have a "Poblacion".
const LAS_PINAS = { code: "1380200000", latitude: 14.1, longitude: 121.65 };
const SAN_ESTEBAN = { code: "1380300000", latitude: 14.1, longitude: 121.85 };
const TEST_CITY = { code: "1380600000", latitude: 14.55, longitude: 121.02 };
const AT_SEA = { latitude: 8.5, longitude: 118 };

before(async () => {
  t = await start();
  await t.sql.unsafe(`
    INSERT INTO cities (code, province_code, region_code, name, kind, geom, centroid) VALUES
      ('${LAS_PINAS.code}', '1380000000', '1300000000', 'City of Las Piñas', 'city', ST_Multi(ST_MakeEnvelope(121.6, 14, 121.7, 14.2, 4326)), ST_SetSRID(ST_MakePoint(121.65, 14.1), 4326)),
      ('${SAN_ESTEBAN.code}', '1380000000', '1300000000', 'San Esteban', 'municipality', ST_Multi(ST_MakeEnvelope(121.8, 14, 121.9, 14.2, 4326)), ST_SetSRID(ST_MakePoint(121.85, 14.1), 4326));
    INSERT INTO barangays (code, city_code, name, geom, centroid) VALUES
      ('1380200001', '${LAS_PINAS.code}', 'Poblacion', ST_Multi(ST_MakeEnvelope(121.6, 14, 121.7, 14.1, 4326)), ST_SetSRID(ST_MakePoint(121.65, 14.05), 4326)),
      ('1380200002', '${LAS_PINAS.code}', 'Santo Niño', ST_Multi(ST_MakeEnvelope(121.6, 14.1, 121.7, 14.2, 4326)), ST_SetSRID(ST_MakePoint(121.65, 14.15), 4326)),
      ('1380300001', '${SAN_ESTEBAN.code}', 'Poblacion', ST_Multi(ST_MakeEnvelope(121.8, 14, 121.9, 14.2, 4326)), ST_SetSRID(ST_MakePoint(121.85, 14.1), 4326));`);
  admin = await t.signedIn("admin");
  visitor = t.browser();
});
after(() => t?.stop());

/** The rows of a CSV download, as objects. */
async function csv(browser, address) {
  const { status, res } = await browser.get(address);
  assert.equal(status, 200, address);
  const [head, ...lines] = (await res.text()).replace(/^﻿/, "").trim().split(/\r?\n/);
  const cells = (line) => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => m[1]?.replaceAll('""', '"') ?? m[2]);
  return lines.map((line) => Object.fromEntries(cells(head).map((key, i) => [key, cells(line)[i]])));
}

describe("searching", () => {
  const places = async (q) => (await visitor.get(`/geo?op=search&q=${encodeURIComponent(q)}`)).data.map((p) => `${p.name}, ${p.parent}`);

  it("finds towns and barangays the way people type them, even without the outside map service", async () => {
    assert.equal((await places("las pinas"))[0], "City of Las Piñas, Test Province");
    assert.equal((await places("LAS PIÑAS"))[0], "City of Las Piñas, Test Province");
    assert.deepEqual(await places("poblacion san esteban"), ["Poblacion, San Esteban, Test Province"]);
    assert.deepEqual(await places("Brgy. Sto. Nino, Las Pinas"), ["Santo Niño, City of Las Piñas, Test Province"]);
    assert.deepEqual(await places("%"), []);
  });

  it("gives every area a point to show, even one without a stored centre", async () => {
    // The harness's Test City and Test Barangay have outlines but no centroid.
    const hits = (await visitor.get("/geo?op=search&q=test")).data;
    assert.ok(hits.length >= 2);
    for (const hit of hits) assert.ok(Number.isFinite(hit.lat) && Number.isFinite(hit.lng), `${hit.name} has no point`);
    const city = hits.find((h) => h.name === "Test City");
    assert.ok(city.lng > 120.5 && city.lng < 121.5 && city.lat > 14 && city.lat < 15, "the point lies inside the area");
  });

  it("finds people and places whatever the accents", async () => {
    await t.person("client", { full_name: "José Muñoz" });
    await t.sql`INSERT INTO vet_services (slug, name, service_type, address, latitude, longitude, verification_status) VALUES ('nino', 'Santo Niño Animal Clinic', 'vet_clinic', 'Peñafrancia Avenue', 14.6, 121, 'verified')`;
    for (const q of ["munoz", "JOSE", "José"]) assert.equal((await admin.get(`/admin/users?q=${encodeURIComponent(q)}`)).data.total, 1, q);
    for (const q of ["nino animal", "penafrancia", "Peñafrancia"]) assert.equal((await admin.get(`/admin/services?q=${encodeURIComponent(q)}`)).data.total, 1, q);
    for (const q of ["100%", "_"]) assert.equal((await admin.get(`/admin/services?q=${encodeURIComponent(q)}`)).data.total, 0, `${q} isn't a wildcard`);
  });
});

describe("animal records", () => {
  let staff;
  before(async () => {
    const [source] = await t.sql`SELECT id FROM data_sources WHERE slug = 'pawmap-community'`;
    const [eagle, sparrow] = await t.sql`
      INSERT INTO species ${t.sql([
        { scientific_name: "Pithecophaga jefferyi", slug: "pithecophaga-jefferyi", common_name: "Philippine Eagle", is_sensitive: true },
        { scientific_name: "Passer montanus", slug: "passer-montanus", common_name: "Eurasian Tree Sparrow", is_sensitive: false },
      ])} RETURNING id, scientific_name, common_name, is_sensitive`;
    const record = (s, i, values) => ({
      species_id: s.id, scientific_name: s.scientific_name, common_name: null, observed_on: `20${10 + i}-03-01`, latitude: LAS_PINAS.latitude, longitude: LAS_PINAS.longitude,
      region_code: "1300000000", province_code: "1380000000", city_code: LAS_PINAS.code, barangay_code: "1380200001", locality: "Behind the old church",
      source_id: source.id, source_record_id: `data-${s.id}-${i}`, verification_status: "verified", is_sensitive: s.is_sensitive, ...values,
    });
    await t.sql`INSERT INTO observations ${t.sql([
      record(eagle, 1), record(sparrow, 2), record(sparrow, 3, { common_name: "Maya", locality: "Rice field" }),
      record(sparrow, 4, { verification_status: "rejected" }), record(sparrow, 5, { city_code: TEST_CITY.code, barangay_code: "1380600001", ...TEST_CITY, code: undefined, locality: null }),
    ].map(({ code: _code, ...row }) => row))}`;
    const [role] = await t.sql`
      INSERT INTO access_roles (base_role, name, permissions) VALUES ('staff', 'Reads records', ARRAY['records.view', 'records.export']) RETURNING id`;
    staff = await t.signedIn("staff", { access_role_id: role.id });
  });

  it("are found by species, the name in the source and the place", async () => {
    const total = async (q) => (await admin.get(`/admin/records?q=${encodeURIComponent(q)}`)).data.total;
    assert.equal(await total("eagle"), 1);
    assert.equal(await total("passer mon"), 3);
    assert.equal(await total("maya"), 1);
    assert.equal(await total("old church"), 2);
    assert.equal(await total("nothing like this"), 0);
  });

  it("of protected species can't be traced by filtering or searching a place", async () => {
    const inCity = `city=${LAS_PINAS.code}`;
    assert.equal((await admin.get(`/admin/records?${inCity}`)).data.total, 3);
    assert.equal((await staff.get(`/admin/records?${inCity}`)).data.total, 2);
    assert.equal((await staff.get("/admin/records")).data.total, 4, "the record itself is listed, without its town");
    assert.equal((await staff.get("/admin/records?q=old%20church")).data.total, 1);
    assert.equal((await visitor.get(`/map/observations/count?${inCity}`)).data.count, 2);
    assert.equal((await csv(staff, `/export/observations?${inCity}`)).length, 2);
    const [eagle] = (await csv(staff, "/export/observations?q=eagle&precise=1"));
    assert.deepEqual([eagle["City/Municipality"], eagle.Barangay, eagle.Coordinates], ["", "", "generalized"]);
    assert.doesNotMatch(JSON.stringify((await staff.get("/admin/records?q=eagle")).data.rows), /Las Pi/);
  });

  it("are downloaded exactly as they are listed", async () => {
    for (const filter of ["", "q=sparrow", "from=2012&to=2013", "verification=rejected", "q=church&sensitive=1", `province=1380000000&q=${encodeURIComponent("rice")}`]) {
      const { rows, total } = (await admin.get(`/admin/records?${filter}`)).data;
      const file = await csv(admin, `/export/observations?${filter}`);
      assert.equal(file.length, total, filter);
      assert.deepEqual(file.map((r) => r["Record ID"]).sort(), rows.map((r) => r.id).sort(), filter);
    }
  });

  it("are listed together when a group on the map is opened", async () => {
    const at = async (browser, query = "") => (await browser.get(`/records/at?lng=${LAS_PINAS.longitude}&lat=${LAS_PINAS.latitude}&z=15${query}`)).data.map((r) => r.scientific_name);
    assert.deepEqual(await at(visitor), ["Passer montanus", "Passer montanus"], "a protected species is drawn somewhere else");
    assert.deepEqual(await at(admin, "&precise=1"), ["Passer montanus", "Passer montanus", "Pithecophaga jefferyi"]);
    assert.deepEqual(await at(visitor, "&precise=1"), ["Passer montanus", "Passer montanus"], "visitors can't ask for exact places");
  });

  it("are counted per source and license", async () => {
    await t.sql`UPDATE observations SET license = 'CC BY 4.0' WHERE scientific_name = 'Passer montanus'`;
    const { sources } = (await admin.get("/admin/sources")).data;
    const used = sources.find((s) => s.slug === "pawmap-community");
    assert.equal(used.records, 5);
    assert.deepEqual(used.licenses, [{ license: "CC BY 4.0", n: 4 }, { license: "Not stated", n: 1 }]);
    const unused = sources.find((s) => s.slug !== "pawmap-community");
    assert.deepEqual([unused.records, unused.licenses], [0, null]);
  });
});

describe("rescue reports", () => {
  const report = (place, values = {}) => ({
    animalType: "dog", situation: "injured", urgency: "high", animalCount: 1, description: "A hurt dog beside the road.",
    contactName: "Ana", contactPhone: "09171234567", latitude: place.latitude, longitude: place.longitude, ...values,
  });
  const barangayOf = async (id) => (await t.sql`SELECT barangay_code FROM rescue_reports WHERE id = ${id}`)[0].barangay_code;

  it("need a pin on land", async () => {
    const client = await t.signedIn("client");
    const { data } = await client.post("/rescues", report(AT_SEA));
    assert.equal(data.ok, false);
    assert.ok(data.fieldErrors.latitude);
  });

  it("keep the barangay someone corrects, unless it belongs to another town", async () => {
    const [one, two, three] = await Promise.all([1, 2, 3].map(() => t.signedIn("client")));
    assert.equal(await barangayOf((await one.post("/rescues", report(LAS_PINAS))).data.data.id), "1380200001");
    assert.equal(await barangayOf((await two.post("/rescues", report(LAS_PINAS, { barangayCode: "1380200002" }))).data.data.id), "1380200002");
    assert.equal(await barangayOf((await three.post("/rescues", report(LAS_PINAS, { barangayCode: "1380300001" }))).data.data.id), "1380200001");
  });

  it("are downloaded exactly as they are listed", async () => {
    await t.sql`UPDATE rescue_reports SET urgency = 'low' WHERE barangay_code = '1380200002'`;
    for (const filter of ["", "urgency=low", "animal=cat", "q=hurt", "province=1380000000&status=resolved", "from=2000-01-01&to=2000-01-02"]) {
      const { rows, total } = (await admin.get(`/admin/rescues?${filter}`)).data;
      const file = await csv(admin, `/export/rescues?${filter}`);
      assert.equal(file.length, total, filter);
      assert.deepEqual(file.map((r) => r.Reference).sort(), rows.map((r) => r.reference_code).sort(), filter);
    }
  });
});

describe("photos", () => {
  const picture = (color) => sharp({ create: { width: 60, height: 60, channels: 3, background: color } }).png().toBuffer();
  const form = (data, values = {}, type = "image/png") => {
    const f = new FormData();
    for (const [key, value] of Object.entries(values)) f.set(key, value);
    f.set("file", new Blob([data], { type }), "photo.png");
    return f;
  };
  /** How many photos are stored, how many records point at one, and how many are files on the disk. */
  const stored = async () => (await t.sql`SELECT count(*)::int AS n FROM stored_files`)[0].n;
  const known = async () => (await t.sql`SELECT count(*)::int AS n FROM attachments`)[0].n;
  const onDisk = () => (fs.existsSync(t.storage) ? fs.readdirSync(t.storage, { recursive: true }).filter((f) => f.endsWith(".webp")).length : 0);

  it("of a profile replace each other without leaving files behind", async () => {
    const client = await t.signedIn("client");
    const before = await stored();
    const first = await client.post("/account/photo", form(await picture("red")));
    assert.equal(first.status, 200, JSON.stringify(first.data));
    const second = await client.post("/account/photo", form(await picture("blue")));
    assert.notEqual(second.data.data.url, first.data.data.url);
    assert.equal((await visitor.get(first.data.data.url.replace("/api", ""))).status, 404);
    assert.equal((await visitor.get(second.data.data.url.replace("/api", ""))).status, 200);
    assert.equal(await stored(), before + 1);

    const both = await Promise.all(["green", "white"].map(async (c) => client.post("/account/photo", form(await picture(c)))));
    assert.deepEqual(both.map((r) => r.status), [200, 200]);
    assert.equal(await stored(), before + 1, "two at once leave one");
    assert.equal(await stored(), await known());

    assert.equal((await client.delete("/account/photo")).data.ok, true);
    assert.equal(await stored(), before);
    assert.match((await client.delete("/account/photo")).data.message, /no profile photo/);
  });

  it("that aren't images are refused and not kept", async () => {
    const client = await t.signedIn("client");
    const before = await stored();
    assert.equal((await client.post("/account/photo", form(Buffer.from("<script>alert(1)</script>")))).status, 422);
    assert.equal((await client.post("/uploads", form(Buffer.from("not a photo"), { entity: "lost_found" }))).status, 422);
    assert.equal((await client.post("/uploads", form(await picture("red"), { entity: "lost_found" }, "text/html"))).status, 415);
    assert.equal((await client.post("/uploads", form(await picture("red"), { entity: "user_avatar" }))).status, 400);
    assert.equal(await stored(), before);
  });

  it("are kept in the database, so they last on a host that erases its disk, and older ones on disk still show", async () => {
    const client = await t.signedIn("client");
    const { data } = await client.post("/account/photo", form(await picture("red")));
    assert.equal(onDisk(), 0);
    const served = await visitor.get(data.data.url.replace("/api", ""));
    assert.deepEqual([served.status, served.res.headers.get("content-type")], [200, "image/webp"]);

    // Saved on disk before images moved to the database.
    const id = randomUUID();
    const key = `uploads/2026/01/${id}.webp`;
    const bytes = await sharp(await picture("green")).webp().toBuffer();
    fs.mkdirSync(path.join(t.storage, "uploads/2026/01"), { recursive: true });
    fs.writeFileSync(path.join(t.storage, key), bytes);
    await t.sql`
      INSERT INTO attachments (id, entity_type, entity_id, storage_key, content_type, byte_size)
      VALUES (${id}, 'shelter_animal', '1', ${key}, 'image/webp', ${bytes.length})`;
    const old = await visitor.get(`/files/${id}`);
    assert.equal(old.status, 200);
    assert.deepEqual(Buffer.from(await old.res.arrayBuffer()), bytes);
    await t.sql`DELETE FROM attachments WHERE id = ${id}`;
    fs.rmSync(path.join(t.storage, key));
  });

  it("attach to the report they were added to, and nonsense in the list is ignored", async () => {
    const [client, other] = [await t.signedIn("client"), await t.signedIn("client")];
    const mine = (await client.post("/uploads", form(await picture("red"), { entity: "rescue_report" }))).data.id;
    const theirs = (await other.post("/uploads", form(await picture("red"), { entity: "rescue_report" }))).data.id;
    const { data } = await client.post("/rescues", {
      animalType: "cat", situation: "stray", urgency: "low", animalCount: 1, description: "A cat that needs a home.", contactName: "Ben", contactPhone: "09171234567",
      latitude: TEST_CITY.latitude, longitude: TEST_CITY.longitude, photoIds: ["nonsense", mine, mine, "'; DROP TABLE users", theirs],
    });
    assert.equal(data.ok, true, JSON.stringify(data));
    const photos = await t.sql`SELECT id::text FROM attachments WHERE entity_type = 'rescue_report' AND entity_id = ${String(data.data.id)}`;
    assert.deepEqual(photos.map((p) => p.id), [mine]);
    assert.equal((await client.get(`/files/${mine}`)).status, 200);
    assert.equal((await visitor.get(`/files/${mine}`)).status, 404, "a rescue photo can show someone's home");
    assert.equal((await other.get(`/files/${mine}`)).status, 404);
  });
});

describe("requests that shouldn't go through", () => {
  it("are refused when another website sends them", async () => {
    const client = await t.signedIn("client");
    for (const from of ["cross-site", "same-site"]) {
      const { status, data } = await client.post("/notifications/read", {}, { "sec-fetch-site": from });
      assert.deepEqual([status, data.code], [403, "cross_site"], from);
    }
    assert.notEqual((await client.post("/notifications/read", {}, { "sec-fetch-site": "same-origin" })).status, 403);
    assert.equal((await client.get("/auth/me", { "sec-fetch-site": "cross-site" })).status, 200, "a link from another website still opens");
  });

  it("stop with an explanation when the database takes too long", async () => {
    let answer;
    await t.sql.begin(async (tx) => {
      await tx`LOCK TABLE shelters IN ACCESS EXCLUSIVE MODE`;
      const pending = admin.get("/admin/shelters");
      // The database ends a statement after 30 seconds; asking it to do so now has the same effect.
      await waitFor(async () => {
        const stopped = await t.sql`
          SELECT pg_cancel_backend(pid) FROM pg_stat_activity
           WHERE datname = current_database() AND application_name = 'pawmap-server' AND wait_event_type = 'Lock'`;
        return stopped.length > 0;
      }, "the request to wait for the table");
      answer = await pending;
    });
    assert.equal(answer.status, 503);
    assert.equal(answer.data.code, "timeout");
    assert.match(answer.data.error, /taking too long/);
    assert.equal((await admin.get("/admin/shelters")).status, 200);
  });
});
