import type { Metadata } from "next";
import { saveShelter } from "@/actions/directory";
import { ShelterForm } from "@/components/forms/listing-forms";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";

export const metadata: Metadata = { title: "Register shelter" };

export default async function NewShelterPage() {
  await requireRole("admin");
  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Shelters", href: "/admin/shelters" }, { label: "Register" }]}
        title="Register a shelter"
        description="Shelters registered by an administrator are verified immediately. Link a manager account afterwards."
      />
      <Panel className="max-w-4xl"><ShelterForm action={saveShelter} submitLabel="Register shelter" /></Panel>
    </div>
  );
}
