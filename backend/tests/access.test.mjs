// Who may do what: every guarded route, roles that change while people are signed in, and
// the limits that keep staff, rescuers, shelters and clients to their own work.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { effectivePermissions, permissionsFor } from "@pawmap/shared/permissions";
import { start } from "./support/harness.mjs";

let t;
before(async () => {
  t = await start();
});
after(() => t?.stop());

const NOBODY = "00000000-0000-4000-8000-000000000000";
const ADMIN_ONLY = "administrators only";

/** Guarded routes of the administration area and the permission each one needs (any one of a list). */
const ROUTES = {
  "GET /admin/rescues": "rescues.view",
  "GET /admin/rescues/:id": "rescues.view",
  "POST /admin/rescues/review": "rescues.approve",
  "POST /admin/rescues/assign": "rescues.approve",
  "POST /admin/rescues/:id/merge": "rescues.approve",
  "POST /admin/rescues/status": "rescues.edit",
  "GET /admin/lost-found": "lostfound.view",
  "POST /admin/lost-found/moderate": "lostfound.approve",
  "GET /admin/adoptions": "adoptions.view",
  "POST /admin/adoption/listings/:id/status": "adoptions.approve",
  "GET /admin/feedback": "feedback.view",
  "POST /admin/feedback/respond": "feedback.edit",
  "GET /admin/records": "records.view",
  "GET /admin/records/:id": "records.view",
  "POST /admin/records": "records.create",
  "PUT /admin/records": "records.edit",
  "POST /admin/records/verification": "records.approve",
  "POST /admin/records/:id/move": "records.edit",
  "GET /records/:id/position": "records.edit",
  "DELETE /admin/records/:id": "records.delete",
  "GET /admin/duplicates": ["records.view", "rescues.view"],
  "POST /admin/duplicates/resolve": ["records.approve", "rescues.approve"],
  "GET /admin/species": "species.view",
  "GET /admin/species/:id": "species.view",
  "PUT /admin/species": "species.edit",
  "POST /admin/species/:id/refresh": "species.edit",
  "GET /admin/datasets": "datasets.view",
  "GET /admin/sources": "datasets.view",
  "POST /admin/sources": "datasets.manage",
  "DELETE /admin/sources/:id": "datasets.manage",
  "GET /admin/imports/:id": "datasets.view",
  "POST /admin/imports/:id/cancel": "datasets.manage",
  "POST /admin/imports/:id/rerun": "datasets.manage",
  "GET /admin/jobs": "datasets.view",
  "POST /admin/jobs": ["datasets.manage", "records.approve", "rescues.approve", "species.edit"],
  "POST /imports": "datasets.create",
  "GET /imports/:id": "datasets.view",
  "GET /imports/:id/errors": "datasets.view",
  "GET /imports/:id/file": "datasets.view",
  "GET /admin/shelters": "shelters.view",
  "GET /admin/shelters/:id": "shelters.view",
  "POST /admin/shelters": ["shelters.create", "shelters.edit"],
  "POST /admin/shelters/:id/verification": "shelters.approve",
  "POST /admin/shelters/:id/managers": "shelters.manage",
  "DELETE /admin/shelters/managers/:userId": "shelters.manage",
  "GET /admin/services": "services.view",
  "GET /admin/services/:id": "services.view",
  "POST /admin/services": ["services.create", "services.edit"],
  "POST /admin/services/verification": "services.approve",
  "GET /admin/analytics": "analytics.view",
  "GET /admin/users": "users.view",
  "GET /admin/users/:id": "users.view",
  "POST /admin/users": "users.create",
  "PUT /admin/users": "users.edit",
  "POST /admin/users/:id/role": "users.edit",
  "POST /admin/users/:id/status": "users.manage",
  "POST /admin/users/:id/reset-password": "users.manage",
  "GET /lookups/shelters": ["users.create", "users.edit"],
  "GET /lookups/roles": ["users.create", "users.edit"],
  "GET /admin/notifications": "notifications.view",
  "POST /admin/announcements": "notifications.create",
  "DELETE /admin/announcements/:id": "notifications.delete",
  "POST /admin/notification-events": "notifications.manage",
  "POST /admin/notification-events/:key/toggle": "notifications.manage",
  "POST /admin/notification-events/:key/test": "notifications.manage",
  "GET /admin/settings": "settings.view",
  "PUT /admin/settings": "settings.manage",
  "POST /admin/settings/logo": "settings.manage",
  "DELETE /admin/settings/logo": "settings.manage",
  "GET /admin/categories": "settings.view",
  "POST /admin/categories": "settings.manage",
  "DELETE /admin/categories/:id": "settings.manage",
  "GET /admin/geography": "settings.view",
  "POST /admin/geography/reassign": "settings.manage",
  "GET /admin/backups": "backups.view",
  "POST /admin/backups": "backups.create",
  "POST /admin/backups/:id/verify": "backups.create",
  "DELETE /admin/backups/:id": "backups.delete",
  "PUT /admin/settings/backups": "backups.manage",
  "GET /admin/audit": "audit.view",
  "GET /admin/verification": ["rescues.approve", "shelters.approve", "services.approve", "records.approve", "lostfound.approve"],
  "GET /admin/roles": ADMIN_ONLY,
  "GET /admin/roles/:id": ADMIN_ONLY,
  "POST /admin/roles": ADMIN_ONLY,
  "PUT /admin/roles/:id": ADMIN_ONLY,
  "DELETE /admin/roles/:id": ADMIN_ONLY,
  "POST /admin/users/:id/sensitive-access": ADMIN_ONLY,
  "GET /admin/settings/security": ADMIN_ONLY,
  "PUT /admin/settings/security": ADMIN_ONLY,
  "POST /admin/settings/security/test-email": ADMIN_ONLY,
  "GET /admin/settings/mail": ADMIN_ONLY,
  "PUT /admin/settings/mail": ADMIN_ONLY,
  "DELETE /admin/settings/mail": ADMIN_ONLY,
  "POST /admin/settings/mail/test": ADMIN_ONLY,
  "GET /backups/:id": ADMIN_ONLY,
};
/** Open to everyone who works in the administration area; the answer holds only what their role includes. */
const ALL_TEAM = ["GET /admin/dashboard"];

