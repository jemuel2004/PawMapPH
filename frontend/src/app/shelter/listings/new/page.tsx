import type { Metadata } from "next";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { requireShelterManager } from "@/services/auth";
import { AGE_GROUP_LABELS, SHELTER_ANIMAL_TYPES } from "@pawmap/shared/constants";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { labelOf } from "@/utils";
import { ListingForm } from "../listing-form";
import { api } from "@/services/api-client";

type Listable = {
  animals: { id: number; name: string; animal_type: string; age_group: string; breed: string | null }[];
};

export const metadata: Metadata = { title: "New adoption listing" };

export default async function NewListing({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireShelterManager("shelter_listings.create");
  const animal = Number(getParam(await searchParams, "animal")) || undefined;
  const { animals } = await api<Listable>("/api/shelter/listable-animals");
  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Adoption listings", href: "/shelter/listings" }, { label: "New listing" }]}
        title="New adoption listing"
        description="Photos, health and behavior come from the animal's record, so keep it up to date."
      />
      <Panel>
        <ListingForm
          animals={animals.map((a) => ({ id: a.id, name: a.name, label: [labelOf(SHELTER_ANIMAL_TYPES, a.animal_type), a.breed, labelOf(AGE_GROUP_LABELS, a.age_group).toLowerCase()].filter(Boolean).join(", ") }))}
          animalId={animals.some((a) => a.id === animal) ? animal : undefined}
        />
      </Panel>
    </div>
  );
}
