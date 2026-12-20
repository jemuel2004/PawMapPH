import type { Metadata } from "next";
import Link from "next/link";
import { PawPrint, Plus } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { FilterBar, FilterSelect, FilterTabs, ListProvider, Pagination, PendingRegion, SortHeader } from "@/components/data/list-controls";
import { ExportMenu } from "@/components/data/export-menu";
import { AnimalStatusBadge, ConditionBadge, ListingStatusBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requireShelterManager } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { AGE_GROUP_LABELS, CONDITION_LABELS, IN_CARE_STATUSES, SEX_LABELS, SHELTER_ANIMAL_TYPES } from "@pawmap/shared/constants";
import { formatDate } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { labelOf } from "@/utils";
import { api, qs } from "@/services/api-client";
import { type AnimalRow } from "@pawmap/shared/types";

type Animals = {
  rows: AnimalRow[];
  total: number;
  counts: { status: string; n: number }[];
};

export const metadata: Metadata = { title: "Animals" };

const GROUPS: Record<string, string[]> = {
  care: [...IN_CARE_STATUSES],
  in_care: ["in_care"],
  available: ["available", "reserved"],
  left: ["adopted", "transferred", "returned_to_owner", "deceased"],
};

export default async function ShelterAnimals({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireShelterManager("shelter_animals.view");
  const canCreate = can(user, "shelter_animals.create");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["intake", "name"] as const, defaultSort: "intake" });
  const type = p.get("type");
  const condition = p.get("condition");
  const { rows, total, counts } = await api<Animals>(`/api/shelter/animals${qs(sp)}`);
  const count = (keys: string[]) => counts.filter((c) => keys.includes(c.status)).reduce((s, c) => s + c.n, 0);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Animals"
        description="Every animal your shelter has taken in, with intake, health and outcome."
        actions={
          <>
            {can(user, "shelter_animals.export") && <ExportMenu dataset="shelter-animals" />}
            {canCreate && <Link href="/shelter/animals/new" className={buttonClass("primary", "md")}><Plus /> Record an intake</Link>}
          </>
        }
      />
      <ListProvider>
        <FilterTabs
          name="status"
          className="mb-3"
          options={[
            { value: "", label: "In our care", count: count(GROUPS.care) },
            { value: "in_care", label: "Not yet available", count: count(GROUPS.in_care) },
            { value: "available", label: "Up for adoption", count: count(GROUPS.available) },
            { value: "left", label: "Adopted or left", count: count(GROUPS.left) },
            { value: "all", label: "All", count: count(Object.values(GROUPS).flat().filter((v, i, arr) => arr.indexOf(v) === i)) },
          ]}
        />
        <FilterBar search="Name, tag, breed or microchip" filterKeys={["type", "condition"]}>
          <FilterSelect name="type" label="Animal" options={Object.entries(SHELTER_ANIMAL_TYPES).map(([value, label]) => ({ value, label }))} />
          <FilterSelect name="condition" label="Condition" options={Object.entries(CONDITION_LABELS).map(([value, label]) => ({ value, label }))} />
        </FilterBar>
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {rows.length === 0 ? (
            <EmptyState
              icon={<PawPrint />}
              title={total === 0 && !p.q && !type && !condition ? "No animals here yet" : "No animals match"}
              description={p.q || type || condition ? "Try clearing the filters." : "Record an intake when an animal arrives."}
              action={canCreate && <Link href="/shelter/animals/new" className={buttonClass("secondary", "sm")}><Plus /> Record an intake</Link>}
            />
          ) : (
            <Table fits="md">
              <THead>
                <tr>
                  <SortHeader field="name" defaultDir="asc">Animal</SortHeader>
                  <TH>Status</TH>
                  <TH>Condition</TH>
                  <TH>Adoption</TH>
                  <SortHeader field="intake">Intake</SortHeader>
                </tr>
              </THead>
              <tbody>
                {rows.map((a) => (
                  <TR key={a.id}>
                    <TD>
                      <Link href={`/shelter/animals/${a.id}`} className="group flex items-center gap-3">
                        <AnimalPhoto photoId={a.photo} type={a.animal_type} alt={a.name} className="size-10 shrink-0 rounded-md" sizes="sm" />
                        <span className="min-w-0">
                          <span className="block font-medium group-hover:underline">{a.name}{a.code && <span className="ml-1.5 whitespace-nowrap font-mono text-xs font-normal text-subtle-foreground">{a.code}</span>}</span>
                          <span className="block text-xs text-muted-foreground">
                            {labelOf(SHELTER_ANIMAL_TYPES, a.animal_type)}{a.breed ? `, ${a.breed}` : ""} · {labelOf(SEX_LABELS, a.sex)} · {labelOf(AGE_GROUP_LABELS, a.age_group)}
                          </span>
                        </span>
                      </Link>
                    </TD>
                    <TD><AnimalStatusBadge value={a.status} /></TD>
                    <TD><ConditionBadge value={a.condition} /></TD>
                    <TD>
                      {a.listing_status ? (
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <ListingStatusBadge value={a.listing_status} />
                          {a.applications > 0 && can(user, "shelter_applications.view") && <Link href={`/shelter/applications?animal=${a.id}`} className="whitespace-nowrap text-xs text-primary hover:underline">{a.applications} open</Link>}
                        </span>
                      ) : a.status === "in_care" && can(user, "shelter_listings.create") ? (
                        <Link href={`/shelter/listings/new?animal=${a.id}`} className="text-sm text-primary hover:underline">Create listing</Link>
                      ) : <span className="text-subtle-foreground">—</span>}
                    </TD>
                    <TD label="Intake" className="whitespace-nowrap text-muted-foreground">{formatDate(a.intake_date)}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} />
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
