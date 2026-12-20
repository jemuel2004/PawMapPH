import type { Metadata } from "next";
import Link from "next/link";
import { MapPinned, Plus, ShieldAlert } from "lucide-react";
import { setRecordVerification } from "@/actions/records";
import { BulkBar, BulkSelectAll, RowCheckbox } from "@/components/data/bulk";
import { ExportMenu } from "@/components/data/export-menu";
import { FilterBar, FilterSelect, ListProvider, Pagination, PendingRegion, SortHeader } from "@/components/data/list-controls";
import { RecordVerificationBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { RECORD_VERIFICATION_LABELS } from "@pawmap/shared/constants";
import { formatDate } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { api } from "@/services/api-client";

type RecordList = {
  rows: { id: string; scientific_name: string; common_name: string | null; category: string | null; observed_on: string | null; place: string | null; source: string; verification_status: string; is_sensitive: boolean; basis_of_record: string | null }[];
  total: number;
  categories: { id: number; name: string }[];
  sources: { id: number; name: string }[];
  provinces: { code: string; name: string }[];
};

export const metadata: Metadata = { title: "Animal records" };

export default async function AdminRecords({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("records.view");
  const canVerify = can(user, "records.approve");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["id", "observed", "name"] as const, defaultSort: "id", sizes: [50, 100, 200] });
  const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  const { rows, total, categories, sources, provinces } = await api<RecordList>(`/api/admin/records?${qs}`);
  const years = Array.from({ length: 30 }, (_, i) => String(new Date().getFullYear() - i));

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Animal records"
        description="Georeferenced observations and specimens. Search, filter, verify and correct records."
        actions={
          <>
            {can(user, "records.export") && <ExportMenu dataset="observations" filters={Object.fromEntries(qs)} />}
            <Link href="/admin/map" className={buttonClass("secondary", "md")}><MapPinned /> Map</Link>
            {can(user, "records.create") && <Link href="/admin/records/new" className={buttonClass("primary", "md")}><Plus /> Add record</Link>}
          </>
        }
      />
      <ListProvider>
        <FilterBar search="Species, place or ID" filterKeys={["category", "verification", "source", "province", "from", "to", "iucn", "sensitive"]} more={["iucn", "from", "to", "sensitive"]}>
          <FilterSelect name="category" label="Category" options={categories.map((c) => ({ value: String(c.id), label: c.name }))} />
          <FilterSelect name="verification" label="Verification" allLabel="Any (not rejected)" options={Object.entries(RECORD_VERIFICATION_LABELS).map(([value, label]) => ({ value, label }))} className="sm:w-68" />
          <FilterSelect name="source" label="Source" options={sources.map((s) => ({ value: String(s.id), label: s.name }))} />
          <FilterSelect name="province" label="Province" options={provinces.map((x) => ({ value: x.code, label: x.name }))} />
          <FilterSelect name="iucn" label="Conservation" allLabel="Any" options={[{ value: "threatened", label: "Threatened (CR, EN, VU)" }, { value: "CR", label: "Critically endangered" }, { value: "EN", label: "Endangered" }]} />
          <FilterSelect name="from" label="From" allLabel="any year" options={years.map((y) => ({ value: y, label: y }))} />
          <FilterSelect name="to" label="To" allLabel="now" options={years.map((y) => ({ value: y, label: y }))} />
          <FilterSelect name="sensitive" label="Sensitive" allLabel="All" options={[{ value: "1", label: "Sensitive only" }]} />
        </FilterBar>
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {rows.length === 0 ? (
            <EmptyState title="No records match" description="Clear a filter or search by a different name." />
          ) : (
            <Table fits="xl">
              <THead>
                <tr>
                  {canVerify && <TH className="w-10"><BulkSelectAll formId="bulk-records" /></TH>}
                  <SortHeader field="id">ID</SortHeader>
                  <SortHeader field="name">Species</SortHeader>
                  <TH>Category</TH>
                  <SortHeader field="observed">Observed</SortHeader>
                  <TH>Location</TH>
                  <TH>Source</TH>
                  <TH>Verification</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((r) => (
                  <TR key={r.id}>
                    {canVerify && <TD><RowCheckbox formId="bulk-records" value={r.id} label={`Select record ${r.id}`} /></TD>}
                    <TD label="ID" className="tabular text-muted-foreground"><Link href={`/admin/records/${r.id}`} className="hover:underline">{r.id}</Link></TD>
                    <TD className="max-w-64" data-names-row>
                      <Link href={`/admin/records/${r.id}`} className="block truncate font-medium hover:underline">{r.common_name ?? <i>{r.scientific_name}</i>}</Link>
                      {r.common_name && <span className="block truncate text-xs italic text-muted-foreground">{r.scientific_name}</span>}
                    </TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{r.category}</TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{r.observed_on ? formatDate(r.observed_on) : "—"}</TD>
                    <TD className="max-w-56 truncate text-muted-foreground">
                      {r.is_sensitive && <ShieldAlert className="mr-1 inline size-3.5 text-warning" aria-label="Sensitive species" />}
                      {r.place || "Offshore or unplaced"}
                    </TD>
                    <TD className="max-w-44 truncate text-muted-foreground" data-empty>{r.source}</TD>
                    <TD><RecordVerificationBadge value={r.verification_status} /></TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} pageSizes={[50, 100, 200]} />
        </PendingRegion>
        {canVerify && (
          <BulkBar
            formId="bulk-records"
            noun="record"
            action={setRecordVerification}
            options={[
              { value: "verified", label: "Mark verified" },
              { value: "flagged", label: "Flag for review" },
              { value: "unverified", label: "Mark unverified" },
              { value: "rejected", label: "Reject (hide)" },
            ]}
          />
        )}
      </ListProvider>
    </div>
  );
}
