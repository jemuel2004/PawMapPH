import { conflict, fail, parseInput, refuse, unexpected, type ActionResult } from "@pawmap/shared/action";
import { readRoleValue } from "@pawmap/shared/permissions";
import { audit } from "@/lib/audit";
import { requirePermission, requireRole, type SessionUser } from "@/lib/auth";
import { generateTemporaryPassword, hashPassword } from "@/lib/auth/password";
import { revokeUserSessions } from "@/lib/auth/session";
import { clearCooldowns } from "@/lib/auth/throttle";
import { queueEmailChanged } from "@/lib/email/outbox";
import { ROLE_HOME, ROLE_LABELS, USER_STATUS_LABELS, type Role, type UserStatus } from "@pawmap/shared/constants";
import { sql, takeTurns, type Tx } from "@/config/database";
import { openCasesProblem } from "@/database/queries/rescuer";
import { notify } from "@/lib/notify";
import { contains } from "@/lib/search";
import { readListParams } from "@pawmap/shared/list-params";
import { notFound } from "@/utils/http-error";
import { assignable } from "../roles/roles.service";
import { createUserSchema, userDetailsSchema } from "./users.validation";

const isTeam = (role: Role) => role === "admin" || role === "staff";

/** Staff look after community accounts. Administrators and staff are handled by administrators only. */
function checkMayManage(actor: SessionUser, role: Role) {
  if (actor.role !== "admin" && isTeam(role)) throw refuse("Only administrators can do this for administrators and staff.");
}

type HeldUser = {
  id: string; full_name: string; email: string; role: Role; status: UserStatus; shelter_id: string | null;
  access_role_id: number | null; role_name: string | null;
};

/** The account as it is now, held until the transaction ends. */
async function holdUser(tx: Tx, id: string, actor: SessionUser) {
  // Changes to administrators take turns, so two at once can't leave the site without one.
  await takeTurns(tx, "administrators");
  const [u] = await tx<HeldUser[]>`
    SELECT u.id, u.full_name, u.email::text, u.role, u.status, u.shelter_id, u.access_role_id, access.role_name
      FROM users u LEFT JOIN user_access access ON access.user_id = u.id WHERE u.id = ${id} FOR UPDATE OF u`;
  if (!u) throw refuse("Account not found.");
  checkMayManage(actor, u.role);
  return u;
}

