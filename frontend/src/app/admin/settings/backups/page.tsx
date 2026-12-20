import type { Metadata } from "next";
import { CircleCheck, CircleX, DatabaseBackup, TriangleAlert } from "lucide-react";
import { SettingsHeading } from "@/components/layout/settings-nav";
import { Badge } from "@/components/ui/badge";
import { DescriptionList, EmptyState, Panel } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { formatBytes, formatDateTime, formatNumber, formatRelative } from "@pawmap/shared/format";
import { AutoRefresh } from "../../datasets/jobs/job-buttons";
import { BackupActions, BackupSettingsForm, CreateBackupButton } from "./backup-controls";
import { api } from "@/services/api-client";

type Backups = {
  backups: { id: number; kind: string; stale: boolean; file_name: string; byte_size: number | null; status: string; error_message: string | null; verified_at: Date | null; verify_result: VerifyResult | null; created_at: Date; finished_at: Date | null; author: string | null; exists: boolean }[];
  worker: { online: boolean; lastSeen: Date | null; id: string | null };
  daily: boolean;
  keep: number;
  activeJobs: { id: number; message: string | null; payload: { verify?: boolean } }[];
  backupDir: string;
};

export const metadata: Metadata = { title: "Backup and recovery" };

const KIND_LABELS: Record<string, string> = { manual: "Made", scheduled: "Daily automatic backup", command_line: "From the command line", pre_restore: "Safety copy before a restore" };

type VerifyResult = { ok: boolean; seconds?: number; error?: string; tables?: { table: string; live: number; restored: number; match: boolean }[] };

export default async function BackupsPage() {
  const user = await requirePermission("backups.view");
  const canCreate = can(user, "backups.create");
  const { backups, worker, daily, keep, activeJobs, backupDir } = await api<Backups>("/api/admin/backups");
  const completed = backups.filter((b) => b.status === "completed");
  const latest = completed[0];
  const lastVerified = completed.find((b) => b.verified_at);

  return (
    <div className="space-y-5">
      <SettingsHeading icon={DatabaseBackup} tone="slate" title="Backups" description="Copies of the database, tested by restoring them." />
      {!worker.online && (
        <div className="flex gap-3 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning-foreground" role="status">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            <strong className="font-semibold">The background worker isn&apos;t running</strong>
            {worker.lastSeen ? ` (last seen ${formatRelative(worker.lastSeen)})` : ""}. Backups, test restores and daily backups wait until it starts.
            Run <code className="rounded bg-surface px-1">npm run worker</code> on the server, or <code className="rounded bg-surface px-1">npm run db:backup</code> to back up from the command line.
          </p>
        </div>
      )}

        <Panel
          title="Backup history"
          description={latest ? `Latest ${formatRelative(latest.created_at)}${latest.stale ? " — older than a day" : ""}. ${lastVerified ? `Last test restore ${formatRelative(lastVerified.verified_at!)}.` : "Not yet tested by restoring."}` : "No backups yet."}
          actions={<>{activeJobs.length > 0 && <AutoRefresh />}{canCreate && <CreateBackupButton disabled={activeJobs.length > 0} />}</>}
          bodyClassName="p-0"
        >
          {activeJobs.length > 0 && (
            <p className="border-b border-border bg-info-soft px-5 py-2 text-sm text-info-foreground">
              {activeJobs[0].payload.verify ? "Test restore" : "Backup"} {worker.online ? (activeJobs[0].message ?? "starting…") : "queued until the worker starts"}
            </p>
          )}
          {backups.length === 0 ? (
            <EmptyState icon={<DatabaseBackup />} title="No backups yet" description={canCreate ? "Make the first one now. Daily backups start once the worker is running." : "Daily backups start once the worker is running."} />
          ) : (
            <Table fits="md">
              <THead>
                <tr>
                  <TH>Backup</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Size</TH>
                  <TH>Test restore</TH>
                  <TH className="w-28"><span className="sr-only">Actions</span></TH>
                </tr>
              </THead>
              <tbody>
                {backups.map((b) => {
                  const exists = b.exists;
                  const v = b.verify_result;
                  return (
                    <TR key={b.id}>
                      <TD>
                        <p className="font-medium">{formatDateTime(b.created_at)}</p>
                        <p className="text-xs text-muted-foreground">{KIND_LABELS[b.kind] ?? b.kind}{b.author ? ` by ${b.author}` : ""} · <code>{b.file_name}</code></p>
                      </TD>
                      <TD>
                        {b.status === "completed" ? (exists ? <Badge tone="success">Complete</Badge> : <Badge tone="warning">File missing</Badge>)
                          : b.status === "failed" ? <span title={b.error_message ?? undefined}><Badge tone="danger">Failed</Badge></span>
                          : <Badge tone="info">{worker.online ? "In progress" : "Queued"}</Badge>}
                      </TD>
                      <TD className="tabular whitespace-nowrap text-right text-muted-foreground">{b.byte_size ? formatBytes(b.byte_size) : "—"}</TD>
                      <TD>
                        {v ? (
                          <details className="text-sm">
                            <summary className="tap flex cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden">
                              {v.ok ? <CircleCheck className="size-4 text-success" aria-hidden /> : <CircleX className="size-4 text-danger" aria-hidden />}
                              <span>{v.ok ? `Restored in ${v.seconds} s` : "Restore failed"}</span>
                              <span className="text-xs text-subtle-foreground">· {formatRelative(b.verified_at!)}</span>
                            </summary>
                            {v.ok && v.tables ? (
                              <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                                {v.tables.map((t) => (
                                  <li key={t.table} className="flex justify-between gap-4">
                                    <span>{t.table.replace(/_/g, " ")}</span>
                                    <span className={t.match ? "tabular" : "tabular text-warning-foreground"}>{formatNumber(t.restored)}{t.match ? "" : ` (live ${formatNumber(t.live)})`}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : <p className="mt-2 max-w-sm text-xs text-danger-foreground">{v.error}</p>}
                          </details>
                        ) : <span className="text-sm text-subtle-foreground">Not tested</span>}
                      </TD>
                      <TD>
                        <BackupActions
                          id={b.id}
                          name={b.file_name}
                          test={!exists || !canCreate ? "hidden" : activeJobs.length > 0 ? "busy" : "ready"}
                          canDownload={exists && user.role === "admin"}
                          canDelete={can(user, "backups.delete")}
                        />
                      </TD>
                    </TR>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Panel>

        <div className="grid gap-5 md:grid-cols-2">
          <Panel title="Schedule">
            {can(user, "backups.manage")
              ? <BackupSettingsForm daily={daily} keep={keep} />
              : <DescriptionList items={[{ label: "Daily backup", value: daily ? "On" : "Off" }, { label: "Backups to keep", value: keep }]} />}
          </Panel>
          <Panel title="Recovery procedure">
            <ol className="list-decimal space-y-2 pl-4 text-sm text-muted-foreground">
              <li>Pick a backup that passed its test restore. Use <strong className="text-foreground">Test restore</strong> on it if it hasn&apos;t been tested.</li>
              <li>Stop the web app and worker so nothing writes during the restore.</li>
              <li>On the server, run <code className="rounded bg-surface-muted px-1 text-foreground">npm run db:restore -- &lt;number&gt; --yes</code>. A safety copy of the current data is written first.</li>
              <li>Start the app again and check the record counts on the dashboard.</li>
            </ol>
            <p className="mt-3 text-xs text-subtle-foreground">Backups are stored in <code className="break-all">{backupDir}</code>. Copy them to separate storage regularly so a disk failure can&apos;t take both.</p>
          </Panel>
        </div>
    </div>
  );
}
