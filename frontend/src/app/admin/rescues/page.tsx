import type { Metadata } from "next";
import Link from "next/link";
import { Download, Siren } from "lucide-react";
import { FilterBar, FilterSelect, FilterTabs, ListProvider, Pagination, PendingRegion, SearchInput, SortHeader } from "@/components/data/list-controls";
import { RescueStatusBadge, UrgencyBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requireRole } from "@/services/auth";
import { RESCUE_ANIMAL_TYPES, RESCUE_SITUATIONS, URGENCY_LABELS } from "@pawmap/shared/constants";
import { formatRelative } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { buildQuery, labelOf } from "@/utils";
import { api, qs } from "@/services/api-client";

type RescueList = {
  rows: { id: number; reference_code: string; animal_type: string; situation: string; urgency: string; status: string; place: string | null; reporter: string; rescuer: string | null; created_at: Date; updated_at: Date }[];
  total: number;
  counts: { status: string; n: number }[];
  provinces: { code: string; name: string }[];
};

export const metadata: Metadata = { title: "Rescue reports" };

const GROUPS: Record<string, string[]> = {
  pending: ["pending"],
  approved: ["approved"],
  open: ["assigned", "accepted", "in_progress"],
  assigned: ["assigned"],
  resolved: ["resolved"],
  closed: ["unable_to_locate", "rejected", "cancelled"],
};

export default async function AdminRescues({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireRole("admin");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["created", "urgency", "updated"] as const, defaultSort: "created" });
  const status = p.get("status");
  const urgency = p.get("urgency");
  const animal = p.get("animal");
  const province = p.get("province");
  const { rows, total, counts, provinces } = await api<RescueList>(`/api/admin/rescues${qs(sp)}`);
  const count = (keys: string[]) => counts.filter((c) => keys.includes(c.status)).reduce((s, c) => s + c.n, 0);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Rescue reports"
        description="Review new reports, assign rescuers and follow cases to their outcome."
        actions={
          <a href={`/api/export/rescues${buildQuery({ status, urgency, animal, province, q: p.q })}`} className={buttonClass("secondary", "md")}>
            <Download /> Export CSV
          </a>
        }
      />
      <ListProvider>
        <FilterTabs
          name="status"
          className="mb-3"
          options={[
            { value: "", label: "All", count: count(Object.values(GROUPS).flat()) },
            { value: "pending", label: "Needs review", count: count(GROUPS.pending) },
            { value: "approved", label: "Needs a rescuer", count: count(GROUPS.approved) },
            { value: "open", label: "In progress", count: count(GROUPS.open) },
            { value: "resolved", label: "Resolved", count: count(GROUPS.resolved) },
            { value: "closed", label: "Closed", count: count(GROUPS.closed) },
          ]}
        />
        <FilterBar filterKeys={["q", "urgency", "animal", "province"]}>
          <SearchInput placeholder="Search code, description, reporter" />
          <FilterSelect name="urgency" label="Urgency" options={Object.entries(URGENCY_LABELS).map(([value, label]) => ({ value, label }))} />
          <FilterSelect name="animal" label="Animal" options={Object.entries(RESCUE_ANIMAL_TYPES).map(([value, label]) => ({ value, label }))} />
          <FilterSelect name="province" label="Province" options={provinces.map((x) => ({ value: x.code, label: x.name }))} />
        </FilterBar>
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {rows.length === 0 ? (
            <EmptyState icon={<Siren />} title="No reports match" description="Try another status or clear the filters." />
          ) : (
            <Table>
              <THead>
                <tr>
                  <TH>Report</TH>
                  <SortHeader field="urgency">Urgency</SortHeader>
                  <TH>Status</TH>
                  <TH>Location</TH>
                  <TH>Reporter</TH>
                  <TH>Rescuer</TH>
                  <SortHeader field="created">Reported</SortHeader>
                  <SortHeader field="updated">Updated</SortHeader>
                </tr>
              </THead>
              <tbody>
                {rows.map((r) => (
                  <TR key={r.id}>
                    <TD>
                      <Link href={`/admin/rescues/${r.id}`} className="font-medium hover:underline">{r.reference_code}</Link>
                      <p className="text-xs text-muted-foreground">{labelOf(RESCUE_ANIMAL_TYPES, r.animal_type)} · {labelOf(RESCUE_SITUATIONS, r.situation)}</p>
                    </TD>
                    <TD><UrgencyBadge value={r.urgency} /></TD>
                    <TD><RescueStatusBadge value={r.status} /></TD>
                    <TD className="max-w-48 truncate text-muted-foreground">{r.place}</TD>
                    <TD className="whitespace-nowrap">{r.reporter}</TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{r.rescuer ?? "—"}</TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{formatRelative(r.created_at)}</TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{formatRelative(r.updated_at)}</TD>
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
