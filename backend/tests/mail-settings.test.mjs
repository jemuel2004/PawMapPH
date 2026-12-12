// The Email settings page connects a Gmail account (without SMTP_HOST in the environment). Gmail
// checks the address and app password before anything is saved, and the app password never leaves
// the API. Here the website relays the mail (MAIL_RELAY=on, as on Render's free plan): a stand-in
// for it trades each ticket for its job at the API and answers like Gmail would.
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import nodemailer from "nodemailer";
import { start } from "./support/harness.mjs";

const APP_PASSWORD = "abcdefghijklmnop";

/** The website's side of the relay, with Gmail's answers to a wrong password and an account password. */
async function startWebsite(api) {
  const site = { jobs: [], tickets: [], outdated: false };
  const server = http.createServer(async (req, res) => {
    const answer = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (site.outdated) return res.writeHead(404, { "content-type": "text/html" }).end("<h1>404</h1>");
    let body = "";
    for await (const chunk of req) body += chunk;
    const { ticket } = JSON.parse(body);
    site.tickets.push(ticket);
    const claim = await fetch(`http://127.0.0.1:${api().port}/api/mail-relay/claim`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ticket }),
    });
    if (!claim.ok) return answer(502, { ok: false, error: { code: "ERELAY", message: "The API didn't recognize the ticket." } });
    const job = await claim.json();
    site.jobs.push(job);
    if (job.server.pass === "mygooglepassword") {
      return answer(200, { ok: false, error: { code: "EAUTH", responseCode: 534, response: "534-5.7.9 Application-specific password required." } });
    }
    if (job.server.pass !== APP_PASSWORD) {
      return answer(200, { ok: false, error: { code: "EAUTH", responseCode: 535, response: "535-5.7.8 Username and Password not accepted." } });
    }
    if (job.op === "send") {
      // Gmail stands in for the test mail server here.
      const transport = nodemailer.createTransport({ host: "127.0.0.1", port: api().mailPort, secure: false, ignoreTLS: true });
      await transport.sendMail(job.message);
      transport.close();
    }
    answer(200, { ok: true });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  site.url = `http://127.0.0.1:${server.address().port}`;
  site.close = () => new Promise((resolve) => server.close(resolve));
  return site;
}

let t;
let site;
before(async () => {
  site = await startWebsite(() => t);
  t = await start({ env: { SMTP_HOST: "", MAIL_RELAY: "on", APP_URL: site.url } });
});
after(async () => {
  await t?.stop();
  await site?.close();
});

const mailRows = async () => (await t.sql`SELECT count(*)::int AS n FROM system_settings WHERE key LIKE 'mail.%'`)[0].n;

describe("email settings", () => {
  it("connects Gmail only after Gmail accepts the app password, and sends through it", async () => {
    const admin = await t.signedIn("admin");
    const empty = await admin.get("/admin/settings/mail");
    assert.equal(empty.status, 200);
    assert.equal(empty.data.source, null);
    assert.equal(empty.data.gmail, "");
    assert.equal(empty.data.hasPassword, false);

    assert.equal((await admin.put("/admin/settings/mail", { gmail: "not an address", password: APP_PASSWORD })).status, 422);
    const noPassword = await admin.put("/admin/settings/mail", { gmail: "PawMap.Alerts@Gmail.com", password: "" });
    assert.equal(noPassword.data.ok, false);
    assert.match(noPassword.data.message, /app password/);

    const accountPassword = await admin.put("/admin/settings/mail", { gmail: "pawmap.alerts@gmail.com", password: "mygooglepassword" });
    assert.equal(accountPassword.data.ok, false);
    assert.match(accountPassword.data.message, /^Not saved\. Gmail needs an app password here, not your Google password/);
    const wrong = await admin.put("/admin/settings/mail", { gmail: "pawmap.alerts@gmail.com", password: "wxyz wxyz wxyz wxyz" });
    assert.match(wrong.data.message, /^Not saved\. Gmail didn't accept that address and app password/);
    assert.equal(await mailRows(), 0, "nothing is saved until Gmail accepts it");

    // Google shows the password in groups of four; the spaces are left out.
    const connected = await admin.put("/admin/settings/mail", { gmail: "PawMap.Alerts@Gmail.com", password: "abcd efgh ijkl mnop" });
    assert.equal(connected.data.ok, true, JSON.stringify(connected.data));
    assert.match(connected.data.message, /^Connected\. Email now goes out from pawmap\.alerts@gmail\.com/);
    assert.deepEqual(site.jobs.at(-1), {
      op: "verify",
      server: { host: "smtp.gmail.com", port: 465, secure: true, user: "pawmap.alerts@gmail.com", pass: APP_PASSWORD, from: "" },
    });

    const page = await admin.get("/admin/settings/mail");
    assert.equal(page.data.source, "settings");
    assert.equal(page.data.mode, "smtp");
    assert.equal(page.data.gmail, "pawmap.alerts@gmail.com");
    assert.equal(page.data.hasPassword, true);
    assert.ok(!JSON.stringify(page.data).includes(APP_PASSWORD), "the app password is never sent back");
    assert.ok(!JSON.stringify((await admin.get("/admin/settings")).data).includes(APP_PASSWORD));
    const [log] = await t.sql`SELECT summary, details FROM audit_logs WHERE action = 'settings.updated' ORDER BY id DESC LIMIT 1`;
    assert.match(log.summary, /Connected Gmail/);
    assert.ok(!JSON.stringify(log.details).includes(APP_PASSWORD), "the audit log only says the password changed");

    const count = t.mail.messages.length;
    const sent = await admin.post("/admin/settings/mail/test");
    assert.equal(sent.data.ok, true, JSON.stringify(sent.data));
    assert.equal(t.mail.messages.length, count + 1);
    const message = t.mail.messages.at(-1);
    assert.equal(message.to, admin.user.email);
    assert.match(message.raw, /^From: .*pawmap\.alerts@gmail\.com/m);

    // A ticket works once, and none are left behind.
    const replay = await fetch(`http://127.0.0.1:${t.port}/api/mail-relay/claim`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ticket: site.tickets.at(-1) }),
    });
    assert.equal(replay.status, 404);
    assert.equal((await t.sql`SELECT count(*)::int AS n FROM mail_relay_tickets`)[0].n, 0);

    const kept = await admin.put("/admin/settings/mail", { gmail: "pawmap.alerts@gmail.com", password: "" });
    assert.match(kept.data.message, /^No changes/);
    const otherAccount = await admin.put("/admin/settings/mail", { gmail: "someone.else@gmail.com", password: "" });
    assert.equal(otherAccount.data.ok, false, "another account needs its own app password");

    site.outdated = true;
    const outdated = await admin.post("/admin/settings/mail/test");
    site.outdated = false;
    assert.equal(outdated.data.ok, false);
    assert.match(outdated.data.message, /Deploy its latest version/);

    const removed = await admin.delete("/admin/settings/mail");
    assert.equal(removed.data.ok, true);
    assert.equal((await admin.get("/admin/settings/mail")).data.source, null);
    assert.equal(await mailRows(), 0);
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
