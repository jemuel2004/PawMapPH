import type { Metadata } from "next";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";
import { api } from "@/services/api-client";
import { NewUserForm } from "./form";

export const metadata: Metadata = { title: "New account" };

export default async function NewUserPage() {
  await requireRole("admin");
  const shelters = await api<{ id: string; name: string }[]>("/api/lookups/shelters");
  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Users", href: "/admin/users" }, { label: "New account" }]}
        title="Create an account"
        description="Use this for rescuers, shelter managers and other administrators. Clients usually register themselves."
      />
      <Panel className="max-w-3xl"><NewUserForm shelters={shelters} /></Panel>
    </div>
  );
}