/** Guarded routes of rescuers, shelters and clients. */
const OTHER_ROUTES = [
  ["rescuer", "GET /rescuer/cases", "cases.view"],
  ["rescuer", "GET /rescuer/cases/:id", "cases.view"],
  ["rescuer", "GET /rescuer/history", "cases.view"],
  ["rescuer", "POST /rescuer/cases/respond", "cases.edit"],
  ["rescuer", "POST /rescuer/cases/resolve", "cases.edit"],
  ["shelter_manager", "PUT /shelter/profile", "shelter.edit"],
  ["shelter_manager", "PUT /shelter/capacity", "shelter.edit"],
  ["shelter_manager", "GET /shelter/animals", "shelter_animals.view"],
  ["shelter_manager", "GET /shelter/animals/:id", "shelter_animals.view"],
  ["shelter_manager", "POST /shelter/animals", ["shelter_animals.create", "shelter_animals.edit"]],
  ["shelter_manager", "POST /shelter/animals/status", "shelter_animals.edit"],
  ["shelter_manager", "GET /shelter/listings", "shelter_listings.view"],
  ["shelter_manager", "GET /shelter/listings/:id", "shelter_listings.view"],
  ["shelter_manager", "POST /shelter/listings", ["shelter_listings.create", "shelter_listings.edit"]],
  ["shelter_manager", "POST /shelter/listings/:id/status", "shelter_listings.edit"],
  ["shelter_manager", "GET /shelter/listable-animals", "shelter_listings.create"],
  ["shelter_manager", "GET /shelter/applications", "shelter_applications.view"],
  ["shelter_manager", "GET /shelter/applications/:id", "shelter_applications.view"],
  ["shelter_manager", "POST /shelter/applications/status", "shelter_applications.approve"],
  ["shelter_manager", "POST /shelter/applications/notes", "shelter_applications.approve"],
  ["shelter_manager", "GET /shelter/adoptions", "shelter_adoptions.view"],
  ["shelter_manager", "GET /shelter/adoptions/:id", "shelter_adoptions.view"],
  ["shelter_manager", "POST /shelter/adoptions", "shelter_adoptions.create"],
  ["shelter_manager", "POST /shelter/adoptions/followups", "shelter_adoptions.create"],
  ["client", "POST /rescues", "reporting.create"],
  ["client", "POST /lost-found", "posts.create"],
  ["client", "POST /lost-found/contact", "posts.create"],
  ["client", "POST /feedback", "corrections.create"],
  ["client", "POST /adoption/applications", "adopting.create"],
];

