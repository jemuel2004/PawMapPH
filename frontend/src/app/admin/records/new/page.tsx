import type { Metadata } from "next";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { api } from "@/services/api-client";
import { RecordForm } from "../record-form";

export const metadata: Metadata = { title: "Add animal record" };

export default async function NewRecordPage() {
  const user = await requirePermission("records.create");
  const categories = await api<{ id: number; name: string }[]>("/api/lookups/categories");
  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Animal records", href: "/admin/records" }, { label: "New record" }]}
        title="Add an animal record"
        description={`Records added here are attributed to PawMap PH community reports${can(user, "records.approve") ? " and marked verified" : ", and wait for someone to verify them"}.`}
      />
      <Panel className="max-w-4xl">
        <RecordForm categories={categories} />
      </Panel>
    </div>
  );
}
