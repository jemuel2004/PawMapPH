import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Mail, Phone } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { AnimalStatusBadge, ApplicationStatusBadge } from "@/components/shared/status";
import { DescriptionList, PageHeader, Panel, TextLink } from "@/components/ui/layout-bits";
import { requireShelterManager } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { AGE_GROUP_LABELS, HOME_OWNERSHIP_LABELS, HOME_TYPE_LABELS, SHELTER_ANIMAL_TYPES } from "@pawmap/shared/constants";
import { formatDate, formatDateTime, formatRelative } from "@pawmap/shared/format";
import { labelOf, pluralize, telHref } from "@/utils";
import { ApplicationActions, InternalNotes } from "./application-controls";
import { api } from "@/services/api-client";

type ApplicationPage = {
  a: Application;
  history: { id: number; reference_code: string; status: string; animal: string; created_at: Date }[];
  others: { n: number }[];
};

export const metadata: Metadata = { title: "Adoption application" };

type Application = {
  id: number; reference_code: string; status: string; status_note: string | null; internal_notes: string | null;
  phone: string; address: string; city: string | null; home_type: string; home_ownership: string; has_yard: boolean;
  household_size: number; has_children: boolean; other_pets: string | null; pet_experience: string | null; hours_alone: number | null;
  reason: string; created_at: Date; decided_at: Date | null; reviewer: string | null;
  applicant_id: string; applicant: string; email: string; member_since: Date;
  animal_id: number; animal: string; animal_type: string; age_group: string; breed: string | null; animal_status: string; photo: string | null;
  listing_id: number; adoption_id: number | null;
};

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireShelterManager("shelter_applications.view");
  const canReview = can(user, "shelter_applications.approve");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { a, history, others } = await api<ApplicationPage>(`/api/shelter/applications/${id}`);

  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Applications", href: "/shelter/applications" }, { label: a.reference_code }]}
        title={`${a.applicant} for ${a.animal}`}
        meta={<ApplicationStatusBadge value={a.status} />}
      />

      {["submitted", "under_review", "interview", "approved"].includes(a.status) && (
        <div className="mb-6 rounded-xl border border-border bg-surface p-4 sm:p-5">
          <p className="text-sm text-muted-foreground">
            {a.status === "approved"
              ? `Approved. ${a.animal} is reserved for ${a.applicant.split(" ")[0]}. Complete the adoption when they take ${a.animal} home.`
              : `Submitted ${formatRelative(a.created_at)}.${others[0].n ? ` ${pluralize(others[0].n, "other open application")} for ${a.animal}.` : ""}`}
          </p>
          <ApplicationActions applicationId={a.id} status={a.status} applicant={a.applicant} animal={a.animal} canReview={canReview} canComplete={can(user, "shelter_adoptions.create")} />
        </div>
      )}
      {a.status === "completed" && a.adoption_id && (
        <div className="mb-6 rounded-lg border border-success/30 bg-success-soft px-4 py-3 text-sm text-success-foreground">
          {a.animal} was adopted by {a.applicant}. {can(user, "shelter_adoptions.view") && <Link href={`/shelter/adoptions/${a.adoption_id}`} className="font-medium underline">View adoption and follow-ups</Link>}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Panel title="Why they want to adopt">
            <p className="whitespace-pre-line text-sm">{a.reason}</p>
            {a.pet_experience && (
              <>
                <h3 className="mt-4 text-sm font-semibold">Experience with pets</h3>
                <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{a.pet_experience}</p>
              </>
            )}
          </Panel>
          <Panel title="Home and household">
            <DescriptionList
              columns={3}
              items={[
                { label: "Home", value: `${labelOf(HOME_TYPE_LABELS, a.home_type)}, ${labelOf(HOME_OWNERSHIP_LABELS, a.home_ownership).toLowerCase()}` },
                { label: "Yard", value: a.has_yard ? "Yes" : "No" },
                { label: "Household", value: pluralize(a.household_size, "person", "people") },
                { label: "Children", value: a.has_children ? "Yes" : "No" },
                { label: "Hours alone a day", value: a.hours_alone ?? "Not stated" },
                { label: "Other pets", value: a.other_pets || "None" },
              ]}
            />
          </Panel>
          {a.status_note && (
            <Panel title="Last message to the applicant">
              <p className="whitespace-pre-line text-sm">{a.status_note}</p>
              {a.decided_at && <p className="mt-2 text-xs text-subtle-foreground">{a.reviewer ? `${a.reviewer}, ` : ""}{formatDateTime(a.decided_at)}</p>}
            </Panel>
          )}
          {(canReview || a.internal_notes) && (
            <Panel title="Team notes" description="Only your shelter team sees these.">
              {canReview ? <InternalNotes applicationId={a.id} notes={a.internal_notes} /> : <p className="whitespace-pre-line text-sm">{a.internal_notes}</p>}
            </Panel>
          )}
        </div>

        <div className="space-y-6">
          <Panel title="Applicant">
            <p className="font-medium">{a.applicant}</p>
            <p className="text-xs text-subtle-foreground">PawMap member since {formatDate(a.member_since)}</p>
            <div className="mt-3 space-y-1.5 text-sm">
              <a href={telHref(a.phone)} className="flex items-center gap-2 text-primary hover:underline"><Phone className="size-4" aria-hidden /> {a.phone}</a>
              <a href={`mailto:${a.email}`} className="flex items-center gap-2 text-primary hover:underline"><Mail className="size-4" aria-hidden /> {a.email}</a>
              <p className="pt-1 text-muted-foreground">{a.address}{a.city ? `, ${a.city}` : ""}</p>
            </div>
            {history.length > 0 && (
              <div className="mt-4 border-t border-border pt-3">
                <p className="text-xs font-medium text-muted-foreground">Earlier applications to your shelter</p>
                <ul className="mt-1.5 space-y-1 text-sm">
                  {history.map((h) => (
                    <li key={h.id} className="flex items-center justify-between gap-2">
                      <Link href={`/shelter/applications/${h.id}`} className="hover:underline">{h.animal}</Link>
                      <ApplicationStatusBadge value={h.status} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>
          <Panel title="Animal">
            <div className="flex items-center gap-3">
              <AnimalPhoto photoId={a.photo} type={a.animal_type} alt={a.animal} className="size-14 rounded-md" sizes="sm" />
              <div>
                <p className="font-medium"><TextLink href={can(user, "shelter_animals.view") && `/shelter/animals/${a.animal_id}`} className="text-foreground">{a.animal}</TextLink></p>
                <p className="text-xs text-muted-foreground">{labelOf(SHELTER_ANIMAL_TYPES, a.animal_type)}{a.breed ? `, ${a.breed}` : ""} · {labelOf(AGE_GROUP_LABELS, a.age_group)}</p>
              </div>
            </div>
            <div className="mt-3"><AnimalStatusBadge value={a.animal_status} /></div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
