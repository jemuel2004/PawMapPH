import { fail, type ActionResult } from "@pawmap/shared/action";
import { sql } from "@/config/database";
import type { SessionUser } from "./session";
import { verifyPassword } from "./password";
import { attemptSucceeded, takeAttempt } from "./throttle";

/**
 * Checks the signed-in person's current password before a sensitive change. Returns
 * the refusal to show, or null when it's right. Wrong tries are limited like
 * sign-ins, so a session left open somewhere can't be used to guess the password.
 */
export async function confirmPassword(user: SessionUser, typed: unknown): Promise<ActionResult<never> | null> {
  const key = `confirm:${user.id}`;
  const paused = (seconds: number) =>
    fail(`Too many wrong passwords. Try again in ${Math.max(1, Math.ceil(seconds / 60))} minutes.`, { current: "Too many tries" }, { code: "cooldown", retryAfter: seconds });
  const attempt = await takeAttempt(key);
  if (!attempt.allowed) return paused(attempt.seconds);
  const [row] = await sql<{ password_hash: string }[]>`SELECT password_hash FROM users WHERE id = ${user.id}`;
  if (!row || typeof typed !== "string" || !(await verifyPassword(typed, row.password_hash))) {
    return attempt.triesLeft === 0 ? paused(attempt.cooldown) : fail("Your current password is incorrect.", { current: "Incorrect password" });
  }
  await attemptSucceeded(key, attempt);
  return null;
}
