import type { Metadata } from "next";
import { HeartHandshake } from "lucide-react";
import { FilterBar, FilterSelect, ListProvider, ListSummary, Pagination, PendingRegion } from "@/components/data/list-controls";
import { ListingCard } from "@/components/shared/listing-card";
import { EmptyFrame, PageIntro } from "@/components/shared/page-intro";
import { EmptyState } from "@/components/ui/layout-bits";
import { AGE_GROUP_LABELS, PET_TYPES, SIZE_LABELS } from "@pawmap/shared/constants";
import { formatNumber } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import type { ListingCard as Listing } from "@pawmap/shared/types";
import { api, qs } from "@/services/api-client";

type Listings = { rows: Listing[]; total: number; provinces: { code: string; name: string }[] };

export const metadata: Metadata = {
  title: "Adopt a pet",
  description: "Dogs, cats and other animals ready for adoption from verified shelters in the Philippines.",
};

const opts = (map: Record<string, string>) => Object.entries(map).map(([value, label]) => ({ value, label }));

export default async function AdoptPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["newest", "fee"] as const, defaultSort: "newest", sizes: [24, 48] });
  const { rows, total, provinces } = await api<Listings>(`/api/adoption/listings${qs(sp)}`);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <PageIntro title="Adopt a pet" description="Animals from verified shelters and rescue groups. Applying is free; some shelters ask for a fee to cover medical care." />
      <ListProvider>
        <FilterBar search="Name or breed" filterKeys={["type", "province", "age", "size", "sex", "goodwith"]} more={["sex", "goodwith"]}>
          <FilterSelect name="type" label="Animal" options={opts(PET_TYPES)} />
          <FilterSelect name="province" label="Province" options={provinces.map((x) => ({ value: x.code, label: x.name }))} />
          <FilterSelect name="age" label="Age" options={opts(AGE_GROUP_LABELS)} />
          <FilterSelect name="size" label="Size" options={opts(SIZE_LABELS)} />
          <FilterSelect name="sex" label="Sex" options={opts({ male: "Male", female: "Female" })} />
          <FilterSelect name="goodwith" label="Good with" allLabel="Any" options={[{ value: "kids", label: "Good with children" }, { value: "dogs", label: "Good with dogs" }, { value: "cats", label: "Good with cats" }]} />
        </FilterBar>
        <ListSummary sort={[{ value: "fee", label: "Lowest fee first" }]} defaultSort="Newest first">
          <b>{formatNumber(total)}</b> {total === 1 ? "animal" : "animals"}
        </ListSummary>
        <PendingRegion>
          {rows.length === 0 ? (
            <EmptyFrame>
              <EmptyState icon={<HeartHandshake />} title="No animals to show yet" description="Shelters add new animals regularly. Try fewer filters, or check back soon." />
            </EmptyFrame>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
              {rows.map((l) => <ListingCard key={l.id} listing={l} heading="h2" />)}
            </div>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} pageSizes={[24, 48]} framed />
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
