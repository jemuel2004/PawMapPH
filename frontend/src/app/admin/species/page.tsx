import type { Metadata } from "next";
import Link from "next/link";
import { Download, ShieldAlert } from "lucide-react";
import { FilterBar, FilterSelect, ListProvider, Pagination, PendingRegion, SearchInput, SortHeader } from "@/components/data/list-controls";
import { IucnBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requireRole } from "@/services/auth";
import { IUCN_LABELS } from "@pawmap/shared/constants";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { api, qs } from "@/services/api-client";

type SpeciesList = {
  rows: { id: number; scientific_name: string; common_name: string | null; rank: string; category: string | null; iucn_status: string | null; is_sensitive: boolean; observation_count: number; has_description: boolean }[];
  total: number;
  categories: { id: number; name: string }[];
};

export const metadata: Metadata = { title: "Species" };

export default async function AdminSpecies({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireRole("admin");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["records", "name"] as const, defaultSort: "records", sizes: [50, 100] });
  const { rows, total, categories } = await api<SpeciesList>(`/api/admin/species${qs(sp)}`);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Species"
        description="Names, categories and conservation information shown in the animal directory."
        actions={
          <>
            <a href="/api/export/species" className={buttonClass("secondary", "md")}><Download /> CSV</a>
            <Link href="/admin/settings?tab=categories" className={buttonClass("secondary", "md")}>Manage categories</Link>
          </>
        }
      />
      <ListProvider>
        <FilterBar filterKeys={["q", "category", "iucn", "missing", "sensitive"]}>
          <SearchInput placeholder="Scientific, common or family name" />
          <FilterSelect name="category" label="Category" options={[{ value: "none", label: "Uncategorized" }, ...categories.map((c) => ({ value: String(c.id), label: c.name }))]} />
          <FilterSelect name="iucn" label="IUCN" options={[{ value: "none", label: "Not set" }, ...Object.entries(IUCN_LABELS).map(([value, label]) => ({ value, label }))]} />
          <FilterSelect name="missing" label="Missing" allLabel="Anything" options={[{ value: "common", label: "Common name" }, { value: "description", label: "Description" }, { value: "photo", label: "Photo" }]} />
          <FilterSelect name="sensitive" label="Sensitive" allLabel="All" options={[{ value: "1", label: "Sensitive only" }]} />
        </FilterBar>
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {rows.length === 0 ? (
            <EmptyState title="No species match" />
          ) : (
            <Table>
              <THead>
                <tr>
                  <SortHeader field="name">Species</SortHeader>
                  <TH>Rank</TH>
                  <TH>Category</TH>
                  <TH>IUCN</TH>
                  <TH>Description</TH>
                  <SortHeader field="records" className="text-right">Records</SortHeader>
                </tr>
              </THead>
              <tbody>
                {rows.map((s) => (
                  <TR key={s.id}>
                    <TD className="max-w-80">
                      <Link href={`/admin/species/${s.id}`} className="block truncate font-medium hover:underline">
                        {s.is_sensitive && <ShieldAlert className="mr-1 inline size-3.5 text-warning" aria-label="Sensitive" />}
                        {s.common_name ?? <i>{s.scientific_name}</i>}
                      </Link>
                      {s.common_name && <span className="block truncate text-xs italic text-muted-foreground">{s.scientific_name}</span>}
                    </TD>
                    <TD className="text-xs text-muted-foreground">{s.rank.toLowerCase()}</TD>
                    <TD className="text-muted-foreground">{s.category ?? "—"}</TD>
                    <TD><IucnBadge value={s.iucn_status} short /></TD>
                    <TD className="text-muted-foreground">{s.has_description ? "Yes" : "—"}</TD>
                    <TD className="tabular text-right">{s.observation_count.toLocaleString()}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} pageSizes={[50, 100]} />
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
