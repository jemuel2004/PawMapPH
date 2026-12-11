// Signing in: the cooldown after wrong passwords, emailed codes, and sign-in alerts.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { start, waitFor } from "./support/harness.mjs";

let t;
before(async () => {
  t = await start({ worker: true });
});
after(() => t?.stop());

const codeIn = (message) => /^ {4}(\d{6})$/m.exec(message.raw)?.[1];
const mailTo = (email, kind) => t.mail.messages.filter((m) => m.to === email && (!kind || m.subject.includes(kind)));
/** The newest code sent to an address, once the message has arrived. */
const newestCode = async (email, count = 1) => {
  const mails = await waitFor(() => mailTo(email).filter(codeIn).length >= count && mailTo(email).filter(codeIn), `code ${count} for ${email}`);
  return codeIn(mails.at(-1));
};
const wrongCode = (code) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

describe("cooldown after wrong passwords", () => {
  it("pauses an account on that network after five wrong tries, whatever the browser", async () => {
    const user = await t.person();
    const visitor = { ip: "198.51.100.1" };
    for (let i = 1; i <= 4; i++) {
      const { status, data } = await t.browser(visitor).signIn(user.email, "wrong-password-1");
      assert.equal(status, 422);
      assert.match(data.message, /don't match an account/);
      if (i >= 3) assert.match(data.message, new RegExp(`${5 - i} more (try|tries) before a 15-minute pause`));
    }
    const fifth = await t.browser(visitor).signIn(user.email, "wrong-password-1");
    assert.equal(fifth.status, 429);
    assert.equal(fifth.data.code, "cooldown");
    assert.equal(fifth.data.retryAfter, 900);
    assert.equal(fifth.res.headers.get("retry-after"), "900");

    // A fresh browser with the right password still waits, and waiting gets no longer.
    const [{ locked_until: before }] = await t.sql`SELECT locked_until FROM login_throttles WHERE scope = 'pair' AND key LIKE ${`${user.email}|%`}`;
    const right = await t.browser(visitor).signIn(user.email, user.password);
    assert.equal(right.status, 429);
    assert.ok(right.data.retryAfter > 880 && right.data.retryAfter <= 900);
    const [{ locked_until: now }] = await t.sql`SELECT locked_until FROM login_throttles WHERE scope = 'pair' AND key LIKE ${`${user.email}|%`}`;
    assert.deepEqual(now, before);

    // The owner, somewhere else, isn't locked out by it.
    assert.equal((await t.browser({ ip: "198.51.100.2" }).signIn(user.email, user.password)).status, 200);

    // Once the time is over, the account works again here too.
    await t.sql`UPDATE login_throttles SET locked_until = now() - interval '1 second' WHERE scope = 'pair' AND key LIKE ${`${user.email}|%`}`;
    assert.equal((await t.browser(visitor).signIn(user.email, user.password)).status, 200);
  });

  it("answers the same for an address without an account", async () => {
    const tries = [];
    for (let i = 0; i < 5; i++) tries.push(await t.browser({ ip: "198.51.100.3" }).signIn("nobody@pawmap.org.ph", "wrong-password-1"));
    assert.deepEqual(tries.map((r) => r.status), [422, 422, 422, 422, 429]);
    assert.match(tries[3].data.message, /1 more try before a 15-minute pause/);
  });

  it("starts the count over after a successful sign-in", async () => {
    const user = await t.person();
    const b = t.browser({ ip: "198.51.100.4" });
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) assert.equal((await b.signIn(user.email, "wrong-password-1")).status, 422);
      assert.equal((await b.signIn(user.email, user.password)).status, 200);
    }
  });

  it("checks no more than five passwords when many arrive at once", async () => {
    const user = await t.person();
    const results = await Promise.all(Array.from({ length: 30 }, () => t.browser({ ip: "198.51.100.5" }).signIn(user.email, "wrong-password-1")));
    assert.equal(results.filter((r) => r.status === 422).length, 4);
    assert.equal(results.filter((r) => r.status === 429).length, 26);
    const [{ n }] = await t.sql`SELECT count(*)::int AS n FROM login_attempts WHERE email = ${user.email}`;
    assert.equal(n, 5);
  });

  it("slows guessing from many networks without locking out a familiar one", async () => {
    const user = await t.person();
    assert.equal((await t.browser({ ip: "198.51.100.6" }).signIn(user.email, user.password)).status, 200);
    for (let n = 1; n <= 4; n++) {
      for (let i = 0; i < 5; i++) await t.browser({ ip: `192.0.2.${n}` }).signIn(user.email, "wrong-password-1");
    }
    assert.equal((await t.browser({ ip: "192.0.2.99" }).signIn(user.email, user.password)).status, 429, "a new network waits");
    assert.equal((await t.browser({ ip: "198.51.100.6" }).signIn(user.email, user.password)).status, 200, "the usual network doesn't");
  });

  it("counts an IPv6 connection as one network", async () => {
    const user = await t.person();
    const statuses = [];
    for (let i = 1; i <= 6; i++) statuses.push((await t.browser({ ip: `2001:db8:1:2::${i}` }).signIn(user.email, "wrong-password-1")).status);
    assert.deepEqual(statuses, [422, 422, 422, 422, 429, 429]);
  });

  it("ignores a made-up client address instead of failing", async () => {
    const user = await t.person();
    assert.equal((await t.browser({ ip: "not-an-address" }).signIn(user.email, user.password)).status, 200);
  });

  it("ends when an administrator resets the password, and is in the audit log", async () => {
    const user = await t.person();
    const visitor = { ip: "198.51.100.7" };
    for (let i = 0; i < 5; i++) await t.browser(visitor).signIn(user.email, "wrong-password-1");
    const [entry] = await t.sql`SELECT summary FROM audit_logs WHERE action = 'auth.locked' AND entity_id = ${user.id}`;
    assert.match(entry.summary, /after too many wrong passwords/);
    const admin = await t.signedIn("admin");
    const reset = await admin.post(`/admin/users/${user.id}/reset-password`);
    assert.equal((await t.browser(visitor).signIn(user.email, reset.data.data.password)).status, 200);
  });
});

