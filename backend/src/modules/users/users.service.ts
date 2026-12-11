import { z } from "zod";
import { fail, parseInput, unexpected, type ActionResult } from "@pawmap/shared/action";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { generateTemporaryPassword, hashPassword } from "@/lib/auth/password";
import { revokeUserSessions } from "@/lib/auth/session";
import { clearCooldowns } from "@/lib/auth/throttle";
import { ROLE_LABELS, USER_STATUS_LABELS, type Role, type UserStatus } from "@pawmap/shared/constants";
import { sql } from "@/config/database";
import { notify } from "@/lib/notify";
import { email, enumOf, optionalPhone, requiredText } from "@pawmap/shared/validation";
import { likePattern, readListParams } from "@pawmap/shared/list-params";
import { notFound } from "@/utils/http-error";

async function activeAdminCount() {
  const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND status = 'active'`;
  return n;
}

export async function createUser(input: Record<string, unknown>): Promise<ActionResult<{ password: string; id: string }>> {
  const admin = await requireRole("admin");
  const parsed = parseInput(
    z.object({
      fullName: requiredText("Full name", 120, 2),
      email,
      phone: optionalPhone("Mobile number"),
      role: enumOf(ROLE_LABELS, "a role"),
      shelterId: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid().optional()),
      organization: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().max(160).optional()),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if (d.role === "shelter_manager" && !d.shelterId) return fail("Choose the shelter this manager works for.", { shelterId: "Choose a shelter" });
  const [exists] = await sql`SELECT 1 FROM users WHERE email = ${d.email}`;
  if (exists) return fail("An account with this email already exists.", { email: "Already registered" });
  const password = generateTemporaryPassword();
  try {
    const [u] = await sql<{ id: string }[]>`
      INSERT INTO users (email, password_hash, full_name, phone, role, shelter_id, must_change_password)
      VALUES (${d.email}, ${await hashPassword(password)}, ${d.fullName}, ${d.phone}, ${d.role},
              ${d.role === "shelter_manager" ? d.shelterId! : null}, true)
      RETURNING id`;
    if (d.role === "rescuer") {
      await sql`INSERT INTO rescuer_profiles (user_id, organization) VALUES (${u.id}, ${d.organization ?? null})`;
    }
    await audit({ actor: admin, action: "user.created", entityType: "user", entityId: u.id, summary: `Created ${ROLE_LABELS[d.role].toLowerCase()} account for ${d.fullName}` });
    // No redirect: the temporary password must be shown to the administrator once.
    return { ok: true, message: `Account created for ${d.fullName}.`, data: { password, id: u.id } };
  } catch (err) {
    return unexpected(err, "createUser");
  }
}

export async function updateUserDetails(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const parsed = parseInput(
    z.object({ id: z.string().uuid(), fullName: requiredText("Full name", 120, 2), email, phone: optionalPhone("Mobile number") }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const [clash] = await sql`SELECT 1 FROM users WHERE email = ${d.email} AND id <> ${d.id}`;
  if (clash) return fail("Another account already uses that email.", { email: "Already in use" });
  await sql`UPDATE users SET full_name = ${d.fullName}, email = ${d.email}, phone = ${d.phone} WHERE id = ${d.id}`;
  await audit({ actor: admin, action: "user.updated", entityType: "user", entityId: d.id, summary: `Updated account details for ${d.fullName}` });
  return { ok: true, message: "Account details saved." };
}

export async function changeUserRole(userId: string, role: Role, shelterId: string | null): Promise<ActionResult> {
  const admin = await requireRole("admin");
  if (!(role in ROLE_LABELS)) return fail("Choose a valid role.");
  const [u] = await sql<{ id: string; full_name: string; role: Role }[]>`SELECT id, full_name, role FROM users WHERE id = ${userId}`;
  if (!u) return fail("Account not found.");
  if (u.id === admin.id && role !== "admin") return fail("You can't remove your own administrator role. Ask another administrator.");
  if (u.role === "admin" && role !== "admin" && (await activeAdminCount()) <= 1) return fail("There must be at least one active administrator.");
  if (role === "shelter_manager" && !shelterId) return fail("Choose the shelter this person manages.");
  await sql`UPDATE users SET role = ${role}, shelter_id = ${role === "shelter_manager" ? shelterId : null} WHERE id = ${u.id}`;
  if (role === "rescuer") await sql`INSERT INTO rescuer_profiles (user_id) VALUES (${u.id}) ON CONFLICT DO NOTHING`;
  await notify("account.role_changed", [u.id], { role: ROLE_LABELS[role] }, role === "client" ? "/account" : `/${role === "shelter_manager" ? "shelter" : role}`);
  await audit({ actor: admin, action: "user.role_changed", entityType: "user", entityId: u.id, summary: `Changed ${u.full_name}'s role from ${ROLE_LABELS[u.role]} to ${ROLE_LABELS[role]}`, details: { from: u.role, to: role, shelterId } });
  return { ok: true, message: `${u.full_name} is now a ${ROLE_LABELS[role].toLowerCase()}.` };
}

