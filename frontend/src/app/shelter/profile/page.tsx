import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { updateShelterProfile } from "@/actions/shelter";
import { ShelterForm, type ShelterFormValues } from "@/components/forms/listing-forms";
import { VerificationNotice } from "@/components/shelter/verification-notice";
import { ShelterDetails } from "@/components/shared/listing-details";
import { VerificationBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { requireShelterManager } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { api } from "@/services/api-client";
import { type ManagedShelter } from "@pawmap/shared/types";

type ProfilePage = {
  shelter: ManagedShelter;
  values: ShelterFormValues;
  managers: { id: string; full_name: string; email: string }[];
};

export const metadata: Metadata = { title: "Shelter profile" };

export default async function ShelterProfile() {
  const user = await requireShelterManager();
  const { shelter, values, managers } = await api<ProfilePage>("/api/shelter/profile");
  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Shelter profile"
        description="This is what the public, rescuers and adopters see in the directory."
        meta={<VerificationBadge value={shelter.verification_status} />}
        actions={shelter.verification_status === "verified" && (
          <Link href={`/services/shelters/${shelter.slug}`} target="_blank" className={buttonClass("secondary", "md")}><ExternalLink /> View public page</Link>
        )}
      />
      <VerificationNotice shelter={shelter} />
      <div className="grid gap-6 xl:grid-cols-[1fr_18rem]">
        <Panel className="self-start">{can(user, "shelter.edit") ? <ShelterForm values={values} action={updateShelterProfile} submitLabel="Save profile" /> : <ShelterDetails v={values} />}</Panel>
        <Panel title="Team" className="h-fit">
          <ul className="space-y-2 text-sm">
            {managers.map((m) => (
              <li key={m.id}>
                <p className="font-medium">{m.full_name}{m.id === user.id && <span className="font-normal text-muted-foreground"> (you)</span>}</p>
                <p className="text-xs text-muted-foreground">{m.email}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-subtle-foreground">To add a team member, ask an AniMap administrator to link their account to your shelter.</p>
        </Panel>
      </div>
    </div>
  );
}
