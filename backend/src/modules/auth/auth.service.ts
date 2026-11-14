import { fail, parseInput, unexpected, type ActionResult } from "@pawmap/shared/action";
import { ROLE_HOME, type Role } from "@pawmap/shared/constants";
import { safeNextPath } from "@pawmap/shared/redirects";
import { sql } from "@/config/database";
import { audit } from "@/lib/audit";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession, getCurrentUser, isLoginThrottled, recordLoginAttempt } from "@/lib/auth/session";
import { getSettings } from "@/lib/settings";
import { loginSchema, registerSchema } from "./auth.validation";

// Hash of a random string: keeps "unknown email" as slow as "wrong password".
const DUMMY_HASH = "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86) + "==";

/** Checks the password and starts a session (sets the session cookie). */
export async function login(input: Record<string, unknown>): Promise<ActionResult> {
  const parsed = parseInput(loginSchema, input);
  if (!parsed.success) return parsed.result;
  const { email: address, password: pw, next } = parsed.data;

  try {
    if (await isLoginThrottled(address)) {
      return fail("Too many unsuccessful attempts. Please wait 15 minutes before trying again.");
    }
    const [user] = await sql<{ id: string; password_hash: string; role: Role; status: string; full_name: string }[]>`
      SELECT id, password_hash, role, status, full_name FROM users WHERE email = ${address}`;
    const valid = await verifyPassword(pw, user?.password_hash ?? DUMMY_HASH);
    if (!user || !valid) {
      await recordLoginAttempt(address, false);
      return fail("That email and password don't match an account.", { password: "Check your email and password." });
    }
    if (user.status !== "active") {
      return fail(
        user.status === "suspended"
          ? "This account is suspended. Contact the PawMap PH team if you think this is a mistake."
          : "This account has been deactivated.",
      );
    }
    await recordLoginAttempt(address, true);
    await createSession(user.id);
    await audit({
      actor: { id: user.id, fullName: user.full_name, role: user.role },
      action: "auth.login",
      entityType: "user",
      entityId: user.id,
      summary: "Signed in",
    });
    return { ok: true, redirect: safeNextPath(next) ?? ROLE_HOME[user.role] };
  } catch (err) {
    return unexpected(err, "login");
  }
}

/** Creates a client account and signs it in. */
export async function register(input: Record<string, unknown>): Promise<ActionResult> {
  const settings = await getSettings();
  if (!settings["registration.open"]) {
    return fail("New sign-ups are paused right now. Please try again later.");
  }
  const parsed = parseInput(registerSchema, input);
  if (!parsed.success) return parsed.result;
  const data = parsed.data;

  try {
    const [exists] = await sql`SELECT 1 FROM users WHERE email = ${data.email}`;
    if (exists) {
      return fail("An account with this email already exists.", { email: "This email is already registered. Try signing in." });
    }
    const [user] = await sql<{ id: string }[]>`
      INSERT INTO users (email, password_hash, full_name, phone, role)
      VALUES (${data.email}, ${await hashPassword(data.password)}, ${data.fullName}, ${data.phone}, 'client')
      RETURNING id`;
    await createSession(user.id);
    await audit({
      actor: { id: user.id, fullName: data.fullName, role: "client" },
      action: "auth.registered",
      entityType: "user",
      entityId: user.id,
      summary: `New client account registered (${data.email})`,
    });
    return { ok: true, message: `Welcome to PawMap PH, ${data.fullName.split(" ")[0]}!`, redirect: safeNextPath(data.next) ?? "/account" };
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
