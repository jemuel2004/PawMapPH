import type { Metadata } from "next";
import Link from "next/link";
import { Map, Plus, Search } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { FilterBar, FilterSelect, FilterTabs, ListProvider, Pagination, PendingRegion, SearchInput } from "@/components/data/list-controls";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { photoCard } from "@/components/shared/listing-card";
import { EmptyFrame, PageIntro, PagerFrame } from "@/components/shared/page-intro";
import { EmptyState } from "@/components/ui/layout-bits";
import { LF_KIND_LABELS, PET_TYPES } from "@pawmap/shared/constants";
import { formatDate } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { labelOf } from "@/utils";
import { api, qs } from "@/services/api-client";
import { Reveal } from "@/components/shared/reveal";

type LostFoundList = {
  rows: { id: number; kind: string; pet_name: string | null; animal_type: string; breed: string | null; color: string; event_date: string; place: string | null; photo: string | null }[];
  total: number;
  lost: number;
  found: number;
  provinces: { code: string; name: string }[];
  filtered: number;
};

export const metadata: Metadata = {
  title: "Lost and found pets",
  description: "Missing and found pets reported across the Philippines.",
};

export default async function LostFoundPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["recent"] as const, defaultSort: "recent", sizes: [24, 48] });
  const { rows, total, lost, found, provinces, filtered } = await api<LostFoundList>(`/api/lost-found${qs(sp)}`);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <PageIntro
        title="Lost and found pets"
        description="Help reunite pets with their families. Locations shown are approximate."
        actions={
          <>
            <Link href="/map?layer=lostfound" className={buttonClass("secondary", "md")}><Map /> View on map</Link>
            <Link href="/lost-found/new" className={buttonClass("primary", "md")}><Plus /> Post a pet</Link>
          </>
        }
      />

      <ListProvider>
        <FilterTabs
          name="kind"
          className="mb-4"
          options={[
            { value: "", label: "All", count: total },
            { value: "lost", label: "Lost", count: lost },
            { value: "found", label: "Found", count: found },
          ]}
        />
        <FilterBar filterKeys={["q", "type", "province"]}>
          <SearchInput placeholder="Search name, breed, color or code" />
          <FilterSelect name="type" label="Animal" options={Object.entries(PET_TYPES).map(([value, label]) => ({ value, label }))} />
          <FilterSelect name="province" label="Province" options={provinces.map((pr) => ({ value: pr.code, label: pr.name }))} />
        </FilterBar>
        <PendingRegion>
          {rows.length === 0 ? (
            <EmptyFrame>
              <EmptyState
                icon={<Search />}
                title="No posts to show"
                description="Lost or found a pet? Post it and it appears here once a moderator approves it."
                action={<Link href="/lost-found/new" className={buttonClass("primary", "md")}><Plus /> Post a pet</Link>}
              />
            </EmptyFrame>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
              {rows.map((r) => {
                const title = r.pet_name ?? `${labelOf(LF_KIND_LABELS, r.kind)} ${labelOf(PET_TYPES, r.animal_type).toLowerCase()}`;
                return (
                  <Reveal as="li" key={r.id}>
                    <Link href={`/lost-found/${r.id}`} className={photoCard}>
                      <div className="relative overflow-hidden">
                        <AnimalPhoto photoId={r.photo} type={r.animal_type} alt={title} className="card-media aspect-[4/3] w-full" />
                        <Badge tone={r.kind === "lost" ? "serious" : "info"} className="absolute left-2.5 top-2.5 shadow-sm">
                          {labelOf(LF_KIND_LABELS, r.kind)}
                        </Badge>
                      </div>
                      <div className="p-3.5 sm:p-4">
                        <h2 className="truncate text-base font-semibold">{title}</h2>
                        <p className="mt-0.5 truncate text-sm text-muted-foreground">{[r.breed, r.color].filter(Boolean).join(" · ")}</p>
                        <p className="mt-2.5 truncate text-xs text-subtle-foreground">{[r.place, formatDate(r.event_date)].filter(Boolean).join(" · ")}</p>
                      </div>
                    </Link>
                  </Reveal>
                );
              })}
            </ul>
          )}
          {filtered > p.size && (
            <PagerFrame>
              <Pagination page={p.page} pageSize={p.size} total={filtered} pageSizes={[24, 48]} />
            </PagerFrame>
          )}
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
