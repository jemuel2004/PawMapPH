import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/layout-bits";
import { api } from "@/services/api-client";
import { requireRole } from "@/services/auth";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { permissionModules, permissionsFor, type AccessRole, type Permission } from "@pawmap/shared/permissions";
import { RoleForm } from "../role-form";

export const metadata: Metadata = { title: "New role" };

/** A new role, starting from the one in ?from= or from what every account can do. */
export default async function NewRolePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireRole("admin");
  const from = Number(getParam(await searchParams, "from"));
  const { roles } = await api<{ roles: AccessRole[] }>("/api/admin/roles");
  const original = roles.find((r) => r.id === from);
  const usual = (baseRole: AccessRole["baseRole"]) => roles.find((r) => r.isDefault && r.baseRole === baseRole)?.permissions ?? [];
  const community = new Set<string>(permissionModules.filter((m) => m.roles.includes("client")).map((m) => m.key));
  const standard: Record<AccessRole["baseRole"], Permission[]> = {
    staff: permissionsFor("staff").filter((p) => community.has(p.split(".")[0])),
    client: usual("client"),
    rescuer: usual("rescuer"),
    shelter_manager: usual("shelter_manager"),
  };
  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Users", href: "/admin/users" }, { label: "Roles and permissions", href: "/admin/users/roles" }, { label: "New role" }]}
        title="New role"
        description={original ? `Starts with what "${original.name}" can do. Give it a name, then change what it includes.` : "Give it a name, then choose what it includes."}
      />
      <RoleForm start={original ?? { baseRole: "staff", description: "", permissions: standard.staff }} standard={standard} />
    </div>
  );
}
