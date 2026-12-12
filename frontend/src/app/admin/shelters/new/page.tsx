import type { Metadata } from "next";
import { saveShelter } from "@/actions/directory";
import { ShelterForm } from "@/components/forms/listing-forms";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";

export const metadata: Metadata = { title: "Register shelter" };

export default async function NewShelterPage() {
  const user = await requirePermission("shelters.create");
  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Shelters", href: "/admin/shelters" }, { label: "Register" }]}
        title="Register a shelter"
        description={`${can(user, "shelters.approve") ? "The shelter is verified right away." : "The shelter waits for someone to verify it."} A manager's account can be linked afterwards.`}
      />
      <Panel className="max-w-4xl"><ShelterForm action={saveShelter} submitLabel="Register shelter" /></Panel>
    </div>
  );
}