/** Calls a route with ids that don't exist, so nothing is changed even where it is allowed. */
function call(who, route, body = {}) {
  const [method, template] = route.split(" ");
  const uuid = /\/(users|shelters)\//.test(template);
  const address = template.replace(":userId", NOBODY).replace(":key", "no.such.event").replace(":id", uuid ? NOBODY : "999999999");
  return who[method.toLowerCase()](address, method === "GET" ? undefined : body);
}

/** An account whose role holds exactly the permissions given to `may`. */
async function withRole(baseRole, values = {}) {
  const [role] = await t.sql`INSERT INTO access_roles (base_role, name) VALUES (${baseRole}, ${`Test role ${Math.random().toString(36).slice(2)}`}) RETURNING id`;
  const who = await t.signedIn(baseRole, { access_role_id: role.id, ...values });
  return Object.assign(who, {
    roleId: role.id,
    may: (...permissions) => t.sql`UPDATE access_roles SET permissions = ${permissions} WHERE id = ${role.id}`,
  });
}

const shelter = async (name = "Test shelter") => {
  const [s] = await t.sql`
    INSERT INTO shelters (slug, name, verification_status, latitude, longitude)
    VALUES (${`s-${Math.random().toString(36).slice(2)}`}, ${name}, 'verified', 14.6, 121) RETURNING id, name`;
  return s;
};
const animal = async (shelterId, values = {}) => {
  const [a] = await t.sql`INSERT INTO shelter_animals ${t.sql({ shelter_id: shelterId, name: "Bantay", animal_type: "dog", intake_type: "stray", status: "available", ...values })} RETURNING id`;
  return a.id;
};
const listing = async (shelterId, animalId) => {
  const [l] = await t.sql`
    INSERT INTO adoption_listings (animal_id, shelter_id, headline, story, status, published_at)
    VALUES (${animalId}, ${shelterId}, 'Looking for a home', 'A calm dog who likes people.', 'published', now()) RETURNING id`;
  return l.id;
};
const report = async (reporterId, values = {}) => {
  const [r] = await t.sql`
    INSERT INTO rescue_reports ${t.sql({
      reporter_id: reporterId, animal_type: "dog", situation: "injured", urgency: "high", description: "A hurt dog beside the road.",
      latitude: 14.6, longitude: 121, contact_name: "Test", contact_phone: "09171234567", status: "approved", ...values,
    })} RETURNING id`;
  return r.id;
};

describe("the list of guarded routes", () => {
  it("covers every administration route in the code", () => {
    const modules = path.resolve(import.meta.dirname, "..", "src", "modules");
    const found = [];
    for (const name of fs.readdirSync(modules)) {
      const file = path.join(modules, name, `${name}.routes.ts`);
      if (!fs.existsSync(file)) continue;
      for (const [, method, address] of fs.readFileSync(file, "utf8").matchAll(/Routes\.(get|post|put|patch|delete)\("(\/admin\/[^"]*)"/g)) {
        found.push(`${method.toUpperCase()} ${address}`);
      }
    }
    assert.ok(found.length > 70);
    assert.deepEqual(found.filter((r) => !(r in ROUTES) && !ALL_TEAM.includes(r)), [], "add new routes to ROUTES, with the permission they need");
  });
});

describe("administration routes", () => {
  it("send visitors to sign in, and refuse clients, rescuers and shelter managers", async () => {
    const people = { client: await t.signedIn("client"), rescuer: await t.signedIn("rescuer"), shelter_manager: await t.signedIn("shelter_manager", { shelter_id: (await shelter()).id }) };
    for (const route of [...Object.keys(ROUTES), ...ALL_TEAM]) {
      assert.equal((await call(t.browser(), route)).status, 401, `${route} without signing in`);
      for (const [role, who] of Object.entries(people)) assert.equal((await call(who, route)).status, 403, `${route} as ${role}`);
    }
  });

  it("open with the permission and stay closed with every other one", async () => {
    const staff = await withRole("staff");
    const everything = permissionsFor("staff");
    for (const [route, needs] of Object.entries(ROUTES)) {
      if (needs === ADMIN_ONLY) {
        await staff.may(...everything);
        assert.equal((await call(staff, route)).status, 403, `${route} is for administrators only`);
        continue;
      }
      const anyOf = [needs].flat();
      for (const permission of anyOf) {
        await staff.may(permission);
        // Saving covers adding and changing: which one is meant shows in the body.
        const body = route.startsWith("POST") && permission.endsWith(".edit") ? { id: route.includes("shelters") ? NOBODY : 999999999, type: "enrich_species" } : {};
        const { status, data } = await call(staff, route, body);
        assert.ok(![401, 403, 500].includes(status), `${route} with ${permission} answered ${status} ${JSON.stringify(data)}`);
      }
      // Being allowed to change something includes seeing it, so for "view" the whole module is left out.
      const left = everything.filter((p) => !anyOf.some((n) => (n.endsWith(".view") ? p.split(".")[0] === n.split(".")[0] : p === n)));
      await staff.may(...left);
      assert.equal((await call(staff, route)).status, 403, `${route} without ${anyOf.join(" or ")}`);
    }
  });

  it("let administrators in everywhere", async () => {
    const admin = await t.signedIn("admin");
    for (const route of [...Object.keys(ROUTES), ...ALL_TEAM]) {
      // With no mail server problem to report, the test message would really be sent.
      const { status, data } = await call(admin, route);
      assert.ok(![401, 403, 500].includes(status), `${route} answered ${status} ${JSON.stringify(data)}`);
    }
  });
});

