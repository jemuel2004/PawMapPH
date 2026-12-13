import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { registerShelter } from "@/actions/shelter";
import { ShelterForm } from "@/components/forms/listing-forms";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";

export const metadata: Metadata = { title: "Register your shelter" };

export default async function ShelterSetup() {
  const user = await requireRole("shelter_manager");
  if (user.shelterId) redirect("/shelter");
  if (!can(user, "shelter.edit")) {
    return <PageHeader title="Your account has no shelter yet" description="Ask an AniMap administrator to link your account to your shelter. Its animals, listings and applications appear here after that." />;
  }
  return (
    <div className="mx-auto max-w-4xl animate-fade-in">
      <PageHeader
        title="Register your shelter"
        description="Tell us about your shelter or rescue group. An administrator checks every registration before it appears publicly, usually within two working days. You can add animals while you wait."
      />
      <Panel>
        <ShelterForm action={registerShelter} submitLabel="Register shelter" />
      </Panel>
    </div>
  );
}
