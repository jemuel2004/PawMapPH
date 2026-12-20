import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { api } from "@/services/api-client";
import { requireRole } from "@/services/auth";
import { pluralize } from "@/utils";
import { ROLE_LABELS } from "@pawmap/shared/constants";
import { PERMISSION_ACTIONS, permissionModules, roleValue, type AccessRole, type Permission, type PermissionAction } from "@pawmap/shared/permissions";

export const metadata: Metadata = { title: "Roles and permissions" };

/** "Rescue reports (view, edit, approve)". What everyone can do is only listed for clients, who have nothing else. */
function summary(role: AccessRole) {
  return permissionModules
    .filter((m) => role.baseRole === "client" || !m.roles.includes("client"))
    .map((m) => ({ label: m.label, actions: (Object.keys(m.actions) as PermissionAction[]).filter((a) => role.permissions.includes(`${m.key}.${a}` as Permission)) }))
    .filter((m) => m.actions.length > 0)
    .map((m) => `${m.label} (${m.actions.map((a) => PERMISSION_ACTIONS[a].toLowerCase()).join(", ")})`)
    .join(" · ");
}

function Row({ name, badge, description, details, people, actions }: { name: string; badge?: string | false; description: string; details?: string; people: ReactNode; actions?: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-8 sm:px-5">
      <div className="min-w-0 max-w-3xl">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{name}</span>
          {badge && <Badge tone="neutral">{badge}</Badge>}
          <span className="text-sm text-muted-foreground">{people}</span>
        </p>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        {details && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{details}</p>}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </li>
  );
}

function RoleRow({ role }: { role: AccessRole }) {
  return (
    <Row
      name={role.name}
      badge={role.baseRole !== "staff" && !role.isDefault && ROLE_LABELS[role.baseRole]}
      description={role.description}
      details={summary(role) || "Nothing beyond signing in."}
      people={role.people ? <Link href={`/admin/users?role=${roleValue(role.baseRole, role.id)}`} className="tap hover:text-foreground hover:underline">{pluralize(role.people, "person", "people")}</Link> : "No one yet"}
      actions={
        <>
          <Link href={`/admin/users/roles/new?from=${role.id}`} className={buttonClass("ghost", "sm")} aria-label={`Copy ${role.name}`}>Copy</Link>
          <Link href={`/admin/users/roles/${role.id}`} className={buttonClass("secondary", "sm")} aria-label={`Change ${role.name}`}>Change</Link>
        </>
      }
    />
  );
}

export default async function RolesPage() {
  await requireRole("admin");
  const { roles, admins } = await api<{ roles: AccessRole[]; admins: number }>("/api/admin/roles");
  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Users", href: "/admin/users" }, { label: "Roles and permissions" }]}
        title="Roles and permissions"
        description="A role decides which pages people see and what they can do there. Changes apply from their next click."
        actions={<Link href="/admin/users/roles/new" className={buttonClass("primary", "md")}><Plus /> New role</Link>}
      />
      <div className="space-y-6">
        <Panel title="Administration area" description="For your team." bodyClassName="p-0">
          <ul className="divide-y divide-border">
            <Row
              name={ROLE_LABELS.admin}
              description="Everything in this area, including settings, roles and other administrators. This can't be changed."
              people={<Link href="/admin/users?role=admin" className="tap hover:text-foreground hover:underline">{pluralize(admins, "person", "people")}</Link>}
            />
            {roles.filter((r) => r.baseRole === "staff").map((r) => <RoleRow key={r.id} role={r} />)}
          </ul>
        </Panel>
        <Panel title="Community and partners" description="Clients, rescuers and shelter managers. New accounts get the standard role of their kind." bodyClassName="p-0">
          <ul className="divide-y divide-border">
            {roles.filter((r) => r.baseRole !== "staff").map((r) => <RoleRow key={r.id} role={r} />)}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
