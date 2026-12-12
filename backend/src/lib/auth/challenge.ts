import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { fail, type ActionResult } from "@pawmap/shared/action";
import type { CodeChallenge } from "@pawmap/shared/types";
import { sql } from "@/config/database";
import { canDeliverTo, mailSetup, sendMail } from "@/lib/email/mailer";
import { codeEmail } from "@/lib/email/templates";
import { cookies } from "@/lib/request";
import { getSettings } from "@/lib/settings";
import { secureCookies } from "./cookies";

/**
 * One-time codes by email: the second step of signing in, and how an address is
 * confirmed. A code belongs to the browser that asked for it (an HttpOnly cookie),
 * works once, and stops working after ten minutes, five wrong tries, or as soon
 * as a newer one is sent. Every rule is checked here, on the server.
 */
const COOKIE = "pawmap_challenge";
const CODE_MINUTES = 10;
/** How long new codes can be asked for before starting again. */
const LIFETIME_MINUTES = 30;
const MAX_TRIES = 5;
const RESEND_SECONDS = 60;
/** Codes an account can be sent per hour, counted since its last successful code. */
const MAX_SENDS_PER_HOUR = 5;

type Purpose = CodeChallenge["purpose"];
type Row = {
  id: string;
  user_id: string;
  email: string;
  code_hash: string;
  previous_hashes: string[];
  attempts: number;
  next_path: string | null;
  consumed: boolean;
  closed: boolean;
  expired: boolean;
  code_expired: boolean;
  resend_in: number;
};

const START_AGAIN = "This step has expired. Please start again.";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
// Keyed with the browser's token, which the database never sees (migration 0010).
const hashCode = (token: string, code: string) => createHmac("sha256", token).update(code).digest("hex");
const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

async function currentToken() {
  return (await cookies()).get(COOKIE)?.value ?? null;
}

async function clearCookie() {
  (await cookies()).delete(COOKIE);
}

async function load(token: string, purpose: Purpose) {
  const [row] = await sql<Row[]>`
    SELECT id::text, user_id, email::text, code_hash, previous_hashes, attempts, next_path,
           consumed_at IS NOT NULL AS consumed, closed_at IS NOT NULL AS closed,
           expires_at <= now() AS expired, code_expires_at <= now() AS code_expired,
           greatest(0, ceil(${RESEND_SECONDS} - extract(epoch FROM now() - last_sent_at)))::int AS resend_in
      FROM auth_challenges WHERE token_hash = ${hashToken(token)} AND purpose = ${purpose}`;
  return row;
}

/** Why no more codes can be sent to this account right now, or null. */
async function sendLimit(userId: string) {
  const [row] = await sql<{ sends: number; wait: number }[]>`
    SELECT coalesce(sum(sends), 0)::int AS sends,
           coalesce(ceil(extract(epoch FROM min(created_at) + interval '1 hour' - now())), 0)::int AS wait
      FROM auth_challenges
     WHERE user_id = ${userId} AND created_at > now() - interval '1 hour'
       AND created_at > coalesce((SELECT max(consumed_at) FROM auth_challenges WHERE user_id = ${userId}), '-infinity')`;
  if (row.sends < MAX_SENDS_PER_HOUR) return null;
  const minutes = Math.max(1, Math.ceil(row.wait / 60));
  return fail(`We've already sent several codes. Use the newest one, or ask for another in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`, undefined, {
    code: "code_limit",
    retryAfter: Math.max(1, row.wait),
  });
}

async function deliver(email: string, name: string, code: string, purpose: Purpose) {
  const settings = await getSettings();
  await sendMail(email, codeEmail({ site: settings["site.name"], name, code, minutes: CODE_MINUTES, purpose }), { kind: `${purpose}-code` });
}

/** Whether a code could reach this address at all; a message for the person when it can't. */
export async function codeProblem(email: string) {
  const { mode } = await mailSetup();
  if (mode === "off") return "This site can't send email yet, so sign-in codes aren't available.";
  if (!canDeliverTo(email, mode)) return `Email can't be delivered to ${email}. Use a real address first.`;
  return null;
}

