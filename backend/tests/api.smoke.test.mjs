// Smoke tests for a running API with the demo data loaded.
//   npm run dev -w backend            (or any deployed API)
//   npm test -w backend               (API_URL defaults to http://127.0.0.1:4000)
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const API = (process.env.API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");
const PASSWORD = process.env.DEMO_PASSWORD ?? "PawMap#2026";

async function call(path, { cookie, method = "GET", body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const type = res.headers.get("content-type") ?? "";
  return { res, data: type.includes("json") ? await res.json() : null };
}

async function signIn(email) {
  const { res, data } = await call("/api/auth/login", { method: "POST", body: { email, password: PASSWORD } });
  assert.equal(res.status, 200, `sign-in as ${email}: ${JSON.stringify(data)}`);
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith("pawmap_session="));
  assert.ok(cookie, "session cookie is set");
  assert.match(cookie, /HttpOnly/i);
  return cookie.split(";")[0];
}

describe("health and errors", () => {
  it("reports the database as reachable", async () => {
    const { res, data } = await call("/api/health");
    assert.equal(res.status, 200);
    assert.equal(data.database, "ok");
  });

  it("answers unknown endpoints with a JSON 404", async () => {
    const { res, data } = await call("/api/does-not-exist");
    assert.equal(res.status, 404);
    assert.equal(data.code, "not_found");
  });
});

describe("authentication and access control", () => {
  it("treats visitors as signed out", async () => {
    const { res, data } = await call("/api/auth/me");
    assert.equal(res.status, 200);
    assert.equal(data.user, null);
  });

  it("refuses protected endpoints without a session", async () => {
    assert.equal((await call("/api/admin/dashboard")).res.status, 401);
    assert.equal((await call("/api/account/overview")).res.status, 401);
    assert.equal((await call("/api/rescuer/dashboard")).res.status, 401);
  });

  it("rejects a wrong password with a field error", async () => {
    const { res, data } = await call("/api/auth/login", { method: "POST", body: { email: "client@pawmap.test", password: "wrong-password" } });
    assert.ok(res.status === 400 || res.status === 422);
    assert.equal(data.ok, false);
  });

  it("keeps each role inside its own area", async () => {
    const client = await signIn("client@pawmap.test");
    assert.equal((await call("/api/admin/dashboard", { cookie: client })).res.status, 403);
    assert.equal((await call("/api/shelter/dashboard", { cookie: client })).res.status, 403);
    assert.equal((await call("/api/account/overview", { cookie: client })).res.status, 200);

    const rescuer = await signIn("rescuer@pawmap.test");
    assert.equal((await call("/api/admin/users", { cookie: rescuer })).res.status, 403);
    assert.equal((await call("/api/rescuer/dashboard", { cookie: rescuer })).res.status, 200);
  });

  it("signs out", async () => {
    const cookie = await signIn("client@pawmap.test");
    await call("/api/auth/logout", { method: "POST", cookie });
    assert.equal((await call("/api/auth/me", { cookie })).data.user, null);
  });
});

describe("admin data", () => {
  it("loads the dashboard, lists and analytics", async () => {
    const admin = await signIn("admin@pawmap.test");
    const dash = await call("/api/admin/dashboard", { cookie: admin });
    assert.equal(dash.res.status, 200);
    assert.ok(dash.data.s.records > 100_000, "100k+ animal records");

    const users = await call("/api/admin/users?size=25", { cookie: admin });
    assert.equal(users.res.status, 200);
    assert.ok(users.data.rows.length > 0 && users.data.rows.length <= 25);
    assert.ok(!("password_hash" in users.data.rows[0]), "no password hashes in responses");

    const user = await call(`/api/admin/users/${users.data.rows[0].id}`, { cookie: admin });
    assert.equal(user.res.status, 200);
    assert.ok(!("password_hash" in user.data.u), "no password hash on the account page");

    const analytics = await call("/api/admin/analytics?period=12m", { cookie: admin });
    assert.equal(analytics.res.status, 200);
    assert.equal(analytics.data.period, "12m");
    assert.ok(Array.isArray(analytics.data.rescue.trend));
  });

  it("validates ids", async () => {
    const admin = await signIn("admin@pawmap.test");
    assert.equal((await call("/api/admin/users/not-a-uuid", { cookie: admin })).res.status, 400);
    assert.equal((await call("/api/admin/records/999999999", { cookie: admin })).res.status, 404);
  });
});

describe("public data", () => {
  it("serves the directory, species search and map tiles", async () => {
    const locator = await call("/api/directory/locator");
    assert.equal(locator.res.status, 200);
    assert.ok(locator.data.results.length > 0);

    const species = await call("/api/species/search?q=eagle");
    assert.equal(species.res.status, 200);

    const tile = await fetch(`${API}/api/tiles/observations/5/26/14`);
    assert.equal(tile.status, 200);
    assert.equal(tile.headers.get("content-type"), "application/vnd.mapbox-vector-tile");
  });

  it("does not expose internal shelter fields on public pages", async () => {
    const locator = await call("/api/directory/locator?tab=shelters");
    const slug = locator.data.results.find((r) => r.kind === "shelter")?.slug;
    if (!slug) return;
    const { res, data } = await call(`/api/directory/shelters/${slug}`);
    assert.equal(res.status, 200);
    for (const key of ["verification_note", "verified_by", "created_by"]) assert.ok(!(key in data.shelter), `${key} is hidden`);
  });
});
