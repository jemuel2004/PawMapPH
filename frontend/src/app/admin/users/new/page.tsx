import type { Metadata } from "next";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import type { RoleOption } from "@pawmap/shared/permissions";
import { api } from "@/services/api-client";
import { NewUserForm } from "./form";

export const metadata: Metadata = { title: "New account" };

export default async function NewUserPage() {
  await requirePermission("users.create");
  const [shelters, roles] = await Promise.all([api<{ id: string; name: string }[]>("/api/lookups/shelters"), api<RoleOption[]>("/api/lookups/roles")]);
  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Users", href: "/admin/users" }, { label: "New account" }]}
        title="Create an account"
        description="For people on your team, rescuers and shelter managers. Clients usually register themselves."
      />
      <Panel className="max-w-3xl"><NewUserForm shelters={shelters} roles={roles} /></Panel>
    </div>
  );
}
