import { fail, parseInput, unexpected, type ActionResult } from "@pawmap/shared/action";
import { ROLE_HOME, type Role } from "@pawmap/shared/constants";
import { safeNextPath } from "@pawmap/shared/redirects";
import { sql } from "@/config/database";
import { audit } from "@/lib/audit";
import { cancelChallenge, checkCode, currentChallenge, openChallenge, resendCode } from "@/lib/auth/challenge";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession, getCurrentUser } from "@/lib/auth/session";
import { attemptSucceeded, recordAttempt, startCooldown, takeAttempt } from "@/lib/auth/throttle";
import { queueLoginAlert } from "@/lib/email/outbox";
import { getSettings } from "@/lib/settings";
import { loginSchema, registerSchema } from "./auth.validation";

// Hash of a random string: keeps "unknown email" as slow as "wrong password".
const DUMMY_HASH = "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86) + "==";

type Account = { id: string; email: string; password_hash: string; role: Role; status: string; full_name: string; two_factor: boolean };

const minutes = (seconds: number) => {
  const n = Math.max(1, Math.ceil(seconds / 60));
  return `${n} ${n === 1 ? "minute" : "minutes"}`;
};

/** Sign-in is paused. The form counts the seconds down; the server keeps refusing until they're over. */
const cooldown = (seconds: number) =>
  fail(`Too many unsuccessful tries, so signing in is paused. Try again in ${minutes(seconds)}.`, undefined, { code: "cooldown", retryAfter: seconds });

const inactive = (status: string) =>
  fail(
    status === "suspended"
      ? "This account is suspended. Contact the PawMap PH team if you think this is a mistake."
      : "This account has been deactivated.",
  );

/** Whether this account enters an emailed code after its password: its own choice, or the site's rule. */
export async function needsCode(account: { role: Role; two_factor: boolean }) {
  const policy = (await getSettings())["security.two_factor"];
  return account.two_factor || policy === "everyone" || (policy === "staff" && (account.role === "admin" || account.role === "staff"));
}

/** Every check has passed: starts the session, notes it and tells the owner by email. */
async function finishSignIn(user: Pick<Account, "id" | "email" | "role" | "full_name" | "two_factor">, next: string | null | undefined): Promise<ActionResult> {
  const sessionId = await createSession(user.id);
  await recordAttempt(user.email, true);
  await audit({
    actor: { id: user.id, fullName: user.full_name, role: user.role },
    action: "auth.login",
    entityType: "user",
    entityId: user.id,
    summary: "Signed in",
  });
  // An alert that can't be queued must not undo a sign-in that already happened.
  await queueLoginAlert({ id: user.id, email: user.email, fullName: user.full_name, usesCodes: await needsCode(user) }, sessionId).catch((err) =>
    console.error("[auth] could not queue the sign-in alert:", err),
  );
  return { ok: true, redirect: safeNextPath(next) ?? ROLE_HOME[user.role] };
}

/** Step one: checks the password. Starts a session, or sends a code when the account needs one. */
export async function login(input: Record<string, unknown>): Promise<ActionResult> {
  const parsed = parseInput(loginSchema, input);
  if (!parsed.success) return parsed.result;
  const { email: address, password: pw, next } = parsed.data;

  try {
    const attempt = await takeAttempt(address);
    if (!attempt.allowed) return cooldown(attempt.seconds);

    const [user] = await sql<Account[]>`
      SELECT id, email::text, password_hash, role, status, full_name, two_factor FROM users WHERE email = ${address}`;
    const valid = await verifyPassword(pw, user?.password_hash ?? DUMMY_HASH);
    if (!user || !valid) {
      await recordAttempt(address, false);
      if (attempt.triesLeft === 0) {
        await audit({
          actor: null,
          action: "auth.locked",
          entityType: "user",
          entityId: user?.id ?? null,
          summary: `Paused sign-in for ${address} for ${minutes(attempt.cooldown)} after too many wrong passwords`,
        });
        return cooldown(attempt.cooldown);
      }
      // Worded the same whether or not the account exists.
      const left = attempt.triesLeft <= 2 ? ` ${attempt.triesLeft} more ${attempt.triesLeft === 1 ? "try" : "tries"} before a ${minutes(attempt.cooldown).replace(" minutes", "-minute")} pause.` : "";
      return fail(`That email and password don't match an account.${left}`, { password: "Check your email and password." });
    }
    await attemptSucceeded(address, attempt);
    if (user.status !== "active") return inactive(user.status);

    if (await needsCode(user)) {
      const sent = await openChallenge({ id: user.id, fullName: user.full_name }, { purpose: "login", email: user.email, nextPath: safeNextPath(next) });
      if (!sent.ok) return sent;
      return { ok: true, message: sent.message, redirect: "/login/verify" };
    }
    return await finishSignIn(user, next);
  } catch (err) {
    return unexpected(err, "login");
  }
}

