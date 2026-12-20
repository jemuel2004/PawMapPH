import type { Metadata } from "next";
import Link from "next/link";
import { PawPrint } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { FilterBar, FilterSelect, ListProvider, ListSummary, Pagination, PendingRegion } from "@/components/data/list-controls";
import { IucnBadge } from "@/components/shared/status";
import { photoCard } from "@/components/shared/listing-card";
import { EmptyFrame, PageIntro } from "@/components/shared/page-intro";
import { EmptyState } from "@/components/ui/layout-bits";
import { IUCN_LABELS } from "@pawmap/shared/constants";
import { formatNumber } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { api, qs } from "@/services/api-client";

type Directory = {
  rows: { id: number; slug: string; scientific_name: string; common_name: string | null; rank: string; iucn_status: string | null; observation_count: number; image_url: string | null; category: string | null }[];
  total: number;
  categories: { id: number; name: string }[];
};

export const metadata: Metadata = {
  title: "Animal directory",
  description: "Species recorded in the Philippines, with conservation status, habitat and where they have been seen.",
};

export default async function AnimalsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["records", "name", "threat"] as const, defaultSort: "records", sizes: [24, 48, 96] });
  const { rows, total, categories } = await api<Directory>(`/api/species/directory${qs(sp)}`);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <PageIntro title="Animal directory" description="Species recorded in the Philippines, with their conservation status and where they have been seen." />
      <ListProvider>
        <FilterBar search="Any animal name" filterKeys={["category", "iucn", "scope"]}>
          <FilterSelect name="category" label="Category" options={categories.map((c) => ({ value: String(c.id), label: c.name }))} />
          <FilterSelect
            name="iucn"
            label="Status"
            allLabel="Any"
            options={[{ value: "threatened", label: "Threatened (CR, EN, VU)" }, ...(["CR", "EN", "VU", "NT", "LC", "DD"] as const).map((k) => ({ value: k, label: IUCN_LABELS[k] }))]}
          />
          <FilterSelect name="scope" label="Show" allLabel="Species only" options={[{ value: "all", label: "Species and higher groups" }]} className="sm:w-56" />
        </FilterBar>
        <ListSummary sort={[{ value: "threat", label: "Most threatened first" }, { value: "name", label: "By name" }]} defaultSort="Most recorded first">
          <b>{formatNumber(total)}</b> {total === 1 ? "result" : "results"}
        </ListSummary>
        <PendingRegion>
          {rows.length === 0 ? (
            <EmptyFrame>
              <EmptyState icon={<PawPrint />} title="No animals found" description="Check the spelling or try the scientific name." />
            </EmptyFrame>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
              {rows.map((s) => {
                const name = s.common_name ?? s.scientific_name;
                return (
                  <li key={s.id}>
                    <Link href={`/animals/${s.slug}`} className={photoCard}>
                      <AnimalPhoto src={s.image_url} alt={name} className="aspect-[4/3] w-full" />
                      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
                        <h2 className="line-clamp-2 text-balance text-base font-semibold leading-snug">{name}</h2>
                        <p className="mt-0.5 truncate text-sm italic text-muted-foreground">
                          {s.rank !== "SPECIES" && s.rank !== "SUBSPECIES" ? <span className="not-italic">{s.rank.charAt(0) + s.rank.slice(1).toLowerCase()} </span> : null}
                          {s.scientific_name}
                        </p>
                        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-3">
                          {s.iucn_status ? <IucnBadge value={s.iucn_status} short /> : <span className="text-xs text-subtle-foreground">{s.category}</span>}
                          <span className="tabular text-xs text-muted-foreground">{formatNumber(s.observation_count)} records</span>
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} pageSizes={[24, 48, 96]} framed />
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
