import type { Metadata } from "next";
import Link from "next/link";
import { RotateCcwClock } from "lucide-react";
import { BarList, ColumnChart } from "@/components/charts/charts";
import { FilterBar, FilterSelect, FilterTabs, ListProvider, Pagination, PendingRegion } from "@/components/data/list-controls";
import { RescueStatusBadge } from "@/components/shared/status";
import { EmptyState, PageHeader, Stat, StatStrip } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/services/auth";
import { RESCUE_ANIMAL_TYPES, RESCUE_OUTCOME_LABELS, RESCUE_SITUATIONS } from "@pawmap/shared/constants";
import { formatDate, formatDuration, formatNumber, formatRelative } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { labelOf } from "@/utils";
import { api, qs } from "@/services/api-client";

type History = {
  summary: { resolved: number; unable: number; animals: number; median_h: number | null; declined: number };
  monthly: { label: string; resolved: number }[];
  outcomes: { key: string; value: number }[];
  rows: { id: number; reference_code: string; animal_type: string; situation: string; animal_count: number; status: string; outcome: string | null; place: string | null; resolved_at: Date | null; hours: number | null }[];
  total: number;
  declined: { id: number; report_id: number; reference_code: string; animal_type: string; body: string | null; created_at: Date; current_status: string }[];
};

export const metadata: Metadata = { title: "Rescue history" };

export default async function RescueHistory({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePermission("cases.view");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["closed"] as const, defaultSort: "closed" });
  const view = p.get("view") === "declined" ? "declined" : "closed";
  const outcome = p.get("outcome");
  const { summary, monthly, outcomes, rows, total, declined } = await api<History>(`/api/rescuer/history${qs(sp)}`);

  return (
    <div className="animate-fade-in">
      <PageHeader title="Rescue history" description="Every case you've closed, with its recorded outcome." />
      <StatStrip columns={4} className="mb-6">
        <Stat label="Cases resolved" value={formatNumber(summary.resolved)} />
        <Stat label="Animals helped" value={formatNumber(summary.animals)} hint="Excludes deceased and other outcomes" />
        <Stat label="Unable to locate" value={formatNumber(summary.unable)} />
        <Stat label="Median time on a case" value={formatDuration(summary.median_h)} hint="Accepted to resolved" />
      </StatStrip>
      {summary.resolved > 0 && (
        <div className="mb-6 grid gap-6 lg:grid-cols-2">
          <ColumnChart title="Cases resolved" description="Last 12 months" data={monthly} series={[{ key: "resolved", label: "Resolved" }]} height={200} />
          <BarList title="Outcomes" data={outcomes.map((o) => ({ label: labelOf(RESCUE_OUTCOME_LABELS, o.key), value: o.value }))} valueLabel="Cases" labelWidth={170} />
        </div>
      )}

      <ListProvider>
        <FilterTabs
          name="view"
          className="mb-3"
          options={[
            { value: "", label: "Closed cases", count: summary.resolved + summary.unable },
            { value: "declined", label: "Declined", count: summary.declined },
          ]}
        />
        {view === "closed" && (
          <FilterBar search="Code or notes" filterKeys={["outcome"]}>
            <FilterSelect name="outcome" label="Outcome" options={[...Object.entries(RESCUE_OUTCOME_LABELS).map(([value, label]) => ({ value, label })), { value: "unable", label: "Unable to locate" }]} />
          </FilterBar>
        )}
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {view === "declined" ? (
            declined.length === 0 ? <EmptyState icon={<RotateCcwClock />} title="You haven't declined any cases" /> : (
              <ul className="divide-y divide-border">
                {declined.map((d) => (
                  <li key={d.id} className="px-5 py-3 text-sm">
                    <p><span className="font-mono text-xs">{d.reference_code}</span> · {labelOf(RESCUE_ANIMAL_TYPES, d.animal_type)} <span className="text-subtle-foreground">· {formatRelative(d.created_at)}</span></p>
                    {d.body && <p className="mt-0.5 text-muted-foreground">{d.body.replace(/^Declined by [^:]+:\s*/, "")}</p>}
                  </li>
                ))}
              </ul>
            )
          ) : rows.length === 0 ? (
            <EmptyState icon={<RotateCcwClock />} title={p.q || outcome ? "No cases match" : "No closed cases yet"} description={p.q || outcome ? "Clear the filters to see all your cases." : "Cases you resolve appear here."} />
          ) : (
            <Table fits="md">
              <THead>
                <tr>
                  <TH>Case</TH>
                  <TH>Outcome</TH>
                  <TH>Location</TH>
                  <TH>Closed</TH>
                  <TH className="text-right">Time on case</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((r) => (
                  <TR key={r.id}>
                    <TD>
                      <Link href={`/rescuer/cases/${r.id}`} className="whitespace-nowrap font-medium hover:underline">{r.reference_code}</Link>
                      <p className="text-xs text-muted-foreground">{r.animal_count > 1 ? `${r.animal_count} × ` : ""}{labelOf(RESCUE_ANIMAL_TYPES, r.animal_type)} · {labelOf(RESCUE_SITUATIONS, r.situation)}</p>
                    </TD>
                    <TD>{r.outcome ? labelOf(RESCUE_OUTCOME_LABELS, r.outcome) : <RescueStatusBadge value={r.status} />}</TD>
                    <TD className="max-w-56 truncate text-muted-foreground">{r.place || "—"}</TD>
                    <TD label="Closed" className="whitespace-nowrap text-muted-foreground">{r.resolved_at ? formatDate(r.resolved_at) : "—"}</TD>
                    <TD label="Time on case" className="tabular whitespace-nowrap text-right text-muted-foreground">{formatDuration(r.hours)}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
          {view === "closed" && <Pagination page={p.page} pageSize={p.size} total={total} />}
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
