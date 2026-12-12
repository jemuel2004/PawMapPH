// The Email settings page: a mail server saved there (without SMTP_HOST in the environment) is
// checked before it is saved, used for sending, and its password never leaves the API.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { start } from "./support/harness.mjs";

let t;
before(async () => {
  t = await start({ env: { SMTP_HOST: "" } });
});
after(() => t?.stop());

describe("email settings", () => {
  it("refuses a server that doesn't answer, then saves and sends through one that does", async () => {
    const admin = await t.signedIn("admin");
    const empty = await admin.get("/admin/settings/mail");
    assert.equal(empty.status, 200);
    assert.equal(empty.data.source, null);
    assert.equal(empty.data.saved.hasPassword, false);

    const server = { provider: "custom", host: "127.0.0.1", security: "starttls", from: "alerts@pawmap.org.ph" };
    const silent = await admin.put("/admin/settings/mail", { ...server, port: "9", password: "first-try" });
    assert.equal(silent.data.ok, false);
    assert.match(silent.data.message, /^Not saved\./);
    assert.equal((await t.sql`SELECT count(*)::int AS n FROM system_settings WHERE key LIKE 'mail.%'`)[0].n, 0);

    const bad = await admin.put("/admin/settings/mail", { ...server, host: "not a host", port: String(t.mailPort) });
    assert.equal(bad.status, 422);

    const saved = await admin.put("/admin/settings/mail", { ...server, port: String(t.mailPort), password: "s3cret-Pass" });
    assert.equal(saved.data.ok, true, JSON.stringify(saved.data));

    const after = await admin.get("/admin/settings/mail");
    assert.equal(after.data.source, "settings");
    assert.equal(after.data.mode, "smtp");
    assert.equal(after.data.saved.host, "127.0.0.1");
    assert.equal(after.data.saved.hasPassword, true);
    assert.ok(!JSON.stringify(after.data).includes("s3cret-Pass"), "the password is never sent back");
    const general = await admin.get("/admin/settings");
    assert.ok(!JSON.stringify(general.data).includes("s3cret-Pass"));
    const [log] = await t.sql`SELECT summary, details FROM audit_logs WHERE action = 'settings.updated' ORDER BY id DESC LIMIT 1`;
    assert.match(log.summary, /mail password/);
    assert.ok(!JSON.stringify(log.details).includes("s3cret-Pass"), "the audit log only says the password changed");

    const before = t.mail.messages.length;
    const sent = await admin.post("/admin/settings/mail/test");
    assert.equal(sent.data.ok, true, JSON.stringify(sent.data));
    assert.match(sent.data.message, /^Sent to /);
    const message = t.mail.messages.at(-1);
    assert.equal(t.mail.messages.length, before + 1);
    assert.equal(message.to, admin.user.email);
    assert.match(message.raw, /^From: .*alerts@pawmap\.org\.ph/m);

    const kept = await admin.put("/admin/settings/mail", { ...server, port: String(t.mailPort), password: "" });
    assert.equal(kept.data.ok, true);
    assert.match(kept.data.message, /No changes/);

    const removed = await admin.delete("/admin/settings/mail");
    assert.equal(removed.data.ok, true);
    assert.equal((await admin.get("/admin/settings/mail")).data.source, null);
    assert.equal((await t.sql`SELECT count(*)::int AS n FROM system_settings WHERE key LIKE 'mail.%'`)[0].n, 0);
  });

  it("saves each part of the system settings from its own page", async () => {
    const admin = await t.signedIn("admin");
    const off = await admin.put("/admin/settings", { section: "moderation", rescueAutoApprove: "on" });
    assert.equal(off.data.ok, true, JSON.stringify(off.data));
    const [{ open }] = await t.sql`SELECT value AS open FROM system_settings WHERE key = 'registration.open'`;
    assert.equal(open, false, "an unticked box in the saved section turns its setting off");
    assert.equal((await t.sql`SELECT count(*)::int AS n FROM system_settings WHERE key = 'site.name'`)[0].n, 0, "other sections are left alone");
    assert.equal((await admin.put("/admin/settings", { section: "privacy", sensitiveGridKm: "500", publicPrecisionM: "250" })).status, 422);
    assert.equal((await admin.put("/admin/settings", { section: "nothing" })).data.ok, false);
  });
});