describe("rescuer, shelter and client routes", () => {
  it("open with the permission and stay closed with every other one", async () => {
    const home = await shelter();
    const people = { rescuer: await withRole("rescuer"), shelter_manager: await withRole("shelter_manager", { shelter_id: home.id }), client: await withRole("client") };
    for (const [role, route, needs] of OTHER_ROUTES) {
      const who = people[role];
      const anyOf = [needs].flat();
      await who.may(anyOf[0]);
      const { status, data } = await call(who, route);
      assert.ok(![401, 403, 500].includes(status), `${route} with ${anyOf[0]} answered ${status} ${JSON.stringify(data)}`);
      await who.may(...permissionsFor(role).filter((p) => !anyOf.some((n) => (n.endsWith(".view") ? p.split(".")[0] === n.split(".")[0] : p === n))));
      assert.equal((await call(who, route)).status, 403, `${route} without ${anyOf.join(" or ")}`);
    }
  });

  it("can't be opened by a different kind of account", async () => {
    const admin = await t.signedIn("admin");
    for (const [role, route] of OTHER_ROUTES) {
      if (role === "client" && route !== "POST /adoption/applications") continue;
      assert.equal((await call(admin, route)).status, 403, `${route} as administrator`);
    }
  });
});

describe("roles", () => {
  it("that come with the system use only permissions that exist", async () => {
    const roles = await t.sql`SELECT base_role, name::text, permissions FROM access_roles WHERE name NOT LIKE 'Test role%'`;
    assert.equal(roles.length, 6);
    for (const r of roles) assert.deepEqual(r.permissions.filter((p) => !permissionsFor(r.base_role).includes(p)), [], r.name);
    // The default roles allow everything their kind of account could do before roles existed.
    for (const kind of ["client", "rescuer", "shelter_manager"]) {
      const [r] = roles.filter((x) => x.name.toLowerCase() === kind.replace("_", " "));
      assert.deepEqual([...r.permissions].sort(), [...permissionsFor(kind)].sort(), kind);
    }
  });

  it("can't hold what their kind of account can't do, and always include seeing what they change", () => {
    assert.deepEqual(effectivePermissions("client", ["users.manage", "adopting.create", "made.up"]), ["adopting.create"]);
    assert.deepEqual(effectivePermissions("staff", ["rescues.approve"]).sort(), ["rescues.approve", "rescues.view"]);
    assert.deepEqual(effectivePermissions("admin", []), permissionsFor("admin"));
  });

  it("change what people can do with their next click", async () => {
    const admin = await t.signedIn("admin");
    const made = await admin.post("/admin/roles", { baseRole: "staff", name: "Night desk", description: "Looks after reports at night", permissions: ["rescues.edit"] });
    assert.equal(made.status, 200, JSON.stringify(made.data));
    const [role] = await t.sql`SELECT id, permissions FROM access_roles WHERE name = 'Night desk'`;
    assert.deepEqual([...role.permissions].sort(), ["rescues.edit", "rescues.view"]);

    const staff = await t.signedIn("staff", { access_role_id: role.id });
    assert.equal((await staff.get("/auth/me")).data.user.roleName, "Night desk");
    assert.equal((await staff.get("/admin/rescues")).status, 200);
    assert.equal((await staff.get("/admin/feedback")).status, 403);

    const loaded = (await admin.get(`/admin/roles/${role.id}`)).data;
    assert.equal(loaded.people, 1);
    const saved = await admin.put(`/admin/roles/${role.id}`, { baseRole: "staff", name: "Night desk", description: "", permissions: ["feedback.view"], version: loaded.updatedAt });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));
    assert.equal((await staff.get("/admin/rescues")).status, 403);
    assert.equal((await staff.get("/admin/feedback")).status, 200);

    // Someone who still has the old version open is told, instead of undoing the change.
    const stale = await admin.put(`/admin/roles/${role.id}`, { baseRole: "staff", name: "Night desk", permissions: ["rescues.edit"], version: loaded.updatedAt });
    assert.equal(stale.status, 409);
    assert.equal((await staff.get("/admin/rescues")).status, 403);

    const inUse = await admin.delete(`/admin/roles/${role.id}`);
    assert.match(inUse.data.message, /One person has this role/);
    const [entry] = await t.sql`SELECT details FROM audit_logs WHERE action = 'role.updated' AND entity_id = ${String(role.id)} ORDER BY id DESC LIMIT 1`;
    assert.deepEqual(entry.details, { added: ["feedback.view"], removed: ["rescues.view", "rescues.edit"] });
  });

  it("keep their names apart, and the default ones can't be deleted", async () => {
    const admin = await t.signedIn("admin");
    const add = (name, permissions = ["rescues.view"]) => admin.post("/admin/roles", { baseRole: "staff", name, permissions });
    assert.ok((await add("Administrator")).data.fieldErrors.name);
    assert.ok((await add("rescue COORDINATOR")).data.fieldErrors.name);
    assert.ok((await add("No work at all", ["posts.create"])).data.fieldErrors.permissions);
    const [client] = await t.sql`SELECT id FROM access_roles WHERE name = 'Client'`;
    assert.match((await admin.delete(`/admin/roles/${client.id}`)).data.message, /can't be deleted/);
    assert.equal((await admin.put("/admin/roles/0", { baseRole: "staff", name: "Nowhere", permissions: ["rescues.view"] })).data.ok, false);
    assert.equal((await t.sql`SELECT 1 FROM access_roles WHERE name = 'Nowhere'`).length, 0);
  });
});

