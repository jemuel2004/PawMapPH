import { conflict, parseInput, refuse, unexpected, type ActionResult } from "@pawmap/shared/action";
import { ROLE_LABELS, type Role } from "@pawmap/shared/constants";
import {
  effectivePermissions, PERMISSION_MODULES, type AccessRole, type Permission, type PermissionModule, type RoleOption,
} from "@pawmap/shared/permissions";
import { audit } from "@/lib/audit";
import { requireRole, type SessionUser } from "@/lib/auth";
import { sql, type Tx } from "@/config/database";
import { notFound } from "@/utils/http-error";
import { roleSchema } from "./roles.validation";

type RoleRow = {
  id: number; base_role: AccessRole["baseRole"]; name: string; description: string; permissions: string[]; is_default: boolean;
  updated_at: Date; updated_by: string | null; people: number;
};

const roleColumns = () => sql`
  r.id, r.base_role, r.name::text AS name, r.description, r.permissions, r.is_default, r.updated_at, editor.full_name AS updated_by,
  (SELECT count(*)::int FROM user_access a WHERE a.access_role_id = r.id) AS people`;

const toRole = (r: RoleRow): AccessRole => ({
  id: r.id,
  baseRole: r.base_role,
  name: r.name,
  description: r.description,
  permissions: effectivePermissions(r.base_role, r.permissions),
  isDefault: r.is_default,
  updatedAt: r.updated_at,
  updatedBy: r.updated_by,
  people: r.people,
});

/** Data for /admin/users/roles. */
export async function list() {
  const [rows, [{ admins }]] = await Promise.all([
    sql<RoleRow[]>`
      SELECT ${roleColumns()} FROM access_roles r LEFT JOIN users editor ON editor.id = r.updated_by
       ORDER BY array_position(ARRAY['staff', 'rescuer', 'shelter_manager', 'client'], r.base_role), r.is_default DESC, r.name`,
    sql<{ admins: number }[]>`SELECT count(*)::int AS admins FROM users WHERE role = 'admin'`,
  ]);
  return { roles: rows.map(toRole), admins };
}

/** Data for /admin/users/roles/[id]. */
export async function detail(id: number) {
  const [row] = await sql<RoleRow[]>`
    SELECT ${roleColumns()} FROM access_roles r LEFT JOIN users editor ON editor.id = r.updated_by WHERE r.id = ${id}`;
  if (!row) throw notFound("Role not found.");
  return toRole(row);
}

/** The roles this person may give to someone. Only administrators choose administrators and staff. */
export async function assignable(user: SessionUser): Promise<RoleOption[]> {
  const rows = await sql<{ id: number; base_role: Role; name: string; description: string; is_default: boolean }[]>`
    SELECT id, base_role, name::text AS name, description, is_default FROM access_roles
     WHERE ${user.role === "admin"} OR base_role <> 'staff'
     ORDER BY array_position(ARRAY['client', 'rescuer', 'shelter_manager', 'staff'], base_role), is_default DESC, name`;
  const options: RoleOption[] = rows.map((r) => ({ id: r.is_default ? null : r.id, baseRole: r.base_role, name: r.name, description: r.description, isDefault: r.is_default }));
  if (user.role === "admin") {
    options.push({ id: null, baseRole: "admin", name: ROLE_LABELS.admin, description: "Full access, including settings, roles and other administrators.", isDefault: true });
  }
  return options;
}

const isCommunity = (p: Permission) => (PERMISSION_MODULES[p.split(".")[0] as PermissionModule].roles as readonly Role[]).includes("client");

async function holdRole(tx: Tx, id: number) {
  const [r] = await tx<{ id: number; base_role: Role; name: string; permissions: string[]; is_default: boolean; updated_at: Date }[]>`
    SELECT id, base_role, name::text AS name, permissions, is_default, updated_at FROM access_roles WHERE id = ${id} FOR UPDATE`;
  if (!r) throw refuse("This role was deleted.");
  return r;
}

/** Adds a role, or changes one. Everyone who has it gets the new permissions with their next click. */
export async function saveRole(input: Record<string, unknown>, id: number | null): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const parsed = parseInput(roleSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const builtIn = Object.values(ROLE_LABELS).some((label) => label.toLowerCase() === d.name.toLowerCase());
  try {
    const result = await sql.begin(async (tx) => {
      const before = id === null ? null : await holdRole(tx, id);
      if (builtIn && before?.name.toLowerCase() !== d.name.toLowerCase()) {
        throw refuse(`"${d.name}" is a built-in name. Choose another one.`, { name: "Choose another name" });
      }
      if (before && d.version && before.updated_at.toISOString() !== d.version) {
        throw conflict("Someone else changed this role while you had it open. Here is the current version.");
      }
      // The kind of account is fixed once a role exists: people who have it are that kind.
      const baseRole = before?.base_role ?? d.baseRole;
      const permissions = effectivePermissions(baseRole, d.permissions);
      if (baseRole === "staff" && permissions.every(isCommunity)) {
        throw refuse("Choose at least one area this role works in.", { permissions: "Choose at least one permission" });
      }
      const [taken] = await tx`SELECT 1 FROM access_roles WHERE name = ${d.name} AND id IS DISTINCT FROM ${id}`;
      if (taken) throw refuse("Another role already has this name.", { name: "Already used" });
      const description = d.description ?? "";
      if (before) {
        await tx`UPDATE access_roles SET name = ${d.name}, description = ${description}, permissions = ${permissions}, updated_by = ${admin.id} WHERE id = ${before.id}`;
      } else {
        const [row] = await tx<{ id: number }[]>`
          INSERT INTO access_roles (base_role, name, description, permissions, updated_by)
          VALUES (${baseRole}, ${d.name}, ${description}, ${permissions}, ${admin.id}) RETURNING id`;
        id = row.id;
      }
      const old = before ? effectivePermissions(baseRole, before.permissions) : [];
      return { created: !before, added: permissions.filter((p) => !old.includes(p)), removed: old.filter((p) => !permissions.includes(p)) };
    });
    await audit({
      actor: admin, action: result.created ? "role.created" : "role.updated", entityType: "access_role", entityId: id,
      summary: `${result.created ? "Added" : "Changed"} the role "${d.name}"`, details: { added: result.added, removed: result.removed },
    });
    return { ok: true, message: result.created ? `"${d.name}" added. You can now give it to people.` : `"${d.name}" saved.`, redirect: "/admin/users/roles" };
  } catch (err) {
    return unexpected(err, "saveRole");
  }
}

export async function deleteRole(id: number): Promise<ActionResult> {
  const admin = await requireRole("admin");
  try {
    const role = await sql.begin(async (tx) => {
      const role = await holdRole(tx, id);
      if (role.is_default) throw refuse(`"${role.name}" is the role every new ${ROLE_LABELS[role.base_role].toLowerCase()} gets, so it can't be deleted. You can change what it allows.`);
      const [{ n }] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM users WHERE access_role_id = ${id}`;
      if (n) throw refuse(`${n === 1 ? "One person has" : `${n} people have`} this role. Give ${n === 1 ? "them" : "each of them"} another role first.`);
      await tx`DELETE FROM access_roles WHERE id = ${id}`;
      return role;
    });
    await audit({ actor: admin, action: "role.deleted", entityType: "access_role", entityId: id, summary: `Deleted the role "${role.name}"`, details: { permissions: role.permissions } });
    return { ok: true, message: `"${role.name}" deleted.`, redirect: "/admin/users/roles" };
  } catch (err) {
    return unexpected(err, "deleteRole");
  }
}
