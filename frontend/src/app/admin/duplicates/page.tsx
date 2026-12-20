import type { Metadata } from "next";
import Link from "next/link";
import { Copy } from "lucide-react";
import { resolveDuplicates } from "@/actions/duplicates";
import { BulkBar, BulkSelectAll, RowCheckbox } from "@/components/data/bulk";
import { FilterSelect, FilterBar, FilterTabs, ListProvider, Pagination, PendingRegion } from "@/components/data/list-controls";
import { RescueStatusBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { formatDate, formatDateTime, formatNumber } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { PairActions, ScanButton } from "./pair-actions";
import { api, qs } from "@/services/api-client";

type DuplicateList = {
  entity: "observation" | "rescue_report";
  /** Null for the kind of duplicate this person doesn't work on. */
  counts: { observations: number | null; rescues: number | null };
  total: number;
  obsRows: { id: number; score: number; distance_m: number; reasons: string[]; status: string; resolved_at: Date | null; a: Side; b: Side }[];
  rescueRows: { id: number; score: number; reasons: string[]; status: string; a_id: number; a_ref: string; a_status: string; a_created: Date; b_id: number; b_ref: string; b_status: string; b_created: Date; a_desc: string; b_desc: string }[];
};

export const metadata: Metadata = { title: "Duplicates" };

type Side = { id: string; name: string; sci: string; date: string | null; lat: number | null; lng: number | null; observer: string | null; source: string; dataset: string | null; place: string | null };

function RecordSide({ s, label }: { s: Side; label: string }) {
  return (
    <div className="min-w-0 rounded-md border border-border p-3 text-sm">
      <p className="mb-1 text-xs font-medium text-muted-foreground">{label}</p>
      <Link href={`/admin/records/${s.id}`} className="tap font-medium hover:underline">#{s.id} · {s.name}</Link>
      <p className="truncate text-xs italic text-muted-foreground">{s.sci}</p>
      <dl className="mt-2 grid grid-cols-[88px_1fr] gap-x-2 gap-y-0.5 text-xs">
        <dt className="text-muted-foreground">Observed</dt><dd>{s.date ? formatDate(s.date) : "—"}</dd>
        <dt className="text-muted-foreground">Observer</dt><dd className="truncate">{s.observer ?? "—"}</dd>
        <dt className="text-muted-foreground">Place</dt><dd className="truncate">{s.place || "—"}</dd>
        <dt className="text-muted-foreground">Coordinates</dt><dd className="tabular">{s.lat === null || s.lng === null ? "Hidden (sensitive species)" : `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`}</dd>
        <dt className="text-muted-foreground">Source</dt><dd className="truncate">{s.dataset ?? s.source}</dd>
      </dl>
    </div>
  );
}

export default async function DuplicatesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("records.view", "rescues.view");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["score"] as const, defaultSort: "score", sizes: [25, 50] });
  const status = p.get("status") ?? "pending";
  const { entity, counts, total, obsRows, rescueRows } = await api<DuplicateList>(`/api/admin/duplicates${qs(sp)}`);
  const settles = can(user, entity === "observation" ? "records.approve" : "rescues.approve");
  const reviewing = settles && status === "pending";

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Duplicate detection"
        description="Pairs that look like the same sighting or the same rescue reported twice. Merging archives the newer record and keeps the original."
        actions={(settles || can(user, "datasets.manage")) && <ScanButton entity={entity} />}
      />
      <ListProvider>
        {counts.observations !== null && counts.rescues !== null && (
          <FilterTabs
            name="entity"
            value={entity}
            className="mb-3"
            options={[
              { value: "observation", label: "Animal records", count: counts.observations },
              { value: "rescue_report", label: "Rescue reports", count: counts.rescues },
            ]}
          />
        )}
        <FilterBar filterKeys={["min", "record"]}>
          <FilterSelect name="status" label="Show" allLabel="To review" options={[{ value: "merged", label: "Merged" }, { value: "dismissed", label: "Not duplicates" }]} />
          {entity === "observation" && (
            <FilterSelect name="min" label="Confidence" allLabel="Any" options={[{ value: "0.9", label: "High (90%+)" }, { value: "0.7", label: "70% and up" }]} />
          )}
        </FilterBar>
        <PendingRegion>
          {total === 0 ? (
            <div className="rounded-xl border border-border bg-surface">
              <EmptyState icon={<Copy />} title={status === "pending" ? "No possible duplicates to review" : "Nothing here"} description="Scan again after a large import." />
            </div>
          ) : entity === "observation" ? (
            <>
              <div className="mb-2 flex items-center gap-2 px-1 text-sm text-muted-foreground">
                {reviewing && <BulkSelectAll formId="bulk-dupes" />}
                <span>{formatNumber(total)} pairs</span>
              </div>
              <ul className="space-y-3">
                {obsRows.map((d) => (
                  <li key={d.id} className="rounded-xl border border-border bg-surface p-4">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      {reviewing && <RowCheckbox formId="bulk-dupes" value={String(d.id)} label={`Select pair ${d.id}`} />}
                      <Badge tone={d.score >= 0.9 ? "danger" : d.score >= 0.7 ? "warning" : "neutral"}>{Math.round(d.score * 100)}% likely</Badge>
                      {d.reasons.map((r) => <span key={r} className="text-xs text-muted-foreground">· {r}</span>)}
                      {reviewing && <PairActions id={d.id} />}
                      {status !== "pending" && <span className="ml-auto text-xs text-muted-foreground">{d.status} {d.resolved_at ? formatDateTime(d.resolved_at) : ""}</span>}
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <RecordSide s={d.a} label="Original (kept)" />
                      <RecordSide s={d.b} label="Possible duplicate" />
                    </div>
                  </li>
                ))}
              </ul>
              {reviewing && (
                <BulkBar formId="bulk-dupes" noun="pair" action={resolveDuplicates} options={[{ value: "merge", label: "Merge (archive duplicate)" }, { value: "dismiss", label: "Not duplicates" }]} />
              )}
            </>
          ) : (
            <ul className="space-y-3">
              {rescueRows.map((d) => (
                <li key={d.id} className="rounded-xl border border-border bg-surface p-4">
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge tone="warning">{Math.round(d.score * 100)}% likely</Badge>
                    {d.reasons.join(" · ")}
                    {reviewing && <PairActions id={d.id} dismissOnly />}
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {[{ id: d.a_id, ref: d.a_ref, st: d.a_status, at: d.a_created, desc: d.a_desc }, { id: d.b_id, ref: d.b_ref, st: d.b_status, at: d.b_created, desc: d.b_desc }].map((x) => (
                      <div key={x.id} className="rounded-md border border-border p-3 text-sm">
                        <div className="flex items-center gap-2">
                          <Link href={`/admin/rescues/${x.id}`} className="tap font-medium hover:underline">{x.ref}</Link>
                          <RescueStatusBadge value={x.st} />
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(x.at)}</p>
                        <p className="mt-1 text-sm">{x.desc}</p>
                      </div>
                    ))}
                  </div>
                  {reviewing && <p className="mt-2 text-xs text-muted-foreground">Open the newer report to merge it, so its reporter is told which case covers the animal.</p>}
                </li>
              ))}
            </ul>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} pageSizes={[25, 50]} framed />
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
