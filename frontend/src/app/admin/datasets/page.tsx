import type { Metadata } from "next";
import Link from "next/link";
import { ImportStatusBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { Panel, Stat, StatStrip } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { formatBytes, formatCompact, formatDateTime, formatDuration, formatNumber } from "@pawmap/shared/format";
import { ImportForm } from "./import-form";
import { api } from "@/services/api-client";

type Overview = {
  sources: { id: number; name: string; license: string | null }[];
  imports: { id: number; file_name: string; file_size: number; source: string; status: string; dry_run: boolean; processed_rows: number; inserted_rows: number; updated_rows: number; error_rows: number; created_at: Date; started_at: Date | null; finished_at: Date | null; by: string | null }[];
  totals: { records: number; sources: number; imports: number; rejected: number };
  maxMb: number;
};

export const metadata: Metadata = { title: "Datasets" };

export default async function DatasetsPage() {
  const user = await requirePermission("datasets.view");
  const { sources, imports, totals, maxMb } = await api<Overview>("/api/admin/datasets");

  return (
    <div className="space-y-6">
      <StatStrip columns={4}>
        <Stat label="Records stored" value={formatCompact(totals.records)} href={can(user, "records.view") ? "/admin/records" : undefined} />
        <Stat label="Sources with records" value={totals.sources} href="/admin/datasets/sources" />
        <Stat label="Completed imports" value={totals.imports} />
        <Stat label="Rows rejected by validation" value={formatCompact(totals.rejected)} hint="Kept in each import's error report" />
      </StatStrip>

      {can(user, "datasets.create") && (
        <Panel title="Import a dataset" description="Rows are validated for missing fields, invalid or out-of-country coordinates, bad dates and numbers, and duplicates within the file. New records are placed in their region, province, city and barangay automatically.">
          <ImportForm sources={sources} maxMb={maxMb} />
        </Panel>
      )}

      <Panel title="Import history" bodyClassName="p-0">
        {imports.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">No imports yet.</p>
        ) : (
          <Table fits="xl">
            <THead>
              <tr>
                <TH>File</TH>
                <TH>Source</TH>
                <TH>Status</TH>
                <TH className="text-right">Rows</TH>
                <TH className="text-right">Added</TH>
                <TH className="text-right">Updated</TH>
                <TH className="text-right">Rejected</TH>
                <TH>Duration</TH>
                <TH>Started</TH>
              </tr>
            </THead>
            <tbody>
              {imports.map((i) => (
                <TR key={i.id}>
                  <TD className="max-w-52">
                    <Link href={`/admin/datasets/imports/${i.id}`} className="block truncate font-medium hover:underline">{i.file_name}</Link>
                    <span className="text-xs text-muted-foreground">#{i.id} · {formatBytes(i.file_size)}{i.dry_run && " · "}</span>
                    {i.dry_run && <Badge tone="outline" className="ml-1 h-5">Validation only</Badge>}
                  </TD>
                  <TD className="max-w-48 truncate text-muted-foreground">{i.source}</TD>
                  <TD><ImportStatusBadge value={i.status} /></TD>
                  <TD label="Rows" className="tabular text-right">{formatNumber(i.processed_rows)}</TD>
                  <TD label="Added" className="tabular text-right">{formatNumber(i.inserted_rows)}</TD>
                  <TD label="Updated" className="tabular text-right">{formatNumber(i.updated_rows)}</TD>
                  <TD label="Rejected" className="tabular text-right">{i.error_rows ? <span className="text-danger-foreground">{formatNumber(i.error_rows)}</span> : 0}</TD>
                  <TD label="Took" className="whitespace-nowrap text-muted-foreground">{i.started_at && i.finished_at ? formatDuration((i.finished_at.getTime() - i.started_at.getTime()) / 3_600_000) : "—"}</TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{formatDateTime(i.created_at)}<br /><span className="text-xs">{i.by}</span></TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
