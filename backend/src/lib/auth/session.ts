import { createHash, randomBytes } from "node:crypto";
import { ROLE_LABELS, type Role, type UserStatus } from "@pawmap/shared/constants";
import { effectivePermissions } from "@pawmap/shared/permissions";
import type { SessionUser } from "@pawmap/shared/types";
import { sql } from "@/config/database";
import { cookies, requestIp, requestState, requestUserAgent } from "@/lib/request";
import { secureCookies } from "./cookies";

export const SESSION_COOKIE = "pawmap_session";
const SESSION_DAYS = 30;

export type { SessionUser };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Signs the user in on this browser. Returns the session's id. */
export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const id = hashToken(token);
  await sql`
    INSERT INTO sessions (id, user_id, expires_at, ip, user_agent)
    VALUES (${id}, ${userId}, ${expires}, ${requestIp()}, ${requestUserAgent()})`;
  await sql`UPDATE users SET last_login_at = now() WHERE id = ${userId}`;
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/",
    expires,
  });
  return id;
}

/** The id of the session this request came with, or null. */
export async function currentSessionId() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? hashToken(token) : null;
}

export async function destroySession() {
  const id = await currentSessionId();
  if (id) await sql`DELETE FROM sessions WHERE id = ${id}`;
  (await cookies()).delete(SESSION_COOKIE);
}

/** Signs a user out everywhere, e.g. after a password change or suspension, and ends sign-ins waiting for a code. */
export async function revokeUserSessions(userId: string, exceptCurrent = false) {
  await sql`UPDATE auth_challenges SET closed_at = now() WHERE user_id = ${userId} AND consumed_at IS NULL AND closed_at IS NULL`;
  const kept = exceptCurrent ? await currentSessionId() : null;
  await sql`DELETE FROM sessions WHERE user_id = ${userId} ${kept ? sql`AND id <> ${kept}` : sql``}`;
}

/** The signed-in user for this request, or null. Loaded once per request. */
export function getCurrentUser(): Promise<SessionUser | null> {
  const state = requestState();
  if (!state) return Promise.resolve(null);
  state.user ??= loadUser();
  return state.user;
}

/** Asks the database again whether this request's session is still good, for connections that stay open. */
export async function sessionIsActive(): Promise<boolean> {
  return (await loadUser()) !== null;
}

async function loadUser(): Promise<SessionUser | null> {
  const id = await currentSessionId();
  if (!id) return null;
  const [row] = await sql<
    {
      id: string; email: string; full_name: string; phone: string | null; role: Role; status: UserStatus;
      shelter_id: string | null; can_view_sensitive: boolean; must_change_password: boolean; last_seen_at: Date;
      avatar_id: string | null; role_name: string | null; permissions: string[] | null;
    }[]
  >`
    SELECT u.id, u.email, u.full_name, u.phone, u.role, u.status, u.shelter_id,
           u.can_view_sensitive, u.must_change_password, s.last_seen_at, u.avatar_id::text,
           access.role_name, access.permissions
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN user_access access ON access.user_id = u.id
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
    roleName: row.role_name ?? ROLE_LABELS[row.role],
    permissions: effectivePermissions(row.role, row.permissions ?? []),
    status: row.status,
    shelterId: row.shelter_id,
    canViewSensitive: row.role === "admin" || row.can_view_sensitive,
    mustChangePassword: row.must_change_password,
    avatarUrl: row.avatar_id ? `/api/files/${row.avatar_id}` : null,
  };
}
