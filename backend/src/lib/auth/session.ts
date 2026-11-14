import { createHash, randomBytes } from "node:crypto";
import type { Role, UserStatus } from "@pawmap/shared/constants";
import type { SessionUser } from "@pawmap/shared/types";
import { sql } from "@/config/database";
import { cookies, requestIp, requestState, requestUserAgent } from "@/lib/request";

export const SESSION_COOKIE = "pawmap_session";
const SESSION_DAYS = 30;

export type { SessionUser };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// Secure cookies are only sent over HTTPS, so enable them when the app is served that way.
const secureCookies = () => (process.env.APP_URL ?? "").startsWith("https://");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await sql`
    INSERT INTO sessions (id, user_id, expires_at, ip, user_agent)
    VALUES (${hashToken(token)}, ${userId}, ${expires}, ${requestIp()}, ${requestUserAgent()})`;
  await sql`UPDATE users SET last_login_at = now() WHERE id = ${userId}`;
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/",
    expires,
  });
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await sql`DELETE FROM sessions WHERE id = ${hashToken(token)}`;
  store.delete(SESSION_COOKIE);
}

/** Signs a user out everywhere, e.g. after a password change or suspension. */
export async function revokeUserSessions(userId: string, exceptCurrent = false) {
  const token = exceptCurrent ? (await cookies()).get(SESSION_COOKIE)?.value : undefined;
  if (token) {
    await sql`DELETE FROM sessions WHERE user_id = ${userId} AND id <> ${hashToken(token)}`;
  } else {
    await sql`DELETE FROM sessions WHERE user_id = ${userId}`;
  }
}

/** The signed-in user for this request, or null. Loaded once per request. */
export function getCurrentUser(): Promise<SessionUser | null> {
  const state = requestState();
  if (!state) return Promise.resolve(null);
  state.user ??= loadUser();
  return state.user;
}

async function loadUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const id = hashToken(token);
  const [row] = await sql<
    {
      id: string; email: string; full_name: string; phone: string | null; role: Role; status: UserStatus;
      shelter_id: string | null; can_view_sensitive: boolean; must_change_password: boolean; last_seen_at: Date;
      avatar_id: string | null;
    }[]
  >`
    SELECT u.id, u.email, u.full_name, u.phone, u.role, u.status, u.shelter_id,
           u.can_view_sensitive, u.must_change_password, s.last_seen_at, u.avatar_id::text
      FROM sessions s
      JOIN users u ON u.id = s.user_id
     WHERE s.id = ${id} AND s.expires_at > now()`;
  if (!row || row.status !== "active") return null;
  if (Date.now() - row.last_seen_at.getTime() > 5 * 60_000) {
    sql`UPDATE sessions SET last_seen_at = now() WHERE id = ${id}`.catch(() => {});
  }
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role,
    status: row.status,
    shelterId: row.shelter_id,
    canViewSensitive: row.role === "admin" || row.can_view_sensitive,
    mustChangePassword: row.must_change_password,
    avatarUrl: row.avatar_id ? `/api/files/${row.avatar_id}` : null,
  };
}

// --- Login throttling --------------------------------------------------------

const MAX_FAILURES_PER_ACCOUNT = 5;
const MAX_FAILURES_PER_IP = 25;
const WINDOW = "15 minutes";

export async function isLoginThrottled(email: string) {
  const ip = requestIp();
  const [row] = await sql<{ by_email: number; by_ip: number }[]>`
    SELECT
      count(*) FILTER (WHERE email = ${email})::int AS by_email,
      count(*) FILTER (WHERE ip IS NOT DISTINCT FROM ${ip}::inet)::int AS by_ip
    FROM login_attempts
    WHERE success = false AND created_at > now() - ${WINDOW}::interval`;
  return row.by_email >= MAX_FAILURES_PER_ACCOUNT || row.by_ip >= MAX_FAILURES_PER_IP;
}

export async function recordLoginAttempt(email: string, success: boolean) {
  const ip = requestIp();
  await sql`INSERT INTO login_attempts (email, ip, success) VALUES (${email}, ${ip}, ${success})`;
  if (success) {
    await sql`DELETE FROM login_attempts WHERE email = ${email} AND success = false`;
  }
}
