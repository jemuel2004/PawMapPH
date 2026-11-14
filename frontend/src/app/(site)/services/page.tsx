import type { Metadata } from "next";
import { Stethoscope } from "lucide-react";
import { FilterBar, FilterSelect, FilterTabs, ListProvider, Pagination, PendingRegion, SearchInput } from "@/components/data/list-controls";
import { EmptyFrame, PageIntro, PagerFrame } from "@/components/shared/page-intro";
import { EmptyState } from "@/components/ui/layout-bits";
import { ORG_TYPE_LABELS, SERVICE_TYPE_LABELS } from "@pawmap/shared/constants";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { LocatorResults, NearMeButton, type ResultRow } from "./locator-client";
import { api, qs } from "@/services/api-client";

type Locator = {
  tab: "" | "shelters" | "vets";
  results: ResultRow[];
  total: number;
  counts: { vets: number; shelters: number }[];
  provinces: { code: string; name: string }[];
};

export const metadata: Metadata = {
  title: "Find a vet or shelter",
  description: "Veterinary clinics, animal hospitals, shelters and rescue groups across the Philippines.",
};

export default async function ServicesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["name"] as const, defaultSort: "name", sizes: [20, 50] });
  const nearRaw = p.get("near")?.split(",").map(Number);
  const near = nearRaw && nearRaw.length === 2 && nearRaw.every(Number.isFinite) ? { lat: nearRaw[0], lng: nearRaw[1] } : null;
  const { tab, results, total, counts, provinces } = await api<Locator>(`/api/directory/locator${qs(sp)}`);
  const kindOptions = tab === "shelters" ? ORG_TYPE_LABELS : tab === "vets" ? SERVICE_TYPE_LABELS : { ...SERVICE_TYPE_LABELS, ...ORG_TYPE_LABELS };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <PageIntro title="Find a vet or shelter" description="Clinics, animal hospitals, shelters and rescue groups. Call ahead to confirm hours." />
      <ListProvider>
        <FilterTabs
          name="type"
          className="mb-4"
          options={[
            { value: "", label: "All", count: counts[0].vets + counts[0].shelters },
            { value: "vets", label: "Veterinary services", count: counts[0].vets },
            { value: "shelters", label: "Shelters and rescue groups", count: counts[0].shelters },
          ]}
        />
        <FilterBar filterKeys={["q", "kind", "province", "verified", "open24"]}>
          <SearchInput placeholder="Search by name or city" />
          <NearMeButton />
          <FilterSelect name="province" label="Province" options={provinces.map((x) => ({ value: x.code, label: x.name }))} />
          <FilterSelect name="kind" label="Type" options={Object.entries(kindOptions).map(([value, label]) => ({ value, label }))} />
          <FilterSelect name="verified" label="Listings" allLabel="All" options={[{ value: "1", label: "Verified only" }]} />
          {tab !== "shelters" && <FilterSelect name="open24" label="Hours" allLabel="Any" options={[{ value: "1", label: "Open 24 hours" }]} />}
        </FilterBar>
        <PendingRegion>
          <p className="mb-4 text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">{total.toLocaleString()}</span> {total === 1 ? "place" : "places"}{near ? ", nearest first" : ""}.
            {" "}Verified listings were confirmed by the PawMap team; the rest come from OpenStreetMap.
          </p>
          {results.length === 0 ? (
            <EmptyFrame>
              <EmptyState icon={<Stethoscope />} title="No places match" description="Try another province or remove a filter." />
            </EmptyFrame>
          ) : (
            <LocatorResults rows={results} />
          )}
          {total > p.size && (
            <PagerFrame>
              <Pagination page={p.page} pageSize={p.size} total={total} pageSizes={[20, 50]} />
            </PagerFrame>
          )}
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