describe("looking after accounts", () => {
  let staff;
  before(async () => {
    staff = await withRole("staff");
    await staff.may("users.view", "users.create", "users.edit", "users.manage");
  });

  it("staff can't touch administrators or other staff", async () => {
    const [preset] = await t.sql`SELECT id FROM access_roles WHERE name = 'Data manager'`;
    const targets = [await t.person("admin"), await t.person("staff", { access_role_id: preset.id })];
    for (const u of targets) {
      const tries = [
        staff.put("/admin/users", { id: u.id, fullName: "Changed", email: u.email }),
        staff.post(`/admin/users/${u.id}/role`, { role: "client" }),
        staff.post(`/admin/users/${u.id}/status`, { status: "suspended", reason: "test" }),
        staff.post(`/admin/users/${u.id}/reset-password`),
      ];
      for (const r of await Promise.all(tries)) assert.match(r.data.message, /Only administrators/, u.role);
      assert.equal((await staff.get(`/admin/users/${u.id}`)).data.manageable, false);
      const [now] = await t.sql`SELECT full_name, role, status, must_change_password FROM users WHERE id = ${u.id}`;
      assert.deepEqual({ ...now }, { full_name: u.full_name, role: u.role, status: "active", must_change_password: false });
    }
  });

  it("staff can't make anyone an administrator or staff", async () => {
    const u = await t.person("client");
    const [preset] = await t.sql`SELECT id FROM access_roles WHERE name = 'Data manager'`;
    for (const role of ["admin", "staff", `staff:${preset.id}`]) {
      assert.match((await staff.post(`/admin/users/${u.id}/role`, { role })).data.message, /Only administrators/, role);
      assert.match((await staff.post("/admin/users", { fullName: "New Person", email: `new-${role.length}@pawmap.org.ph`, role })).data.message, /Only administrators/, role);
    }
    const offered = (await staff.get("/lookups/roles")).data;
    assert.ok(offered.every((r) => !["admin", "staff"].includes(r.baseRole)));
    assert.equal((await t.sql`SELECT role FROM users WHERE id = ${u.id}`)[0].role, "client");
  });

  it("gives the chosen role, and refuses ones that don't fit", async () => {
    const admin = await t.signedIn("admin");
    const [preset] = await t.sql`SELECT id FROM access_roles WHERE name = 'Directory manager'`;
    const create = (values) => admin.post("/admin/users", { fullName: "Dana Cruz", email: "dana@pawmap.org.ph", ...values });
    assert.ok((await create({ role: "staff" })).data.fieldErrors.role, "staff without a staff role");
    assert.ok((await create({ role: `client:${preset.id}` })).data.fieldErrors.role, "a staff role on a client");
    assert.ok((await create({ role: "shelter_manager" })).data.fieldErrors.shelterId);
    const made = await create({ role: `staff:${preset.id}` });
    assert.equal(made.status, 200, JSON.stringify(made.data));
    assert.ok((await create({ role: "client" })).data.fieldErrors.email, "the same email twice");

    const dana = t.browser();
    assert.equal((await dana.signIn("dana@pawmap.org.ph", made.data.data.password)).data.redirect, "/admin");
    assert.equal((await dana.get("/admin/shelters")).status, 200);
    assert.equal((await dana.get("/admin/rescues")).status, 403);

    // Back to a client: the staff role goes with it.
    const id = made.data.data.id;
    assert.equal((await admin.post(`/admin/users/${id}/role`, { role: "client" })).status, 200);
    assert.equal((await dana.get("/admin/shelters")).status, 403);
    assert.equal((await admin.post(`/admin/users/${id}/role`, { role: "client" })).status, 409);
  });

  it("keeps at least one administrator, and nobody removes themselves", async () => {
    await t.sql`UPDATE users SET status = 'deactivated' WHERE role = 'admin'`;
    const one = await t.signedIn("admin");
    const two = await t.signedIn("admin");
    assert.match((await one.post(`/admin/users/${one.user.id}/role`, { role: "client" })).data.message, /your own/);
    assert.match((await one.post(`/admin/users/${one.user.id}/status`, { status: "suspended", reason: "test" })).data.message, /your own/);
    // Two administrators removing each other at the same moment: only one succeeds.
    const both = await Promise.all([
      one.post(`/admin/users/${two.user.id}/role`, { role: "client" }),
      two.post(`/admin/users/${one.user.id}/role`, { role: "client" }),
    ]);
    assert.equal(both.filter((r) => r.data.ok).length, 1, JSON.stringify(both.map((r) => r.data)));
    assert.equal((await t.sql`SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND status = 'active'`)[0].n, 1);
  });

  it("doesn't take the role from a rescuer with open cases", async () => {
    const admin = await t.signedIn("admin");
    const rescuer = await t.person("rescuer");
    const id = await report((await t.person()).id, { assigned_rescuer_id: rescuer.id, status: "accepted" });
    assert.match((await admin.post(`/admin/users/${rescuer.id}/role`, { role: "client" })).data.message, /1 open rescue case/);
    await t.sql`UPDATE rescue_reports SET status = 'resolved', resolved_at = now() WHERE id = ${id}`;
    assert.equal((await admin.post(`/admin/users/${rescuer.id}/role`, { role: "client" })).data.ok, true);
  });

  it("lists the people who have one role, including those with the default one", async () => {
    const admin = await t.signedIn("admin");
    const usual = await t.person("client");
    const special = await t.person("client", { access_role_id: (await t.sql`INSERT INTO access_roles (base_role, name) VALUES ('client', 'Foster family') RETURNING id`)[0].id });
    const [normal] = await t.sql`SELECT id FROM access_roles WHERE base_role = 'client' AND is_default`;
    const [foster] = await t.sql`SELECT id FROM access_roles WHERE name = 'Foster family'`;
    const people = async (role) => (await admin.get(`/admin/users?size=100&role=${role}`)).data;
    const [withDefault, withFoster, all] = [await people(`client:${normal.id}`), await people(`client:${foster.id}`), await people("client")];
    const has = (list, u) => list.rows.some((r) => r.id === u.id);
    assert.ok(has(withDefault, usual) && !has(withDefault, special));
    assert.deepEqual(withFoster.rows.map((r) => r.id), [special.id]);
    assert.equal(withFoster.roleName, "Foster family");
    assert.ok(has(all, usual) && has(all, special));
    assert.equal(all.roleName ?? null, null);
  });

  it("treats a changed email as unconfirmed and tells the old address", async () => {
    const admin = await t.signedIn("admin");
    const u = await t.person("client", { email_verified_at: new Date() });
    const done = await admin.put("/admin/users", { id: u.id, fullName: u.full_name, email: "moved@pawmap.org.ph" });
    assert.equal(done.data.ok, true, JSON.stringify(done.data));
    assert.equal((await t.sql`SELECT email_verified_at FROM users WHERE id = ${u.id}`)[0].email_verified_at, null);
    assert.equal((await t.sql`SELECT count(*)::int AS n FROM email_outbox WHERE to_address = ${u.email} AND kind = 'email-changed'`)[0].n, 1);
    assert.match((await admin.put("/admin/users", { id: admin.user.id, fullName: "Me", email: "me2@pawmap.org.ph" })).data.message, /profile page/);
  });
});