describe("codes by email", () => {
  const withCodes = () => t.person("client", { two_factor: true });

  it("signs in only after the right code, once", async () => {
    const user = await withCodes();
    const b = t.browser();
    const first = await b.signIn(user.email, user.password);
    assert.equal(first.status, 200);
    assert.equal(first.data.redirect, "/login/verify");
    assert.ok(!b.jar.has("pawmap_session"), "no session yet");
    assert.equal((await b.get("/auth/me")).data.user, null);
    assert.equal((await b.get("/account/overview")).status, 401);
    assert.equal((await b.get("/auth/challenge")).data.challenge.email, user.email);

    const code = await newestCode(user.email);
    const wrong = await b.post("/auth/verify", { code: wrongCode(code) });
    assert.equal(wrong.status, 422);
    assert.match(wrong.data.message, /isn't right.*4 tries left/);
    assert.equal((await b.post("/auth/verify", { code: "12" })).data.fieldErrors.code, "Enter all 6 digits");

    const saved = new Map(b.jar);
    const right = await b.post("/auth/verify", { code: `${code.slice(0, 3)} ${code.slice(3)}` });
    assert.equal(right.status, 200, JSON.stringify(right.data));
    assert.equal(right.data.redirect, "/account");
    assert.equal((await b.get("/auth/me")).data.user.email, user.email);

    // The same code from the same step never works twice.
    const again = t.browser();
    for (const [k, v] of saved) again.jar.set(k, v);
    const reuse = await again.post("/auth/verify", { code });
    assert.equal(reuse.data.ok, false);
    assert.match(reuse.data.message, /already used/);
    assert.ok(!again.jar.has("pawmap_session"));
  });

  it("belongs to the browser that asked for it and isn't stored readably", async () => {
    const user = await withCodes();
    const b = t.browser();
    await b.signIn(user.email, user.password);
    const code = await newestCode(user.email);
    const other = await t.browser().post("/auth/verify", { code });
    assert.equal(other.data.code, "start_again");
    const [row] = await t.sql`SELECT row_to_json(c)::text AS text FROM auth_challenges c WHERE user_id = ${user.id}`;
    assert.ok(!row.text.includes(code), "the code isn't in the database");
    assert.ok(!row.text.includes(b.jar.get("pawmap_challenge")), "nor is the browser's token");
    const [{ n }] = await t.sql`SELECT count(*)::int AS n FROM email_outbox WHERE body_text LIKE ${`%${code}%`}`;
    assert.equal(n, 0, "nor in the outgoing mail queue");
  });

  it("replaces the old code when a new one is sent, after a wait", async () => {
    const user = await withCodes();
    const b = t.browser();
    await b.signIn(user.email, user.password);
    const old = await newestCode(user.email);
    const tooSoon = await b.post("/auth/resend");
    assert.equal(tooSoon.status, 429);
    assert.ok(tooSoon.data.retryAfter > 50 && tooSoon.data.retryAfter <= 60);

    await t.sql`UPDATE auth_challenges SET last_sent_at = now() - interval '61 seconds' WHERE user_id = ${user.id}`;
    const [a, c] = await Promise.all([b.post("/auth/resend"), b.post("/auth/resend")]);
    assert.deepEqual([a.status, c.status].sort(), [200, 429], "two clicks send one message");
    const fresh = await newestCode(user.email, 2);
    const early = await b.post("/auth/verify", { code: old });
    if (old !== fresh) assert.match(early.data.message, /replaced by a newer one/);
    assert.equal((await b.post("/auth/verify", { code: fresh })).status, 200);
  });

  it("expires, and can be renewed without the password", async () => {
    const user = await withCodes();
    const b = t.browser();
    await b.signIn(user.email, user.password);
    const code = await newestCode(user.email);
    await t.sql`UPDATE auth_challenges SET code_expires_at = now() - interval '1 second', last_sent_at = now() - interval '11 minutes' WHERE user_id = ${user.id}`;
    const late = await b.post("/auth/verify", { code });
    assert.equal(late.data.code, "code_expired");
    assert.equal((await b.post("/auth/resend")).status, 200);
    assert.equal((await b.post("/auth/verify", { code: await newestCode(user.email, 2) })).status, 200);
  });

  it("pauses signing in after five wrong codes", async () => {
    const user = await withCodes();
    const visitor = { ip: "198.51.100.20" };
    const b = t.browser(visitor);
    await b.signIn(user.email, user.password);
    const wrong = wrongCode(await newestCode(user.email));
    for (let i = 0; i < 4; i++) assert.equal((await b.post("/auth/verify", { code: wrong })).status, 422);
    const last = await b.post("/auth/verify", { code: wrong });
    assert.equal(last.data.code, "cooldown");
    assert.equal(last.status, 429);
    assert.equal((await b.get("/auth/challenge")).data.challenge, null);
    assert.equal((await t.browser(visitor).signIn(user.email, user.password)).status, 429);
  });

  it("limits how many codes an account is sent in an hour", async () => {
    const user = await withCodes();
    for (let i = 0; i < 5; i++) assert.equal((await t.browser().signIn(user.email, user.password)).status, 200);
    const sixth = await t.browser().signIn(user.email, user.password);
    assert.equal(sixth.status, 429);
    assert.equal(sixth.data.code, "code_limit");
  });

  it("gives one session when the right code arrives twice at once", async () => {
    const user = await withCodes();
    const b = t.browser();
    await b.signIn(user.email, user.password);
    const code = await newestCode(user.email);
    const results = await Promise.all([b.post("/auth/verify", { code }), b.post("/auth/verify", { code }), b.post("/auth/verify", { code })]);
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    const [{ n }] = await t.sql`SELECT count(*)::int AS n FROM sessions WHERE user_id = ${user.id}`;
    assert.equal(n, 1);
  });

  it("refuses to sign in when the code can't be sent", async () => {
    const user = await withCodes();
    t.mail.refuse = true;
    try {
      const b = t.browser();
      const { status, data } = await b.signIn(user.email, user.password);
      assert.equal(status, 400);
      assert.match(data.message, /couldn't send your code/);
      assert.equal(b.jar.size, 0);
    } finally {
      t.mail.refuse = false;
    }
    assert.equal((await t.browser().signIn(user.email, user.password)).status, 200, "and the failed message doesn't use up a send");
  });

  it("ends a waiting sign-in when the password is reset", async () => {
    const user = await withCodes();
    const b = t.browser();
    await b.signIn(user.email, user.password);
    const code = await newestCode(user.email);
    const admin = await t.signedIn("admin");
    await admin.post(`/admin/users/${user.id}/reset-password`);
    const late = await b.post("/auth/verify", { code });
    assert.equal(late.data.code, "start_again");
  });
});

describe("turning codes on and off", () => {
  it("needs a code to turn on and the password to turn off", async () => {
    const b = await t.signedIn("client");
    assert.equal((await b.post("/account/two-factor")).status, 200);
    const code = await newestCode(b.user.email);
    assert.equal((await b.post("/account/two-factor/confirm", { code: wrongCode(code) })).status, 422);
    assert.equal((await b.post("/account/two-factor/confirm", { code })).status, 200);
    assert.equal((await b.get("/account/profile")).data.security.codesOn, true);
    assert.equal((await t.browser().signIn(b.user.email, b.user.password)).data.redirect, "/login/verify");

    assert.equal((await b.delete("/account/two-factor", { current: "wrong-password-1" })).status, 422);
    assert.equal((await b.delete("/account/two-factor", { current: b.user.password })).status, 200);
    assert.equal((await t.browser().signIn(b.user.email, b.user.password)).data.redirect, "/account");
  });

  it("can't be used to guess the password of an open session", async () => {
    const b = await t.signedIn("client");
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await b.post("/account/password", { current: `wrong-password-${i}`, password: "Another-horse-8", confirm: "Another-horse-8" })).status);
    assert.deepEqual(statuses, [422, 422, 422, 422, 429, 429]);
  });

  it("lets administrators require codes only after confirming their own address", async () => {
    const admin = await t.signedIn("admin");
    const form = { maxAttempts: 5, cooldownMinutes: 15, twoFactor: "staff", loginAlerts: "on" };
    const early = await admin.put("/admin/settings/security", form);
    assert.equal(early.status, 422);
    assert.match(early.data.message, /your own account first/);
    for (const bad of [{ maxAttempts: 2 }, { maxAttempts: 11 }, { cooldownMinutes: 4 }, { cooldownMinutes: 16 }, { twoFactor: "nobody" }]) {
      assert.equal((await admin.put("/admin/settings/security", { ...form, twoFactor: "optional", ...bad })).status, 422);
    }

    await admin.post("/account/two-factor");
    await admin.post("/account/two-factor/confirm", { code: await newestCode(admin.user.email) });
    assert.equal((await admin.put("/admin/settings/security", form)).status, 200);
    try {
      const other = await t.person("admin");
      assert.equal((await t.browser().signIn(other.email, other.password)).data.redirect, "/login/verify", "administrators need one");
      const client = await t.person();
      assert.equal((await t.browser().signIn(client.email, client.password)).data.redirect, "/account", "clients don't");
      const testAddress = await t.person("admin", { email: "old-admin@pawmap.test" });
      assert.match((await t.browser().signIn(testAddress.email, testAddress.password)).data.message, /can't be delivered/);
    } finally {
      assert.equal((await admin.put("/admin/settings/security", { ...form, twoFactor: "optional" })).status, 200);
    }
  });
});

describe("changing the sign-in email", () => {
  it("takes effect after the code sent to the new address, and tells the old one", async () => {
    const admin = await t.signedIn("admin");
    const next = `moved-${Date.now()}@pawmap.org.ph`;
    const asked = await admin.post("/account/email", { email: next, current: admin.user.password });
    assert.equal(asked.data.data.challenge.email, next);
    assert.equal((await admin.get("/auth/me")).data.user.email, admin.user.email, "not changed yet");
    assert.equal((await admin.post("/account/email/confirm", { code: await newestCode(next) })).status, 200);
    assert.equal((await admin.get("/auth/me")).data.user.email, next);
    const notice = await waitFor(() => mailTo(admin.user.email, "email was changed")[0], "the notice to the old address");
    assert.ok(notice.raw.includes(next));
  });
});

describe("sign-in alerts", () => {
  it("sends one message per sign-in, without secrets", async () => {
    const user = await t.person();
    const phone = { ip: "203.0.113.77", agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1" };
    assert.equal((await t.browser(phone).signIn(user.email, user.password)).status, 200);
    const alert = await waitFor(() => mailTo(user.email, "New sign-in")[0], "the alert");
    assert.match(alert.raw, /Safari on iPhone/);
    assert.match(alert.raw, /203\.0\.113\.77/);
    assert.match(alert.raw, /Philippine time/);
    assert.match(alert.raw, /change your password right away/);
    assert.ok(!alert.raw.includes(user.password));
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(mailTo(user.email, "New sign-in").length, 1);
    const [{ n }] = await t.sql`SELECT count(*)::int AS n FROM email_outbox WHERE user_id = ${user.id} AND kind = 'login-alert'`;
    assert.equal(n, 1);
  });

  it("leaves out addresses from inside a home or office network", async () => {
    const user = await t.person();
    await t.browser({ ip: "192.168.1.20" }).signIn(user.email, user.password);
    const alert = await waitFor(() => mailTo(user.email, "New sign-in")[0], "the alert");
    assert.ok(!alert.raw.includes("192.168.1.20"));
    assert.ok(!/IP address/.test(alert.raw));
  });

  it("isn't sent for a wrong password, or before the code is entered", async () => {
    const user = await t.person("client", { two_factor: true });
    const b = t.browser();
    await b.signIn(user.email, "wrong-password-1");
    await b.signIn(user.email, user.password);
    const code = await newestCode(user.email);
    assert.equal(mailTo(user.email, "New sign-in").length, 0);
    await b.post("/auth/verify", { code });
    const alert = await waitFor(() => mailTo(user.email, "New sign-in")[0], "the alert");
    assert.ok(!alert.raw.includes(code));
  });

  it("tries again when the mail server is busy", async () => {
    const user = await t.person();
    t.mail.refuse = true;
    await t.browser().signIn(user.email, user.password);
    const row = await waitFor(async () => (await t.sql`SELECT status, attempts, last_error, send_after > now() AS later FROM email_outbox WHERE user_id = ${user.id} AND last_error IS NOT NULL`)[0], "the failed try");
    t.mail.refuse = false;
    assert.deepEqual({ status: row.status, attempts: row.attempts, later: row.later }, { status: "queued", attempts: 1, later: true });
    assert.ok(!/127\.0\.0\.1|450/.test(row.last_error) || /mail server/.test(row.last_error));
    await t.sql`UPDATE email_outbox SET send_after = now() WHERE user_id = ${user.id}`;
    await t.sql`SELECT pg_notify('pawmap_email', '')`;
    await waitFor(() => mailTo(user.email, "New sign-in")[0], "the second try");
  });
});
