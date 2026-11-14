import type { Metadata } from "next";
import { Badge, type Tone } from "@/components/ui/badge";
import { Panel } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requireRole } from "@/services/auth";
import { formatDateTime, formatDuration } from "@pawmap/shared/format";
import { AutoRefresh, JobButtons } from "./job-buttons";
import { api } from "@/services/api-client";

type Jobs = {
  jobs: { id: number; type: string; status: string; progress: number | null; message: string | null; created_at: Date; started_at: Date | null; finished_at: Date | null; by: string | null }[];
};

export const metadata: Metadata = { title: "Background jobs" };

const TYPE_LABELS: Record<string, string> = {
  import: "Dataset import",
  duplicate_scan: "Duplicate scan",
  refresh_stats: "Statistics refresh",
  backup: "Database backup",
  enrich_species: "Species lookup",
  species_photos: "Species photos",
};
const STATUS_TONE: Record<string, Tone> = { queued: "neutral", running: "info", completed: "success", failed: "danger", cancelled: "neutral" };

export default async function JobsPage() {
  await requireRole("admin");
  const { jobs } = await api<Jobs>("/api/admin/jobs");
  const active = jobs.some((j) => j.status === "queued" || j.status === "running");

  return (
    <div className="space-y-6">
      <Panel title="Run maintenance" description="These tasks run in the background worker, so you can keep working while they finish.">
        <JobButtons />
      </Panel>
      <Panel title="Recent jobs" bodyClassName="p-0" actions={active ? <AutoRefresh /> : undefined}>
        {jobs.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">No background jobs yet.</p>
        ) : (
          <Table>
            <THead><tr><TH>Job</TH><TH>Status</TH><TH>Progress</TH><TH>Started</TH><TH>Duration</TH></tr></THead>
            <tbody>
              {jobs.map((j) => (
                <TR key={j.id}>
                  <TD><span className="font-medium">{TYPE_LABELS[j.type] ?? j.type}</span><span className="block text-xs text-muted-foreground">#{j.id}{j.by ? ` · ${j.by}` : ""}</span></TD>
                  <TD><Badge tone={STATUS_TONE[j.status] ?? "neutral"}>{j.status}</Badge></TD>
                  <TD className="max-w-80 truncate text-muted-foreground" title={j.message ?? undefined}>
                    {j.status === "running" && j.progress !== null ? `${Math.round(j.progress * 100)}% · ` : ""}{j.message ?? "—"}
                  </TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{formatDateTime(j.started_at ?? j.created_at)}</TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{j.started_at && j.finished_at ? formatDuration((j.finished_at.getTime() - j.started_at.getTime()) / 3_600_000) : "—"}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
