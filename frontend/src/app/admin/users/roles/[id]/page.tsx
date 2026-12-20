import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/layout-bits";
import { api } from "@/services/api-client";
import { requireRole } from "@/services/auth";
import { pluralize } from "@/utils";
import { ROLE_LABELS } from "@pawmap/shared/constants";
import { formatRelative } from "@pawmap/shared/format";
import { roleValue, type AccessRole } from "@pawmap/shared/permissions";
import { DeleteRoleButton, RoleForm } from "../role-form";

export const metadata: Metadata = { title: "Change a role" };

export default async function RolePage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const role = await api<AccessRole>(`/api/admin/roles/${id}`);
  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Users", href: "/admin/users" }, { label: "Roles and permissions", href: "/admin/users/roles" }, { label: role.name }]}
        title={role.name}
        meta={
          <p className="text-sm text-muted-foreground">
            {role.baseRole !== "staff" && !role.isDefault && `${ROLE_LABELS[role.baseRole]} · `}
            {role.people ? <Link href={`/admin/users?role=${roleValue(role.baseRole, role.id)}`} className="tap text-primary hover:underline">{pluralize(role.people, "person has", "people have")} this role</Link> : "No one has this role yet"}
            {role.updatedBy && ` · Changed ${formatRelative(role.updatedAt)} by ${role.updatedBy}`}
          </p>
        }
        actions={!role.isDefault && role.people === 0 && <DeleteRoleButton id={role.id} name={role.name} />}
      />
      {/* A newer version (someone else saved first) starts the form again. */}
      <RoleForm key={role.updatedAt.toISOString()} role={role} start={role} />
    </div>
  );
}