export async function setUserStatus(userId: string, status: UserStatus, reason: string): Promise<ActionResult> {
  const admin = await requireRole("admin");
  if (!(status in USER_STATUS_LABELS)) return fail("Choose a valid status.");
  const [u] = await sql<{ id: string; full_name: string; role: Role; status: UserStatus }[]>`SELECT id, full_name, role, status FROM users WHERE id = ${userId}`;
  if (!u) return fail("Account not found.");
  if (u.id === admin.id) return fail("You can't change the status of your own account.");
  if (u.role === "admin" && status !== "active" && (await activeAdminCount()) <= 1) return fail("There must be at least one active administrator.");
  if (status !== "active" && !reason.trim()) return fail("Give a reason; it is kept in the audit log.");
  await sql`UPDATE users SET status = ${status} WHERE id = ${u.id}`;
  if (status !== "active") await revokeUserSessions(u.id);
  await audit({ actor: admin, action: `user.${status}`, entityType: "user", entityId: u.id, summary: `${status === "active" ? "Reactivated" : status === "suspended" ? "Suspended" : "Deactivated"} ${u.full_name}'s account`, details: { reason } });
  return { ok: true, message: status === "active" ? `${u.full_name} can sign in again.` : `${u.full_name} was ${status} and signed out everywhere.` };
}

export async function resetUserPassword(userId: string): Promise<ActionResult<{ password: string }>> {
  const admin = await requireRole("admin");
  const [u] = await sql<{ id: string; full_name: string; email: string }[]>`SELECT id, full_name, email::text FROM users WHERE id = ${userId}`;
  if (!u) return fail("Account not found.");
  const password = generateTemporaryPassword();
  await sql`UPDATE users SET password_hash = ${await hashPassword(password)}, must_change_password = true WHERE id = ${u.id}`;
  await revokeUserSessions(u.id);
  await clearCooldowns(u.email);
  await audit({ actor: admin, action: "user.password_reset", entityType: "user", entityId: u.id, summary: `Issued a temporary password to ${u.full_name}` });
  return { ok: true, message: "Temporary password created. Share it privately; it's shown only once.", data: { password } };
}

export async function setSensitiveAccess(userId: string, allowed: boolean): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const [u] = await sql<{ full_name: string }[]>`UPDATE users SET can_view_sensitive = ${allowed} WHERE id = ${userId} RETURNING full_name`;
  if (!u) return fail("Account not found.");
  await audit({ actor: admin, action: allowed ? "user.sensitive_granted" : "user.sensitive_revoked", entityType: "user", entityId: userId, summary: `${allowed ? "Granted" : "Removed"} access to exact sensitive-species locations for ${u.full_name}` });
  return { ok: true, message: allowed ? `${u.full_name} can now see exact locations of sensitive species.` : "Access removed." };
}

