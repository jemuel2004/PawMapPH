import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Heart } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { AnimalStatusBadge, ApplicationStatusBadge, ConditionBadge, ListingStatusBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { DescriptionList, PageHeader, Panel } from "@/components/ui/layout-bits";
import { requireShelterManager } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { INTAKE_TYPE_LABELS, SHELTER_ANIMAL_TYPES } from "@pawmap/shared/constants";
import { formatDate, formatRelative } from "@pawmap/shared/format";
import { labelOf, pluralize } from "@/utils";
import { AnimalDetails } from "../animal-details";
import { AnimalForm, type AnimalValues } from "../animal-form";
import { StatusDialog, WalkInAdoption } from "./animal-controls";
import { api } from "@/services/api-client";

type AnimalPage = {
  a: (AnimalValues & { status: string; days: number; outcome_date: string | null; created_by_name: string | null });
  photos: { id: string; file_name: string | null; width: number | null; height: number | null; created_at: Date }[];
  listings: { id: number; status: string; headline: string; published_at: Date | null; closed_at: Date | null }[];
  applications: { id: number; reference_code: string; status: string; applicant: string; created_at: Date }[];
  adoption: { id: number; adopter_name: string; adopted_on: Date };
};

export const metadata: Metadata = { title: "Animal record" };

export default async function AnimalPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireShelterManager("shelter_animals.view");
  const seesListings = can(user, "shelter_listings.view");
  const canEdit = can(user, "shelter_animals.edit");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { a, photos, listings, applications, adoption } = await api<AnimalPage>(`/api/shelter/animals/${id}`);
  const inCare = ["in_care", "available", "reserved"].includes(a.status);
  const openListing = listings.find((l) => ["draft", "published", "paused"].includes(l.status));
  const openApps = applications.filter((x) => ["submitted", "under_review", "interview", "approved"].includes(x.status)).length;

  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Animals", href: "/shelter/animals" }, { label: a.name }]}
        title={
          <span className="flex items-center gap-3">
            <AnimalPhoto photoId={photos[0]?.id} type={a.animal_type} alt={a.name} className="size-12 rounded-lg" sizes="sm" />
            {a.name}
          </span>
        }
        meta={<><AnimalStatusBadge value={a.status} /><ConditionBadge value={a.condition} /></>}
        actions={
          inCare && (
            <>
              {openListing
                ? seesListings && <Link href={`/shelter/listings/${openListing.id}`} className={buttonClass("secondary", "md")}><Heart /> {can(user, "shelter_listings.edit") ? "Edit listing" : "View listing"}</Link>
                : can(user, "shelter_listings.create") && <Link href={`/shelter/listings/new?animal=${a.id}`} className={buttonClass("primary", "md")}><Heart /> List for adoption</Link>}
              {can(user, "shelter_adoptions.create") && <WalkInAdoption animalId={a.id} name={a.name} applicationsOpen={openApps} />}
              {canEdit && <StatusDialog animalId={a.id} name={a.name} current={a.status} />}
            </>
          )
        }
      />

      <div className="space-y-6">
        <div className="grid items-start gap-6 lg:grid-flow-col lg:auto-cols-fr">
          <Panel title="Summary">
            <DescriptionList
              columns={2}
              items={[
                { label: "Animal", value: labelOf(SHELTER_ANIMAL_TYPES, a.animal_type) },
                { label: inCare ? "In care for" : "Was in care", value: pluralize(a.days, "day") },
                { label: "Intake", value: `${formatDate(a.intake_date)} · ${labelOf(INTAKE_TYPE_LABELS, a.intake_type)}` },
                { label: "Rescue report", value: a.rescue_ref },
                { label: "Left care", value: a.outcome_date ? formatDate(a.outcome_date) : null },
                { label: "Recorded by", value: a.created_by_name },
              ]}
            />
            {adoption && (
              <Link href={`/shelter/adoptions/${adoption.id}`} className="mt-4 flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm hover:bg-surface-muted">
                <span>Adopted by <span className="font-medium">{adoption.adopter_name}</span> on {formatDate(adoption.adopted_on)}</span>
                <ExternalLink className="size-4 text-subtle-foreground" aria-hidden />
              </Link>
            )}
          </Panel>
          {seesListings && (
            <Panel title="Adoption listings" bodyClassName="p-0">
              {listings.length === 0 ? (
                <p className="px-5 py-4 text-sm text-muted-foreground">{inCare ? "Not listed yet. Listing an animal lets families apply online." : "This animal was never listed."}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {listings.map((l) => (
                    <li key={l.id}>
                      <Link href={`/shelter/listings/${l.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-surface-muted">
                        <span className="min-w-0 truncate">{l.headline}</span>
                        <ListingStatusBadge value={l.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          {can(user, "shelter_applications.view") && (
            <Panel title="Applications" bodyClassName="p-0">
              {applications.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">No applications yet.</p> : (
                <ul className="divide-y divide-border">
                  {applications.map((ap) => (
                    <li key={ap.id}>
                      <Link href={`/shelter/applications/${ap.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-surface-muted">
                        <span><span className="font-medium">{ap.applicant}</span> <span className="text-xs text-subtle-foreground">· {formatRelative(ap.created_at)}</span></span>
                        <ApplicationStatusBadge value={ap.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
        <Panel title="Record">
          {canEdit
            ? <AnimalForm animal={a} photos={photos.map((p) => ({ id: p.id, url: `/api/files/${p.id}` }))} />
            : <AnimalDetails animal={a} photos={photos.map((p) => p.id)} />}
        </Panel>
      </div>
    </div>
  );
}
