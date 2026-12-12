import { formatDateTime } from "@pawmap/shared/format";
import { describeDevice } from "@pawmap/shared/user-agent";
import { sql, type Db } from "@/config/database";
import { isPublicIp, requestIp, requestLocation, requestUserAgent } from "@/lib/request";
import { getSettings } from "@/lib/settings";
import { canDeliverTo, MailError, mailSetup, sendMail, type Message } from "./mailer";
import { emailChangedEmail, loginAlertEmail, notificationEmail } from "./templates";

/**
 * Email that doesn't have to arrive this second is stored in email_outbox and sent
 * by the worker, so a slow mail server never holds up a page, and messages survive
 * a restart. Sign-in codes don't go through here (lib/auth/challenge.ts sends them).
 */
type Queued = { kind: string; userId?: string | null; to: string; message: Message; dedupeKey?: string };

async function queueEmail(mail: Queued, db: Db = sql) {
  if (!canDeliverTo(mail.to, (await mailSetup()).mode)) return;
  await db`
    INSERT INTO email_outbox (dedupe_key, kind, user_id, to_address, subject, body_text, body_html)
    VALUES (${mail.dedupeKey ?? null}, ${mail.kind}, ${mail.userId ?? null}, ${mail.to}, ${mail.message.subject}, ${mail.message.text}, ${mail.message.html})
    ON CONFLICT (dedupe_key) DO NOTHING`;
  await db`SELECT pg_notify('pawmap_email', '')`;
}

/** Tells an account's owner about a sign-in. One message per session, however often this runs. */
export async function queueLoginAlert(user: { id: string; email: string; fullName: string; usesCodes: boolean }, sessionId: string) {
  const settings = await getSettings();
  if (!settings["security.login_alerts"]) return;
  const ip = requestIp();
  const message = loginAlertEmail({
    site: settings["site.name"],
    name: user.fullName,
    email: user.email,
    when: formatDateTime(new Date()),
    device: describeDevice(requestUserAgent()),
    location: requestLocation(),
    ip: isPublicIp(ip) ? ip : null,
    contact: settings["site.contact_email"],
    usesCodes: user.usesCodes,
  });
  await queueEmail({ kind: "login-alert", userId: user.id, to: user.email, message, dedupeKey: `login:${sessionId}` });
}

/** Tells the previous address that the account no longer uses it. */
export async function queueEmailChanged(user: { id: string; fullName: string }, from: string, to: string, db: Db = sql) {
  const settings = await getSettings();
  const message = emailChangedEmail({ site: settings["site.name"], name: user.fullName, newEmail: to, contact: settings["site.contact_email"] });
  await queueEmail({ kind: "email-changed", userId: user.id, to: from, message }, db);
}

/** Copies an in-app notification to the people who asked for email updates on their profile. */
export async function queueNotificationEmails(userIds: string[], n: { title: string; body: string; link: string | null }, db: Db = sql) {
  if ((await mailSetup()).mode === "off") return;
  const people = await db<{ id: string; email: string; full_name: string }[]>`
    SELECT id, email::text, full_name FROM users WHERE id = ANY(${userIds}::uuid[]) AND notify_email AND status = 'active'`;
  if (!people.length) return;
  const site = (await getSettings())["site.name"];
  for (const p of people) {
    await queueEmail({ kind: "notification", userId: p.id, to: p.email, message: notificationEmail({ site, name: p.full_name, ...n }) }, db);
  }
}

// --- Delivery (worker) ---------------------------------------------------------

/** Waits before the second, third, … try. A message older than a day is given up: an old alert helps nobody. */
const RETRY_AFTER = ["1 minute", "5 minutes", "30 minutes", "2 hours", "6 hours"];

type OutboxRow = { id: string; kind: string; to_address: string; subject: string; body_text: string; body_html: string; attempts: number };

async function deliverNext() {
  // Messages wait in the outbox while no mail server is set up.
  if ((await mailSetup()).mode === "off") return false;
  const [mail] = await sql<OutboxRow[]>`
    UPDATE email_outbox SET status = 'sending', attempts = attempts + 1, send_after = now() + interval '10 minutes'
     WHERE id = (
       SELECT id FROM email_outbox
        WHERE status IN ('queued', 'sending') AND send_after <= now()   -- 'sending' that is due again: the worker stopped halfway
        ORDER BY send_after
        FOR UPDATE SKIP LOCKED
        LIMIT 1)
    RETURNING id::text, kind, to_address::text, subject, body_text, body_html, attempts`;
  if (!mail) return false;
  try {
    await sendMail(mail.to_address, { subject: mail.subject, text: mail.body_text, html: mail.body_html }, { kind: mail.kind, id: mail.id });
    await sql`UPDATE email_outbox SET status = 'sent', sent_at = now(), last_error = NULL WHERE id = ${mail.id}`;
  } catch (err) {
    const wait = err instanceof MailError && err.permanent ? undefined : RETRY_AFTER[mail.attempts - 1];
    await sql`
      UPDATE email_outbox
         SET status = CASE WHEN ${wait ?? null}::interval IS NULL OR created_at < now() - interval '1 day' THEN 'failed' ELSE 'queued' END,
             send_after = now() + coalesce(${wait ?? null}::interval, interval '0'),
             last_error = ${(err as Error).message}
       WHERE id = ${mail.id}`;
  }
  return true;
}

/** Sends queued email until stopped. Runs beside the job loop, so a long import never delays it. */
export async function startOutbox() {
  // Runs even without a mail server: one can be added on the Email settings page at any time.
  const { mode } = await mailSetup();
  if (mode === "off") console.log("[mail] no mail server set up yet: email waits until one is added (Settings, Email)");
  if (mode === "preview") console.log("[mail] no mail server set up: messages are saved in storage/outbox instead");
  let stopped = false;
  let due = true;
  let wake: (() => void) | null = null;
  await sql.listen("pawmap_email", () => {
    due = true;
    wake?.();
  });
  void (async () => {
    while (!stopped) {
      due = false;
      const sent = await deliverNext().catch((err) => {
        console.error("[mail] could not read the outbox:", (err as Error).message);
        return false;
      });
      if (sent || due || stopped) continue;
      await new Promise<void>((resolve) => {
        wake = resolve;
        setTimeout(resolve, 30_000).unref();
      });
      wake = null;
    }
  })();
  return () => {
    stopped = true;
    wake?.();
  };
}

/** Housekeeping: sent mail is kept two weeks so administrators can see what went out. */
export async function pruneOutbox() {
  await sql`DELETE FROM email_outbox WHERE created_at < now() - interval '14 days'`;
}