/**
 * Sends a new code and ties it to this browser. Codes sent earlier for the same
 * purpose stop working, on every device.
 */
export async function openChallenge(
  user: { id: string; fullName: string },
  opts: { purpose: Purpose; email: string; nextPath?: string | null },
): Promise<ActionResult<CodeChallenge>> {
  const problem = await codeProblem(opts.email);
  if (problem) return fail(problem, undefined, { code: "email_unavailable" });
  const limited = await sendLimit(user.id);
  if (limited) return limited;

  const token = randomBytes(32).toString("base64url");
  const code = newCode();
  const id = await sql.begin(async (tx) => {
    await tx`
      UPDATE auth_challenges SET closed_at = now()
       WHERE user_id = ${user.id} AND purpose = ${opts.purpose} AND consumed_at IS NULL AND closed_at IS NULL`;
    const [row] = await tx<{ id: string }[]>`
      INSERT INTO auth_challenges (user_id, purpose, token_hash, code_hash, email, code_expires_at, expires_at, next_path)
      VALUES (${user.id}, ${opts.purpose}, ${hashToken(token)}, ${hashCode(token, code)}, ${opts.email},
              now() + ${`${CODE_MINUTES} minutes`}::interval, now() + ${`${LIFETIME_MINUTES} minutes`}::interval, ${opts.nextPath ?? null})
      RETURNING id::text`;
    return row.id;
  });
  try {
    await deliver(opts.email, user.fullName, code, opts.purpose);
  } catch {
    // The code never left, so it shouldn't count against the hourly limit.
    await sql`DELETE FROM auth_challenges WHERE id = ${id}`;
    return fail("We couldn't send your code just now. Please try again in a few minutes.", undefined, { code: "email_failed" });
  }
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/",
    expires: new Date(Date.now() + LIFETIME_MINUTES * 60_000),
  });
  const preview = (await mailSetup()).mode === "preview";
  return {
    ok: true,
    message: preview ? "Your code is in the API's terminal window (no mail server is set up)." : `We sent a 6-digit code to ${opts.email}.`,
    data: { purpose: opts.purpose, email: opts.email, resendIn: RESEND_SECONDS, preview },
  };
}

/** The step this browser is in the middle of, or null. */
export async function currentChallenge(purpose: Purpose): Promise<CodeChallenge | null> {
  const token = await currentToken();
  const row = token && (await load(token, purpose));
  if (!row || row.consumed || row.closed || row.expired) return null;
  return { purpose, email: row.email, resendIn: row.resend_in, preview: (await mailSetup()).mode === "preview" };
}

/** Replaces this browser's code with a new one. The earlier code stops working. */
export async function resendCode(purpose: Purpose): Promise<ActionResult<{ resendIn: number }>> {
  const token = await currentToken();
  const row = token && (await load(token, purpose));
  if (!token || !row || row.consumed || row.closed || row.expired) return fail(START_AGAIN, undefined, { code: "start_again" });
  const limited = await sendLimit(row.user_id);
  if (limited) return limited;
  const code = newCode();
  // The wait is checked inside the update, so clicking twice sends one email.
  const [sent] = await sql<{ full_name: string }[]>`
    UPDATE auth_challenges c
       SET previous_hashes = c.previous_hashes || c.code_hash, code_hash = ${hashCode(token, code)}, attempts = 0, sends = c.sends + 1,
           last_sent_at = now(), code_expires_at = now() + ${`${CODE_MINUTES} minutes`}::interval
      FROM users u
     WHERE c.id = ${row.id} AND u.id = c.user_id AND c.consumed_at IS NULL AND c.closed_at IS NULL
       AND c.last_sent_at <= now() - ${`${RESEND_SECONDS} seconds`}::interval
     RETURNING u.full_name`;
  if (!sent) return fail(`Please wait ${Math.max(1, row.resend_in)} seconds before asking for another code.`, undefined, { code: "code_wait", retryAfter: Math.max(1, row.resend_in) });
  try {
    await deliver(row.email, sent.full_name, code, purpose);
  } catch {
    await sql`UPDATE auth_challenges SET sends = sends - 1, last_sent_at = now() - ${`${RESEND_SECONDS} seconds`}::interval WHERE id = ${row.id}`;
    return fail("We couldn't send a new code just now. Please try again.", undefined, { code: "email_failed" });
  }
  return { ok: true, message: "We sent you a new code. Earlier codes no longer work.", data: { resendIn: RESEND_SECONDS } };
}

