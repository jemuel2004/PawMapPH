import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { DescriptionList, Panel } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { formatBytes, formatDateTime, formatDuration, formatNumber } from "@pawmap/shared/format";
import { IMPORT_ERROR_LABELS, IMPORT_FIELDS } from "@pawmap/shared/import-fields";
import { LiveImport } from "./live";
import { api, qs } from "@/services/api-client";
import { DetailTop } from "@/components/shared/share-button";

type ImportDetail = {
  job: {
    id: number; file_name: string; file_size: number; file_format: string; mode: string; dry_run: boolean; status: string;
    total_rows: number | null; processed_rows: number; inserted_rows: number; updated_rows: number; skipped_rows: number;
    error_rows: number; duplicate_rows: number; error_message: string | null; cancel_requested: boolean; column_mapping: Record<string, string> | null;
    notes: string | null; created_at: Date; started_at: Date | null; finished_at: Date | null; source_id: number; source_name: string;
    source_license: string | null; by: string | null; progress: number | null; message: string | null; job_status: string | null;
  };
  codes: { code: string; n: number }[];
  errors: { id: number; row_number: number; field: string | null; code: string; message: string }[];
};

export const metadata: Metadata = { title: "Import" };

export default async function ImportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ code?: string; page?: string }> }) {
  const user = await requirePermission("datasets.view");
  const { id } = await params;
  const { code, page: pageRaw } = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const { job, codes, errors } = await api<ImportDetail>(`/api/admin/imports/${id}${qs({ code, page: pageRaw })}`);
  const page = Math.max(1, Number(pageRaw) || 1);
  const storedErrors = codes.reduce((s, c) => s + c.n, 0);
  const fieldLabel = (k: string) => IMPORT_FIELDS.find((f) => f.key === k)?.label ?? k;

  return (
    <div className="space-y-6">
      <div>
        <DetailTop href="/admin/datasets" label="Import history" />
        <h2 className="mt-1 flex flex-wrap items-center gap-2 text-lg font-semibold">
          {job.file_name}
          {job.dry_run && <Badge tone="outline">Validation only</Badge>}
        </h2>
      </div>
      <Panel>
        <LiveImport id={job.id} dryRun={job.dry_run} initial={job} canManage={can(user, "datasets.manage")} />
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.5fr]">
        <Panel title="Details">
          <DescriptionList
            columns={1}
            items={[
              { label: "Data source", value: <Link className="text-primary hover:underline" href="/admin/datasets/sources">{job.source_name}</Link> },
              { label: "Default license", value: job.source_license },
              { label: "File", value: <span>{job.file_format.toUpperCase()} · {formatBytes(job.file_size)} · <a className="text-primary hover:underline" href={`/api/imports/${job.id}/file`}>download original</a></span> },
              { label: "Existing records", value: job.mode === "upsert" ? "Updated with new values" : "Kept; matching rows skipped" },
              { label: "Started by", value: job.by },
              { label: "Queued", value: formatDateTime(job.created_at) },
              { label: "Duration", value: job.started_at && job.finished_at ? formatDuration((job.finished_at.getTime() - job.started_at.getTime()) / 3_600_000) : job.started_at ? "Running" : null },
              { label: "Notes", value: job.notes },
            ]}
          />
          {job.column_mapping && Object.keys(job.column_mapping).length > 0 && (
            <div className="mt-4 border-t border-border pt-4">
              <p className="mb-2 text-xs font-medium text-muted-foreground">Column mapping used</p>
              <ul className="grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">
                {Object.entries(job.column_mapping).map(([k, v]) => (
                  <li key={k} className="truncate"><span className="text-muted-foreground">{fieldLabel(k)}:</span> {v}</li>
                ))}
              </ul>
            </div>
          )}
        </Panel>

        <Panel
          title="Rejected rows"
          description={job.error_rows > storedErrors ? `Showing the first ${formatNumber(storedErrors)} of ${formatNumber(job.error_rows)} problems.` : "Rows that failed validation were not saved."}
          actions={storedErrors > 0 ? <a href={`/api/imports/${job.id}/errors`} className={buttonClass("secondary", "sm")}><Download /> Error report</a> : undefined}
          bodyClassName="p-0"
        >
          {storedErrors === 0 ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">{["queued", "running"].includes(job.status) ? "Problems will appear here as rows are checked." : "Every row passed validation."}</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5 border-b border-border px-5 py-3">
                <Link href={`/admin/datasets/imports/${job.id}`} className={!code ? "font-medium" : "text-muted-foreground"}>
                  <Badge tone={!code ? "primary" : "neutral"}>All {formatNumber(storedErrors)}</Badge>
                </Link>
                {codes.map((c) => (
                  <Link key={c.code} href={`/admin/datasets/imports/${job.id}?code=${c.code}`}>
                    <Badge tone={code === c.code ? "primary" : "neutral"}>{IMPORT_ERROR_LABELS[c.code] ?? c.code} {formatNumber(c.n)}</Badge>
                  </Link>
                ))}
              </div>
              <Table>
                <THead><tr><TH>Row</TH><TH>Field</TH><TH>Problem</TH></tr></THead>
                <tbody>
                  {errors.map((e) => (
                    <TR key={e.id}>
                      <TD label="Row" className="tabular text-muted-foreground">{formatNumber(e.row_number)}</TD>
                      <TD className="whitespace-nowrap">{e.field ? fieldLabel(e.field) : "—"}</TD>
                      <TD>{e.message}</TD>
                    </TR>
                  ))}
                </tbody>
              </Table>
              <div className="flex justify-between px-5 py-3 text-sm">
                {page > 1 ? <Link className="tap text-primary hover:underline" href={`?${new URLSearchParams({ ...(code ? { code } : {}), page: String(page - 1) })}`}>← Previous</Link> : <span />}
                {errors.length === 50 ? <Link className="tap text-primary hover:underline" href={`?${new URLSearchParams({ ...(code ? { code } : {}), page: String(page + 1) })}`}>Next →</Link> : <span />}
              </div>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
