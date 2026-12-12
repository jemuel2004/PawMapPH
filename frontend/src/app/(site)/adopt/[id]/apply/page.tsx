import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { FormCard } from "@/components/shared/page-intro";
import { requireUser } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { ApplicationForm } from "./form";
import { api } from "@/services/api-client";
import { type ListingDetail } from "@pawmap/shared/types";
import { DetailTop } from "@/components/shared/share-button";

type ListingPageData = { listing: ListingDetail; existing: { id: number; status: string; reference_code: string } | null };

export const metadata: Metadata = { title: "Adoption application" };

export default async function ApplyPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { listing: l, existing } = await api<ListingPageData>(`/api/adoption/listings/${id}`);
  if (l.status !== "published") notFound();
  if (!can(user, "adopting.create")) redirect(`/adopt/${l.id}`);
  if (existing && !["withdrawn", "rejected"].includes(existing.status)) redirect("/account/applications");

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <DetailTop href={`/adopt/${l.id}`} label={`Back to ${l.name}`} />
      <div className="mb-6 mt-3 flex items-center gap-4">
        <AnimalPhoto photoId={l.photos[0]} type={l.animal_type} alt={l.name} sizes="sm" className="size-16 shrink-0 rounded-lg" />
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">Apply to adopt {l.name}</h1>
          <p className="text-sm text-muted-foreground">{l.shelter_name} reviews every application personally.</p>
        </div>
      </div>
      <FormCard>
        <ApplicationForm listingId={l.id} animalName={l.name} defaultPhone={user.phone ?? ""} />
      </FormCard>
    </div>
  );
}