async function checkNotLastAdministrator(tx: Tx) {
  const [{ n }] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND status = 'active'`;
  if (n <= 1) throw refuse("There must be at least one active administrator.");
}

/** The chosen role, checked against what this person may give. */
async function chooseRole(tx: Tx, actor: SessionUser, value: string, shelterId: string | null) {
  const choice = readRoleValue(value);
  if (!choice) throw refuse("Choose a role.", { role: "Choose a role" });
  checkMayManage(actor, choice.role);
  let accessRoleId = choice.accessRoleId;
  let name: string = ROLE_LABELS[choice.role];
  if (accessRoleId) {
    const [r] = await tx<{ name: string; is_default: boolean }[]>`
      SELECT name::text AS name, is_default FROM access_roles WHERE id = ${accessRoleId} AND base_role = ${choice.role}`;
    if (!r) throw refuse("This role was deleted. Choose another one.", { role: "Choose another role" });
    name = r.name;
    if (r.is_default) accessRoleId = null;
  } else if (choice.role === "staff") {
    throw refuse("Choose which staff role this person has.", { role: "Choose a staff role" });
  }
  let shelter: string | null = null;
  if (choice.role === "shelter_manager") {
    if (!shelterId) throw refuse("Choose the shelter this person manages.", { shelterId: "Choose a shelter" });
    const [s] = await tx<{ id: string }[]>`SELECT id FROM shelters WHERE id = ${shelterId}`;
    if (!s) throw refuse("That shelter is no longer listed.", { shelterId: "Choose another shelter" });
    shelter = s.id;
  }
  return { role: choice.role, accessRoleId, name, shelterId: shelter };
}

export async function createUser(input: Record<string, unknown>): Promise<ActionResult<{ password: string; id: string }>> {
  const actor = await requirePermission("users.create");
  const parsed = parseInput(createUserSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const password = generateTemporaryPassword();
  const passwordHash = await hashPassword(password);
  try {
    const { id, roleName } = await sql.begin(async (tx) => {
      const role = await chooseRole(tx, actor, d.role, d.shelterId ?? null);
      const [u] = await tx<{ id: string }[]>`
        INSERT INTO users (email, password_hash, full_name, phone, role, access_role_id, shelter_id, must_change_password)
        VALUES (${d.email}, ${passwordHash}, ${d.fullName}, ${d.phone}, ${role.role}, ${role.accessRoleId}, ${role.shelterId}, true)
        ON CONFLICT (email) DO NOTHING RETURNING id`;
      if (!u) throw refuse("An account with this email already exists.", { email: "Already registered" });
      if (role.role === "rescuer") {
        await tx`INSERT INTO rescuer_profiles (user_id, organization) VALUES (${u.id}, ${d.organization ?? null})`;
      }
      return { id: u.id, roleName: role.name };
    });
    await audit({ actor, action: "user.created", entityType: "user", entityId: id, summary: `Created an account for ${d.fullName} (${roleName})` });
    // No redirect: the temporary password must be shown once to the person who made the account.
    return { ok: true, message: `Account created for ${d.fullName}.`, data: { password, id } };
  } catch (err) {
    return unexpected(err, "createUser");
  }
}

export async function updateUserDetails(input: Record<string, unknown>): Promise<ActionResult> {
  const actor = await requirePermission("users.edit");
  const parsed = parseInput(userDetailsSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  try {
    const previous = await sql.begin(async (tx) => {
      const u = await holdUser(tx, d.id, actor);
      const changed = u.email.toLowerCase() !== d.email;
      if (changed && u.id === actor.id) {
        throw refuse("Change your own email on your profile page, where your password confirms it.", { email: "Change this on your profile" });
      }
      if (changed) {
        const [clash] = await tx`SELECT 1 FROM users WHERE email = ${d.email} AND id <> ${u.id}`;
        if (clash) throw refuse("Another account already uses that email.", { email: "Already in use" });
      }
      // A new address hasn't been shown to reach this person yet.
      await tx`
        UPDATE users SET full_name = ${d.fullName}, email = ${d.email}, phone = ${d.phone},
               email_verified_at = CASE WHEN ${changed} THEN NULL ELSE email_verified_at END
         WHERE id = ${u.id}`;
      if (changed) await queueEmailChanged({ id: u.id, fullName: d.fullName }, u.email, d.email, tx);
      return changed ? u.email : null;
    });
    await audit({
      actor, action: "user.updated", entityType: "user", entityId: d.id,
      summary: `Updated account details for ${d.fullName}${previous ? ", including the sign-in email" : ""}`,
      details: previous ? { email: { from: previous, to: d.email } } : undefined,
    });
    return { ok: true, message: previous ? `Saved. ${d.fullName} now signs in with ${d.email}.` : "Account details saved." };
  } catch (err) {
    return unexpected(err, "updateUserDetails");
  }
}

export async function changeUserRole(userId: string, roleChoice: string, shelterId: string | null): Promise<ActionResult> {
  const actor = await requirePermission("users.edit");
  const { before, next } = await sql.begin(async (tx) => {
    const before = await holdUser(tx, userId, actor);
    const next = await chooseRole(tx, actor, roleChoice, shelterId);
    if (before.role === next.role && before.access_role_id === next.accessRoleId && before.shelter_id === next.shelterId) {
      throw conflict(`${before.full_name} already has this role.`);
    }
    if (before.id === actor.id && next.role !== "admin") throw refuse("You can't remove your own administrator role. Ask another administrator.");
    if (before.role === "admin" && next.role !== "admin" && before.status === "active") await checkNotLastAdministrator(tx);
    if (before.role === "rescuer" && next.role !== "rescuer") {
      const problem = await openCasesProblem(before.id, before.full_name, tx);
      if (problem) throw refuse(problem);
    }
    await tx`
      UPDATE users SET role = ${next.role}, access_role_id = ${next.accessRoleId}, shelter_id = ${next.shelterId} WHERE id = ${before.id}`;
    if (next.role === "rescuer") await tx`INSERT INTO rescuer_profiles (user_id) VALUES (${before.id}) ON CONFLICT DO NOTHING`;
    await notify("account.role_changed", [before.id], { role: next.name }, ROLE_HOME[next.role], tx);
    return { before, next };
  });
  const from = before.role_name ?? ROLE_LABELS[before.role];
  await audit({
    actor, action: "user.role_changed", entityType: "user", entityId: before.id, summary: `Changed ${before.full_name}'s role from ${from} to ${next.name}`,
    details: { from: before.role, fromRole: from, to: next.role, toRole: next.name, shelterId: next.shelterId },
  });
  return { ok: true, message: `${before.full_name}'s role is now ${next.name}.` };
}

export async function setUserStatus(userId: string, status: UserStatus, reason: string): Promise<ActionResult> {
  const actor = await requirePermission("users.manage");
  if (status !== "active" && !reason.trim()) return fail("Give a reason; it is kept in the audit log.");
  const { u, openCases } = await sql.begin(async (tx) => {
    const u = await holdUser(tx, userId, actor);
    if (u.id === actor.id) throw refuse("You can't change the status of your own account.");
    if (u.status === status) throw conflict(`This account is already ${USER_STATUS_LABELS[status].toLowerCase()}.`);
    if (u.role === "admin" && u.status === "active") await checkNotLastAdministrator(tx);
    await tx`UPDATE users SET status = ${status} WHERE id = ${u.id}`;
    const openCases = status !== "active" && u.role === "rescuer" ? await openCasesProblem(u.id, u.full_name, tx) : null;
    return { u, openCases };
  });
  if (status !== "active") await revokeUserSessions(u.id);
  await audit({ actor, action: `user.${status}`, entityType: "user", entityId: u.id, summary: `${status === "active" ? "Reactivated" : status === "suspended" ? "Suspended" : "Deactivated"} ${u.full_name}'s account`, details: { reason } });
  return {
    ok: true,
    message: status === "active" ? `${u.full_name} can sign in again.` : `${u.full_name} was ${status} and signed out everywhere.${openCases ? ` ${openCases}` : ""}`,
  };
}