/** Data for /admin/users. */
export async function adminList(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["joined", "name", "login"] as const, defaultSort: "joined" });
  const role = p.get("role");
  const status = p.get("status");
  const pattern = p.q ? likePattern(p.q) : null;
  const where = sql`TRUE
    ${role && role in ROLE_LABELS ? sql`AND u.role = ${role}` : sql``}
    ${status && status in USER_STATUS_LABELS ? sql`AND u.status = ${status}` : sql``}
    ${pattern ? sql`AND (u.full_name ILIKE ${pattern} OR u.email::text ILIKE ${pattern} OR u.phone ILIKE ${pattern})` : sql``}`;
  const dir = p.dir === "asc" ? sql`ASC` : sql`DESC`;
  const order = p.sort === "name" ? sql`u.full_name ${dir}` : p.sort === "login" ? sql`u.last_login_at ${dir} NULLS LAST` : sql`u.created_at ${dir}`;
  const [rows, [{ total }], counts] = await Promise.all([
    sql<{ id: string; full_name: string; email: string; role: string; status: string; created_at: Date; last_login_at: Date | null; shelter: string | null; can_view_sensitive: boolean; avatar_url: string | null }[]>`
      SELECT u.id, u.full_name, u.email, u.role, u.status, u.created_at, u.last_login_at, s.name AS shelter, u.can_view_sensitive, CASE WHEN u.avatar_id IS NULL THEN NULL ELSE '/api/files/' || u.avatar_id END AS avatar_url
        FROM users u LEFT JOIN shelters s ON s.id = u.shelter_id
       WHERE ${where} ORDER BY ${order} LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM users u WHERE ${where}`,
    sql<{ role: string; n: number }[]>`SELECT role, count(*)::int AS n FROM users GROUP BY role`,
  ]);
  return { rows, total, counts };
}

/** Data for /admin/users/[id]. */
export async function adminUser(id: string) {
  const [u] = await sql<{ id: string; full_name: string; email: string; phone: string | null; role: Role; status: UserStatus; shelter_id: string | null; shelter_name: string | null; can_view_sensitive: boolean; must_change_password: boolean; created_at: Date; last_login_at: Date | null; avatar_url: string | null }[]>`
    SELECT u.id, u.full_name, u.email, u.phone, u.role, u.status, u.shelter_id, s.name AS shelter_name, u.can_view_sensitive, CASE WHEN u.avatar_id IS NULL THEN NULL ELSE '/api/files/' || u.avatar_id END AS avatar_url,
           u.must_change_password, u.created_at, u.last_login_at FROM users u LEFT JOIN shelters s ON s.id = u.shelter_id WHERE u.id = ${id}`;
  if (!u) throw notFound();
  const [shelters, [counts], activity, sessions] = await Promise.all([
    sql<{ id: string; name: string }[]>`SELECT id, name FROM shelters WHERE verification_status IN ('verified', 'pending') ORDER BY name`,
    sql<{ reports: number; cases: number; resolved: number; applications: number; posts: number; feedback: number }[]>`
      SELECT (SELECT count(*)::int FROM rescue_reports WHERE reporter_id = ${id}) AS reports,
             (SELECT count(*)::int FROM rescue_reports WHERE assigned_rescuer_id = ${id}) AS cases,
             (SELECT count(*)::int FROM rescue_reports WHERE assigned_rescuer_id = ${id} AND status = 'resolved') AS resolved,
             (SELECT count(*)::int FROM adoption_applications WHERE applicant_id = ${id}) AS applications,
             (SELECT count(*)::int FROM lost_found_reports WHERE reporter_id = ${id}) AS posts,
             (SELECT count(*)::int FROM feedback_reports WHERE user_id = ${id}) AS feedback`,
    sql<{ id: number; summary: string; created_at: Date; ip: string | null }[]>`
      SELECT id, summary, created_at, host(ip) AS ip FROM audit_logs WHERE actor_id = ${id} ORDER BY created_at DESC LIMIT 12`,
    sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sessions WHERE user_id = ${id} AND expires_at > now()`,
  ]);
  return { u, shelters, counts, activity, sessions };
}