export type CheckedCode = { userId: string; email: string; nextPath: string | null };

/**
 * Checks a typed code and uses it up. `locked` tells the caller that the last try
 * was wrong too, so it can start a cooldown.
 */
export async function checkCode(purpose: Purpose, typed: unknown): Promise<{ ok: true; challenge: CheckedCode } | { ok: false; result: ActionResult<never>; locked?: CheckedCode }> {
  const code = typeof typed === "string" ? typed.replace(/\D/g, "") : "";
  if (code.length !== 6) return { ok: false, result: fail("Enter the 6-digit code from the email.", { code: "Enter all 6 digits" }) };
  const token = await currentToken();
  const row = token && (await load(token, purpose));
  if (!token || !row) return { ok: false, result: fail(START_AGAIN, undefined, { code: "start_again" }) };
  const challenge = { userId: row.user_id, email: row.email, nextPath: row.next_path };

  // Counted before comparing, so guesses sent all at once get no extra tries.
  const [tried] = await sql<{ attempts: number }[]>`
    UPDATE auth_challenges SET attempts = attempts + 1
     WHERE id = ${row.id} AND consumed_at IS NULL AND closed_at IS NULL AND code_expires_at > now() AND expires_at > now() AND attempts < ${MAX_TRIES}
     RETURNING attempts`;
  if (!tried) {
    if (row.consumed) return { ok: false, result: fail("This code was already used. Each code works once; start again for a new one.", undefined, { code: "start_again" }) };
    if (row.closed || row.expired) return { ok: false, result: fail(START_AGAIN, undefined, { code: "start_again" }) };
    return { ok: false, result: fail("This code has expired. Ask for a new one below.", { code: "Expired" }, { code: "code_expired" }) };
  }

  if (sameHash(hashCode(token, code), row.code_hash)) {
    // Only one request can use the code, even when two arrive together.
    const used = await sql`UPDATE auth_challenges SET consumed_at = now() WHERE id = ${row.id} AND consumed_at IS NULL AND closed_at IS NULL AND code_hash = ${row.code_hash}`;
    if (!used.count) return { ok: false, result: fail("This code was already used. Each code works once; start again for a new one.", undefined, { code: "start_again" }) };
    await clearCookie();
    return { ok: true, challenge };
  }

  const left = MAX_TRIES - tried.attempts;
  if (left <= 0) {
    await sql`UPDATE auth_challenges SET closed_at = now() WHERE id = ${row.id}`;
    await clearCookie();
    return { ok: false, locked: challenge, result: fail("That was the last try for this code. Please start again.", undefined, { code: "start_again" }) };
  }
  const typedHash = hashCode(token, code);
  const message = row.previous_hashes.some((h) => sameHash(h, typedHash))
    ? "That code was replaced by a newer one. Use the code in the newest email."
    : "That code isn't right. Check the newest email from us.";
  return { ok: false, result: fail(`${message} ${left} ${left === 1 ? "try" : "tries"} left.`, { code: "Wrong code" }) };
}

/** Leaves the step without finishing it (e.g. "use a different account"). */
export async function cancelChallenge() {
  const token = await currentToken();
  if (token) await sql`UPDATE auth_challenges SET closed_at = now() WHERE token_hash = ${hashToken(token)} AND consumed_at IS NULL AND closed_at IS NULL`;
  await clearCookie();
}

/** Housekeeping: finished steps are kept a day for the hourly limit and then removed. */
export async function pruneChallenges() {
  await sql`DELETE FROM auth_challenges WHERE expires_at < now() - interval '1 day'`;
}
