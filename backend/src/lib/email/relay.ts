import { createHash, randomBytes } from "node:crypto";
import type Mail from "nodemailer/lib/mailer";
import { sql } from "@/config/database";
import { env } from "@/config/environment";
import type { MailServer } from "./mailer";

/**
 * Some hosts block the ports mail servers listen on: Render's free plan blocks 25, 465 and 587, and
 * Gmail takes mail on nothing else. There the API asks the website (APP_URL, on Vercel, which allows
 * them) to talk to the mail server instead:
 *
 *   1. The API stores the job under a random ticket and posts the ticket to APP_URL/mail-relay.
 *   2. The website trades the ticket for the job at POST /api/mail-relay/claim. A ticket works once,
 *      for two minutes, so the two need no shared secret and a ticket seen later is worthless.
 *   3. The website connects to the mail server, and its answer is the result.
 */
export type RelayJob =
  | { op: "verify"; server: MailServer }
  | { op: "send"; server: MailServer; message: Mail.Options };

/** What the website answers: nothing more on success, or what the mail server said. */
type RelayAnswer = { ok: true } | { ok: false; error: { message?: string; code?: string; responseCode?: number; response?: string } };

const BLOCKED_PORTS = new Set([25, 465, 587]);
const TICKET = /^[0-9a-f]{64}$/;

const hash = (ticket: string) => createHash("sha256").update(ticket).digest();

/** Whether mail to this server goes through the website. */
export function relayed(server: MailServer) {
  if (env.MAIL_RELAY === "off") return false;
  return env.MAIL_RELAY === "on" || (env.RENDER === "true" && BLOCKED_PORTS.has(server.port));
}

/** The website could not be asked, or gave no proper answer. */
export class RelayError extends Error {}

/** Has the website do one job with the mail server. Throws the mail server's refusal as nodemailer would. */
export async function relay(job: RelayJob): Promise<void> {
  const ticket = randomBytes(32).toString("hex");
  await sql`INSERT INTO mail_relay_tickets (token_hash, job, expires_at) VALUES (${hash(ticket)}, ${sql.json(job as never)}, now() + interval '2 minutes')`;
  try {
    let res: Response;
    try {
      res = await fetch(new URL("/mail-relay", env.APP_URL), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ticket }),
        signal: AbortSignal.timeout(45_000),
      });
    } catch (err) {
      throw new RelayError(`The website at ${env.APP_URL} couldn't be reached to send the email (${(err as Error).message}).`);
    }
    const answer = (await res.json().catch(() => null)) as RelayAnswer | null;
    if (!answer || typeof answer.ok !== "boolean") {
      throw new RelayError(`The website at ${env.APP_URL} didn't send the email (answer ${res.status}). Deploy its latest version.`);
    }
    if (!answer.ok && answer.error.code === "ERELAY") throw new RelayError(`The website couldn't send the email: ${answer.error.message}`);
    if (!answer.ok) throw Object.assign(new Error(answer.error.message ?? "The mail server refused."), answer.error);
  } finally {
    // An unclaimed ticket goes now; expired ones from earlier failures go with it.
    await sql`DELETE FROM mail_relay_tickets WHERE token_hash = ${hash(ticket)} OR expires_at < now()`;
  }
}

/** The website's side: the job for a ticket, once. Null for an unknown, used or expired ticket. */
export async function claimRelayJob(ticket: unknown): Promise<RelayJob | null> {
  if (typeof ticket !== "string" || !TICKET.test(ticket)) return null;
  const [row] = await sql<{ job: RelayJob }[]>`DELETE FROM mail_relay_tickets WHERE token_hash = ${hash(ticket)} AND expires_at > now() RETURNING job`;
  return row?.job ?? null;
}