describe("only their own work", () => {
  it("a shelter manager sees one shelter", async () => {
    const [mine, theirs] = [await shelter("Mine"), await shelter("Theirs")];
    const manager = await t.signedIn("shelter_manager", { shelter_id: mine.id });
    const [own, other] = [await animal(mine.id), await animal(theirs.id)];
    assert.equal((await manager.get(`/shelter/animals/${own}`)).status, 200);
    assert.equal((await manager.get(`/shelter/animals/${other}`)).status, 404);
    const moved = await manager.post("/shelter/animals/status", { animalId: other, status: "deceased", date: "2026-01-01" });
    assert.equal(moved.data.ok, false);
    assert.equal((await t.sql`SELECT status FROM shelter_animals WHERE id = ${other}`)[0].status, "available");
    const post = await listing(theirs.id, other);
    assert.equal((await manager.get(`/shelter/listings/${post}`)).status, 404);
    assert.equal((await manager.post(`/shelter/listings/${post}/status`, { status: "closed" })).data.ok, false);
  });

  it("a rescuer opens and changes only cases assigned to them", async () => {
    const rescuer = await t.signedIn("rescuer");
    const other = await t.person("rescuer");
    const reporter = await t.person();
    const mine = await report(reporter.id, { assigned_rescuer_id: rescuer.user.id, status: "assigned" });
    const theirs = await report(reporter.id, { assigned_rescuer_id: other.id, status: "assigned" });
    assert.equal((await rescuer.get(`/rescuer/cases/${mine}`)).status, 200);
    assert.equal((await rescuer.get(`/rescuer/cases/${theirs}`)).status, 404);
    assert.equal((await rescuer.post("/rescuer/cases/respond", { reportId: theirs, response: "accept" })).data.ok, false);
    assert.equal((await t.sql`SELECT status FROM rescue_reports WHERE id = ${theirs}`)[0].status, "assigned");
  });

  it("a client opens only their own report, and only the owner or a moderator closes a post", async () => {
    const [one, two] = [await t.signedIn("client"), await t.signedIn("client")];
    const id = await report(one.user.id);
    assert.equal((await one.get(`/account/reports/${id}`)).status, 200);
    assert.equal((await two.get(`/account/reports/${id}`)).status, 404);
    const [post] = await t.sql`
      INSERT INTO lost_found_reports (reporter_id, kind, animal_type, color, description, event_date, latitude, longitude, contact_phone, status)
      VALUES (${one.user.id}, 'lost', 'dog', 'brown', 'Brown dog with a red collar', current_date, 14.6, 121, '09171234567', 'active') RETURNING id`;
    assert.equal((await two.post(`/lost-found/${post.id}/close`, { outcome: "closed" })).data.ok, false);
    const moderator = await withRole("staff");
    await moderator.may("lostfound.view");
    assert.equal((await moderator.post(`/lost-found/${post.id}/close`, { outcome: "closed" })).data.ok, false);
    await moderator.may("lostfound.approve");
    assert.equal((await moderator.post(`/lost-found/${post.id}/close`, { outcome: "closed" })).data.ok, true);
  });

  it("the dashboard, search and downloads hold only what the role includes", async () => {
    const reporter = await t.person("client", { full_name: "Searchable Person" });
    await report(reporter.id, { status: "pending", contact_name: "Searchable Person" });
    const staff = await withRole("staff");
    await staff.may("feedback.view");
    const closed = (await staff.get("/admin/dashboard")).data;
    assert.equal(closed.q.pending_reports, null);
    assert.equal(closed.weekly, null);
    assert.equal(closed.activity, null);
    assert.equal(closed.q.open_feedback, 0);
    assert.deepEqual((await staff.get("/search?q=Searchable")).data.groups, []);
    assert.deepEqual((await staff.get("/export")).data, []);

    await staff.may("rescues.export", "users.view");
    const open = (await staff.get("/admin/dashboard")).data;
    assert.ok(open.q.pending_reports >= 1);
    assert.equal(open.q.open_feedback, null);
    assert.deepEqual((await staff.get("/search?q=Searchable")).data.groups.map((g) => g.label), ["Rescue reports", "Users"]);
    assert.deepEqual((await staff.get("/export")).data.map((d) => d.key), ["rescues"]);
    assert.equal((await staff.get("/export/rescues")).status, 200);
    assert.equal((await staff.get("/export/users")).status, 403);
  });

  it("new work reaches the people whose role includes it", async () => {
    const [yes, no] = [await withRole("staff"), await withRole("staff")];
    await yes.may("rescues.view");
    await no.may("feedback.view");
    const client = await t.signedIn("client");
    const sent = await client.post("/rescues", {
      animalType: "cat", situation: "trapped", urgency: "medium", animalCount: 1, description: "A cat stuck on a roof since this morning.",
      latitude: 14.55, longitude: 121.02, contactName: "Ana", contactPhone: "09171234567",
    });
    assert.equal(sent.data.ok, true, JSON.stringify(sent.data));
    const told = await t.sql`SELECT user_id FROM notifications WHERE event_key = 'rescue.submitted'`;
    const ids = told.map((n) => n.user_id);
    assert.ok(ids.includes(yes.user.id));
    assert.ok(!ids.includes(no.user.id));
  });
});

