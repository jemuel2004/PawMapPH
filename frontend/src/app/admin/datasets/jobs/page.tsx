import type { Metadata } from "next";
import { BookOpen, Copy, Image as ImageIcon, RefreshCw, type LucideIcon } from "lucide-react";
import { Badge, type Tone } from "@/components/ui/badge";
import { Panel } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/services/auth";
import { formatDateTime, formatDuration } from "@pawmap/shared/format";
import { can, type Permission } from "@pawmap/shared/permissions";
import { AutoRefresh, RunJobButton, type JobType } from "./job-buttons";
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
/** `also`: who can run a task besides dataset managers (the API checks the same). */
const JOBS: { type: JobType; entity?: "observation" | "rescue_report"; icon: LucideIcon; title: string; text: string; also: Permission[] }[] = [
  { type: "duplicate_scan", entity: "observation", icon: Copy, title: "Scan animal records for duplicates", text: "Compares records of the same species by date, observer and distance.", also: ["records.approve"] },
  { type: "duplicate_scan", entity: "rescue_report", icon: Copy, title: "Scan rescue reports for duplicates", text: "Finds reports of the same animal made by different people.", also: ["rescues.approve"] },
  { type: "refresh_stats", icon: RefreshCw, title: "Recount statistics", text: "Recounts records per species and places any unplaced records in their area.", also: [] },
  { type: "enrich_species", icon: BookOpen, title: "Fill in species information", text: "Looks up names, descriptions and habitat for the 300 most-recorded species without them.", also: ["species.edit"] },
  { type: "species_photos", icon: ImageIcon, title: "Find species photos", text: "Adds a credited photo to every species without one, from field photos, museum collections and Wikipedia.", also: ["species.edit"] },
];
const STATUS: Record<string, { tone: Tone; label: string }> = {
  queued: { tone: "neutral", label: "Waiting" },
  running: { tone: "info", label: "Running" },
  completed: { tone: "success", label: "Completed" },
  failed: { tone: "danger", label: "Failed" },
  cancelled: { tone: "neutral", label: "Cancelled" },
};
/** How far a job is, or why it failed; a completed one has nothing to add. */
const progressOf = (j: Jobs["jobs"][number]) =>
  (j.status !== "completed" && [j.status === "running" && j.progress !== null && `${Math.round(j.progress * 100)}%`, j.message].filter(Boolean).join(" · ")) || "—";

export default async function JobsPage() {
  const user = await requirePermission("datasets.view");
  const runnable = JOBS.filter((j) => can(user, "datasets.manage", ...j.also));
  const { jobs } = await api<Jobs>("/api/admin/jobs");
  const active = jobs.some((j) => j.status === "queued" || j.status === "running");

  return (
    <div className="space-y-6">
      {runnable.length > 0 && (
        <Panel title="Run maintenance" description="These tasks run in the background, so you can keep working while they finish.">
          <ul className="grid gap-3 md:grid-cols-2">
            {runnable.map(({ icon: Icon, title, text, type, entity }) => (
              <li key={title} className="flex items-start gap-3 rounded-md border border-border p-3">
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{title}</p>
                  <p className="text-xs text-muted-foreground">{text}</p>
                </div>
                <RunJobButton type={type} entity={entity} title={title} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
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
                  <TD><Badge tone={STATUS[j.status]?.tone ?? "neutral"}>{STATUS[j.status]?.label ?? j.status}</Badge></TD>
                  <TD className="max-w-80 truncate text-muted-foreground" title={j.message ?? undefined}>{progressOf(j)}</TD>
                  <TD label="Started" className="whitespace-nowrap text-muted-foreground">{formatDateTime(j.started_at ?? j.created_at)}</TD>
                  <TD label="Took" className="whitespace-nowrap text-muted-foreground">{j.started_at && j.finished_at ? formatDuration((j.finished_at.getTime() - j.started_at.getTime()) / 3_600_000) : "—"}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
