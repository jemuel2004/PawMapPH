import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ExportMenu } from "@/components/data/export-menu";
import { FilterBar, FilterSelect, FilterTabs, ListProvider, Pagination, PendingRegion } from "@/components/data/list-controls";
import { VerificationBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader, ProgressBar } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { ORG_TYPE_LABELS } from "@pawmap/shared/constants";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { labelOf } from "@/utils";
import { api, qs } from "@/services/api-client";

type ShelterList = {
  rows: { id: string; name: string; org_type: string; verification_status: string; place: string | null; capacity_total: number | null; capacity_available: number | null; in_care: number; managers: number; source: string | null }[];
  total: number;
  counts: { verification_status: string; n: number }[];
  provinces: { code: string; name: string }[];
};

export const metadata: Metadata = { title: "Shelters" };

export default async function AdminShelters({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("shelters.view");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["name"] as const, defaultSort: "name", defaultDir: "asc" });
  const { rows, total, counts, provinces } = await api<ShelterList>(`/api/admin/shelters${qs(sp)}`);
  const count = (s: string) => counts.find((c) => c.verification_status === s)?.n ?? 0;

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Shelters and rescue groups"
        description="Verified shelters appear on the map and can publish adoption listings."
        actions={
          <>
            {can(user, "shelters.export") && <ExportMenu dataset="shelters" />}
            {can(user, "shelters.create") && <Link href="/admin/shelters/new" className={buttonClass("primary", "md")}><Plus /> Register shelter</Link>}
          </>
        }
      />
      <ListProvider>
        <FilterTabs
          name="status"
          className="mb-3"
          options={[
            { value: "", label: "All", count: counts.reduce((s, c) => s + c.n, 0) },
            { value: "verified", label: "Verified", count: count("verified") },
            { value: "pending", label: "Not yet verified", count: count("pending") },
            { value: "suspended", label: "Suspended", count: count("suspended") },
            { value: "rejected", label: "Rejected", count: count("rejected") },
          ]}
        />
        <FilterBar search="Name or address" filterKeys={["type", "province"]}>
          <FilterSelect name="type" label="Type" options={Object.entries(ORG_TYPE_LABELS).map(([value, label]) => ({ value, label }))} />
          <FilterSelect name="province" label="Province" options={provinces.map((x) => ({ value: x.code, label: x.name }))} />
        </FilterBar>
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {rows.length === 0 ? <EmptyState title="No shelters match" /> : (
            <Table fits="lg">
              <THead><tr><TH>Shelter</TH><TH>Location</TH><TH>Capacity</TH><TH>Managers</TH><TH>Source</TH><TH>Status</TH></tr></THead>
              <tbody>
                {rows.map((s) => {
                  const used = s.capacity_total && s.capacity_available !== null ? (s.capacity_total - s.capacity_available) / s.capacity_total : null;
                  return (
                    <TR key={s.id}>
                      <TD><Link href={`/admin/shelters/${s.id}`} className="font-medium hover:underline">{s.name}</Link><span className="block text-xs text-muted-foreground">{labelOf(ORG_TYPE_LABELS, s.org_type)}</span></TD>
                      <TD className="max-w-48 truncate text-muted-foreground">{s.place || "—"}</TD>
                      <TD className="w-40">
                        {s.capacity_total ? (
                          <>
                            <span className="tabular text-xs text-muted-foreground">{s.in_care} in care · {s.capacity_available ?? "?"} of {s.capacity_total} open</span>
                            {used !== null && <ProgressBar className="mt-1" value={used} tone={used > 0.9 ? "danger" : used > 0.75 ? "warning" : "primary"} label="Capacity used" />}
                          </>
                        ) : <span className="text-xs text-muted-foreground">Capacity not reported</span>}
                      </TD>
                      <TD label="Managers" className="tabular text-muted-foreground">{s.managers}</TD>
                      <TD className="max-w-40 truncate text-muted-foreground" data-empty>{s.source ?? "AniMap"}</TD>
                      <TD><VerificationBadge value={s.verification_status} /></TD>
                    </TR>
                  );
                })}
              </tbody>
            </Table>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} />
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