describe("exact places of protected species", () => {
  let id;
  let staff;
  before(async () => {
    const [source] = await t.sql`SELECT id FROM data_sources WHERE slug = 'pawmap-community'`;
    const [species] = await t.sql`INSERT INTO species (scientific_name, slug, common_name, is_sensitive) VALUES ('Pithecophaga jefferyi', 'pithecophaga-jefferyi', 'Philippine Eagle', true) RETURNING id`;
    [{ id }] = await t.sql`
      INSERT INTO observations (species_id, scientific_name, observed_on, latitude, longitude, locality, notes, source_id, source_record_id, verification_status, is_sensitive)
      VALUES (${species.id}, 'Pithecophaga jefferyi', '2026-01-05', 7.123456, 125.654321, 'Nest tree by the river', 'Nest seen', ${source.id}, 'test-eagle', 'flagged', true) RETURNING id::text`;
    staff = await withRole("staff");
    await staff.may(...permissionsFor("staff"));
  });

  it("are general for staff, who then can't change the record", async () => {
    const { r, editable } = (await staff.get(`/admin/records/${id}`)).data;
    assert.equal(editable, false);
    assert.notEqual(r.latitude, 7.123456);
    assert.ok(Math.abs(r.latitude - 7.123456) < 0.2);
    assert.equal(r.locality, null);
    assert.equal(r.notes, null);
    assert.equal((await staff.get(`/records/${id}/position`)).status, 403);
    assert.equal((await staff.post(`/admin/records/${id}/move`, { lat: 7.5, lng: 125.5 })).data.ok, false);
    const edit = await staff.put("/admin/records", { id, scientificName: "Pithecophaga jefferyi", latitude: 7.1, longitude: 125.6 });
    assert.match(edit.data.message, /hidden from your account/);
    assert.equal((await staff.get("/admin/records?q=Nest")).data.total, 0, "the place can't be found by searching");
    const csv = await (await staff.get("/export/observations?precise=1")).res.text();
    assert.ok(csv.includes("Pithecophaga jefferyi") && csv.includes("generalized") && !csv.includes("7.123456"));
    assert.ok(!(await t.sql`SELECT summary FROM audit_logs WHERE summary LIKE '%7.1%'`).length);
  });

  it("can't be made public by staff", async () => {
    const [s] = await t.sql`SELECT id FROM species WHERE slug = 'pithecophaga-jefferyi'`;
    const { data } = await staff.put("/admin/species", { id: s.id, commonName: "Philippine Eagle" });
    assert.ok(data.fieldErrors.sensitive);
    assert.equal((await t.sql`SELECT is_sensitive FROM species WHERE id = ${s.id}`)[0].is_sensitive, true);
  });

  it("open up once an administrator allows it", async () => {
    const admin = await t.signedIn("admin");
    assert.equal((await admin.post(`/admin/users/${staff.user.id}/sensitive-access`, { allowed: true })).data.ok, true);
    const { r, editable } = (await staff.get(`/admin/records/${id}`)).data;
    assert.equal(editable, true);
    assert.equal(r.latitude, 7.123456);
    assert.equal((await staff.post(`/admin/records/${id}/move`, { lat: 7.5, lng: 125.5 })).data.ok, true);
    const [log] = await t.sql`SELECT summary FROM audit_logs WHERE action = 'record.moved' ORDER BY id DESC LIMIT 1`;
    assert.equal(log.summary, `Moved record #${id}`, "the audit log doesn't say where");
  });
});
