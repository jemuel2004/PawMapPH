import type { Metadata } from "next";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { requireShelterManager } from "@/services/auth";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { AnimalForm } from "../animal-form";

export const metadata: Metadata = { title: "Record an intake" };

export default async function NewIntake({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireShelterManager("shelter_animals.create");
  const rescue = getParam(await searchParams, "rescue");
  return (
    <div className="mx-auto max-w-4xl animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Animals", href: "/shelter/animals" }, { label: "New intake" }]}
        title="Record an intake"
        description="Add the animal now and fill in more as you learn it. Only the name, animal and intake are needed."
      />
      <Panel>
        <AnimalForm rescueRef={rescue && /^RR-\d{2}-\d{5}$/i.test(rescue) ? rescue.toUpperCase() : undefined} />
      </Panel>
    </div>
  );
}
