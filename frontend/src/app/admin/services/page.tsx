import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ExportMenu } from "@/components/data/export-menu";
import { setServiceVerification } from "@/actions/directory";
import { BulkBar, BulkSelectAll, RowCheckbox } from "@/components/data/bulk";
import { FilterBar, FilterSelect, FilterTabs, ListProvider, Pagination, PendingRegion } from "@/components/data/list-controls";
import { VerificationBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { SERVICE_TYPE_LABELS } from "@pawmap/shared/constants";
import { formatDate } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { labelOf } from "@/utils";
import { api, qs } from "@/services/api-client";

type ServiceList = {
  rows: { id: number; name: string; service_type: string; verification_status: string; place: string | null; phone: string | null; is_active: boolean; is_24_hours: boolean; last_confirmed_at: Date | null }[];
  total: number;
  counts: { verification_status: string; n: number }[];
  provinces: { code: string; name: string }[];
};

export const metadata: Metadata = { title: "Veterinary services" };

export default async function AdminServices({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("services.view");
  const canVerify = can(user, "services.approve");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["name"] as const, defaultSort: "name", defaultDir: "asc", sizes: [50, 100] });
  const { rows, total, counts, provinces } = await api<ServiceList>(`/api/admin/services${qs(sp)}`);
  const count = (s: string) => counts.find((c) => c.verification_status === s)?.n ?? 0;

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Veterinary services"
        description="Clinics, animal hospitals, government veterinary offices and welfare services."
        actions={
          <>
            {can(user, "services.export") && <ExportMenu dataset="services" />}
            {can(user, "services.create") && <Link href="/admin/services/new" className={buttonClass("primary", "md")}><Plus /> Add listing</Link>}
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
            { value: "rejected", label: "Rejected", count: count("rejected") },
          ]}
        />
        <FilterBar search="Name or address" filterKeys={["type", "province", "active"]}>
          <FilterSelect name="type" label="Type" options={Object.entries(SERVICE_TYPE_LABELS).map(([value, label]) => ({ value, label }))} />
          <FilterSelect name="province" label="Province" options={provinces.map((x) => ({ value: x.code, label: x.name }))} />
          <FilterSelect name="active" label="Listing" allLabel="All" options={[{ value: "no", label: "Closed businesses" }]} />
        </FilterBar>
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {rows.length === 0 ? <EmptyState title="No listings match" /> : (
            <Table fits="lg">
              <THead><tr>{canVerify && <TH className="w-10"><BulkSelectAll formId="bulk-vets" /></TH>}<TH>Listing</TH><TH>Location</TH><TH>Phone</TH><TH>Last confirmed</TH><TH>Status</TH></tr></THead>
              <tbody>
                {rows.map((v) => (
                  <TR key={v.id}>
                    {canVerify && <TD><RowCheckbox formId="bulk-vets" value={String(v.id)} label={`Select ${v.name}`} /></TD>}
                    <TD data-names-row={canVerify || undefined}>
                      <Link href={`/admin/services/${v.id}`} className="font-medium hover:underline">{v.name}</Link>
                      <span className="block text-xs text-muted-foreground">{labelOf(SERVICE_TYPE_LABELS, v.service_type)}{v.is_24_hours ? " · 24 hours" : ""}</span>
                    </TD>
                    <TD className="max-w-52 truncate text-muted-foreground">{v.place || "—"}</TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{v.phone ?? "—"}</TD>
                    <TD label="Confirmed" className="whitespace-nowrap text-muted-foreground">{v.last_confirmed_at ? formatDate(v.last_confirmed_at) : "—"}</TD>
                    <TD className="whitespace-nowrap"><VerificationBadge value={v.verification_status} />{!v.is_active && <Badge tone="neutral" className="ml-1">Closed</Badge>}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} pageSizes={[50, 100]} />
        </PendingRegion>
        {canVerify && <BulkBar formId="bulk-vets" noun="listing" action={setServiceVerification} options={[{ value: "verified", label: "Mark verified" }, { value: "pending", label: "Mark not verified" }, { value: "rejected", label: "Reject" }]} />}
      </ListProvider>
    </div>
  );
}