export async function resetUserPassword(userId: string): Promise<ActionResult<{ password: string }>> {
  const actor = await requirePermission("users.manage");
  const password = generateTemporaryPassword();
  const passwordHash = await hashPassword(password);
  const u = await sql.begin(async (tx) => {
    const u = await holdUser(tx, userId, actor);
    if (u.id === actor.id) throw refuse("Change your own password on your profile page.");
    await tx`UPDATE users SET password_hash = ${passwordHash}, must_change_password = true WHERE id = ${u.id}`;
    return u;
  });
  await revokeUserSessions(u.id);
  await clearCooldowns(u.email);
  await audit({ actor, action: "user.password_reset", entityType: "user", entityId: u.id, summary: `Issued a temporary password to ${u.full_name}` });
  return { ok: true, message: "Temporary password created. Share it privately; it's shown only once.", data: { password } };
}

/** Exact locations of protected species. Only administrators decide who sees them. */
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
  // "staff" for a kind of account, "staff:4" for one role. Accounts without a role id have the default one.
  const role = readRoleValue(p.get("role"));
  const status = p.get("status");
  const where = sql`TRUE
    ${role ? sql`AND u.role = ${role.role}` : sql``}
    ${role?.accessRoleId ? sql`AND coalesce(u.access_role_id, (SELECT id FROM access_roles WHERE is_default AND base_role = u.role)) = ${role.accessRoleId}` : sql``}
    ${status && status in USER_STATUS_LABELS ? sql`AND u.status = ${status}` : sql``}
    ${p.q ? sql`AND (${contains(p.q, "u.full_name", "u.email", "u.phone")})` : sql``}`;
  const dir = p.dir === "asc" ? sql`ASC` : sql`DESC`;
  const order = p.sort === "name" ? sql`u.full_name ${dir}` : p.sort === "login" ? sql`u.last_login_at ${dir} NULLS LAST` : sql`u.created_at ${dir}`;
  const [rows, [{ total }], counts, [chosen]] = await Promise.all([
    sql<{ id: string; full_name: string; email: string; role: Role; role_name: string | null; status: string; created_at: Date; last_login_at: Date | null; shelter: string | null; can_view_sensitive: boolean; avatar_url: string | null }[]>`
      SELECT u.id, u.full_name, u.email, u.role, access.role_name, u.status, u.created_at, u.last_login_at, s.name AS shelter, u.can_view_sensitive, CASE WHEN u.avatar_id IS NULL THEN NULL ELSE '/api/files/' || u.avatar_id END AS avatar_url
        FROM users u LEFT JOIN shelters s ON s.id = u.shelter_id LEFT JOIN user_access access ON access.user_id = u.id
       WHERE ${where} ORDER BY ${order} LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM users u WHERE ${where}`,
    sql<{ role: string; n: number }[]>`SELECT role, count(*)::int AS n FROM users GROUP BY role`,
    role?.accessRoleId
      ? sql<{ name: string }[]>`SELECT name::text AS name FROM access_roles WHERE id = ${role.accessRoleId} AND base_role = ${role.role}`
      : Promise.resolve<{ name: string }[]>([]),
  ]);
  return { rows, total, counts, roleName: chosen?.name ?? null };
}

/** Data for /admin/users/[id]. `manageable` is false when only an administrator may change the account. */
export async function adminUser(id: string, viewer: SessionUser) {
  const [u] = await sql<{ id: string; full_name: string; email: string; phone: string | null; role: Role; role_name: string | null; access_role_id: number | null; status: UserStatus; shelter_id: string | null; shelter_name: string | null; can_view_sensitive: boolean; must_change_password: boolean; created_at: Date; last_login_at: Date | null; avatar_url: string | null }[]>`
    SELECT u.id, u.full_name, u.email, u.phone, u.role, access.role_name, u.access_role_id, u.status, u.shelter_id, s.name AS shelter_name, u.can_view_sensitive, CASE WHEN u.avatar_id IS NULL THEN NULL ELSE '/api/files/' || u.avatar_id END AS avatar_url,
           u.must_change_password, u.created_at, u.last_login_at FROM users u LEFT JOIN shelters s ON s.id = u.shelter_id
      LEFT JOIN user_access access ON access.user_id = u.id WHERE u.id = ${id}`;
  if (!u) throw notFound();
  const [shelters, [counts], activity, sessions, roles] = await Promise.all([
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
    assignable(viewer),
  ]);
  return { u, shelters, counts, activity, sessions, roles, manageable: viewer.role === "admin" || !isTeam(u.role) };
}
