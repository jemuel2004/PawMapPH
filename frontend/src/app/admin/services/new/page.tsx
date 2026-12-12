import type { Metadata } from "next";
import { saveService } from "@/actions/directory";
import { ServiceForm } from "@/components/forms/listing-forms";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";

export const metadata: Metadata = { title: "Add veterinary service" };

export default async function NewServicePage() {
  await requirePermission("services.create");
  return (
    <div className="animate-fade-in">
      <PageHeader breadcrumbs={[{ label: "Veterinary services", href: "/admin/services" }, { label: "Add" }]} title="Add a veterinary or welfare service" />
      <Panel className="max-w-4xl"><ServiceForm action={saveService} /></Panel>
    </div>
  );
}