/** The code step this browser is in, for the page that asks for it. */
export async function challenge() {
  return { challenge: await currentChallenge("login") };
}

/** Step two: checks the emailed code and starts the session. */
export async function verifyCode(input: Record<string, unknown>): Promise<ActionResult> {
  try {
    const checked = await checkCode("login", input.code);
    if (!checked.ok) {
      if (!checked.locked) return checked.result;
      // Five wrong codes: whoever has the password waits as long as someone guessing it.
      const seconds = await startCooldown(checked.locked.email);
      await audit({
        actor: null,
        action: "auth.locked",
        entityType: "user",
        entityId: checked.locked.userId,
        summary: `Paused sign-in for ${checked.locked.email} for ${minutes(seconds)} after too many wrong codes`,
      });
      return fail(`That was the last try for this code, so signing in is paused. Try again in ${minutes(seconds)}.`, undefined, { code: "cooldown", retryAfter: seconds });
    }
    const [user] = await sql<Account[]>`
      UPDATE users SET email_verified_at = coalesce(email_verified_at, now())
       WHERE id = ${checked.challenge.userId} AND email = ${checked.challenge.email}
       RETURNING id, email::text, password_hash, role, status, full_name, two_factor`;
    if (!user) return fail("This step has expired. Please sign in again.", undefined, { code: "start_again" });
    if (user.status !== "active") return inactive(user.status);
    return await finishSignIn(user, checked.challenge.nextPath);
  } catch (err) {
    return unexpected(err, "verifyCode");
  }
}

export async function resendLoginCode(): Promise<ActionResult<{ resendIn: number }>> {
  try {
    return await resendCode("login");
  } catch (err) {
    return unexpected(err, "resendLoginCode");
  }
}

/** Creates a client account and signs it in (after a code, where everyone needs one). */
export async function register(input: Record<string, unknown>): Promise<ActionResult> {
  const settings = await getSettings();
  if (!settings["registration.open"]) {
    return fail("New sign-ups are paused right now. Please try again later.");
  }
  const parsed = parseInput(registerSchema, input);
  if (!parsed.success) return parsed.result;
  const data = parsed.data;

  const taken = () => fail("An account with this email already exists.", { email: "This email is already registered. Try signing in." });
  try {
    const [exists] = await sql`SELECT 1 FROM users WHERE email = ${data.email}`;
    if (exists) return taken();
    const [user] = await sql<Account[]>`
      INSERT INTO users (email, password_hash, full_name, phone, role)
      VALUES (${data.email}, ${await hashPassword(data.password)}, ${data.fullName}, ${data.phone}, 'client')
      ON CONFLICT (email) DO NOTHING
      RETURNING id, email::text, password_hash, role, status, full_name, two_factor`;
    // Another request registered the address while this one was hashing the password.
    if (!user) return taken();
    await audit({
      actor: { id: user.id, fullName: data.fullName, role: "client" },
      action: "auth.registered",
      entityType: "user",
      entityId: user.id,
      summary: `New client account registered (${data.email})`,
    });
    const next = safeNextPath(data.next);
    if (await needsCode(user)) {
      const sent = await openChallenge({ id: user.id, fullName: user.full_name }, { purpose: "login", email: user.email, nextPath: next });
      // The account exists either way; without a code the person can sign in once email works again.
      return sent.ok
        ? { ok: true, message: `Your account is ready. ${sent.message}`, redirect: "/login/verify" }
        : { ok: true, message: "Your account is ready, but we couldn't send your code. Please sign in to try again.", redirect: "/login" };
    }
    await createSession(user.id);
    return { ok: true, message: `Welcome to PawMap PH, ${data.fullName.split(" ")[0]}!`, redirect: next ?? "/account" };
  } catch (err) {
    return unexpected(err, "register");
  }
}

/** Ends the current session (clears the cookie). */
export async function logout(): Promise<ActionResult> {
  const user = await getCurrentUser();
  await destroySession();
  if (user) {
    await audit({ actor: user, action: "auth.logout", entityType: "user", entityId: user.id, summary: "Signed out" });
  }
  return { ok: true, redirect: "/" };
}

/** Gives up on the code step, e.g. to sign in with another account. */
export async function cancelSignIn(): Promise<ActionResult> {
  await cancelChallenge();
  return { ok: true, redirect: "/login" };
}
