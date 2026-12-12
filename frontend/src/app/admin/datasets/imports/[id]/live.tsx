"use client";

import { useRouter } from "next/navigation";
import { Ban, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { cancelImport, rerunImport } from "@/actions/datasets";
import { ImportStatusBadge } from "@/components/shared/status";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ProgressBar } from "@/components/ui/layout-bits";
import { toast, toastResult } from "@/utils/toast";
import { formatNumber } from "@pawmap/shared/format";

type Status = {
  status: string; total_rows: number | null; processed_rows: number; inserted_rows: number; updated_rows: number;
  skipped_rows: number; error_rows: number; duplicate_rows: number; error_message: string | null;
  progress: number | null; message: string | null; job_status: string | null; cancel_requested: boolean;
};

const ACTIVE = ["queued", "running"];

/** Polls the import's status while it runs, then refreshes the page once it finishes. */
export function LiveImport({ id, initial, dryRun, canManage }: { id: number; initial: Status; dryRun: boolean; canManage: boolean }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [pending, start] = useTransition();
  const notified = useRef(!ACTIVE.includes(initial.status));

  const running = ACTIVE.includes(s.status);

  useEffect(() => {
    if (!running) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // One request at a time: each poll waits for the previous answer, so a slow answer can't
    // land after a newer one and put an older status back on screen (which also restarted polling).
    const poll = async () => {
      try {
        const res = await fetch(`/api/imports/${id}`, { cache: "no-store" });
        const next = res.ok ? ((await res.json()) as Status) : null;
        if (stopped) return;
        if (next) {
          setS(next);
          if (!ACTIVE.includes(next.status)) {
            if (!notified.current) {
              notified.current = true;
              if (next.status === "failed") toast.error("The import failed.", { description: next.error_message ?? undefined });
              else if (next.status === "cancelled") toast.info("The import was cancelled.");
              else toast.success(dryRun ? "Validation finished." : "Import finished.", {
                description: `${formatNumber(next.inserted_rows)} ${dryRun ? "would be added" : "added"}, ${formatNumber(next.error_rows)} rejected.`,
              });
              router.refresh();
            }
            return;
          }
        }
      } catch {
        // transient network error: keep polling
      }
      if (!stopped) timer = setTimeout(poll, 1500);
    };
    timer = setTimeout(poll, 1500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [id, running, dryRun, router]);
  const fraction = s.status === "queued" ? 0 : s.progress ?? (s.total_rows ? s.processed_rows / s.total_rows : 0);
  const stats = [
    { label: dryRun ? "Would add" : "Added", value: s.inserted_rows },
    { label: dryRun ? "Would update" : "Updated", value: s.updated_rows },
    { label: "Skipped", value: s.skipped_rows },
    { label: "Rejected", value: s.error_rows, danger: true },
    { label: "Duplicates skipped", value: s.duplicate_rows },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <ImportStatusBadge value={s.status} />
        <span className="text-sm text-muted-foreground">
          {s.status === "queued"
            ? "Waiting for the background worker. If this doesn't start, make sure `npm run worker` (or `npm run dev`) is running."
            : running
              ? s.message ?? "Working…"
              : `${formatNumber(s.processed_rows)} rows checked`}
        </span>
        {canManage && (
          <div className="ml-auto flex gap-2">
            {running && !s.cancel_requested && (
              <ConfirmDialog
                trigger={<Button variant="secondary" size="sm"><Ban /> Cancel</Button>}
                title="Cancel this import?"
                description="It stops after the current batch. Rows already saved stay in the database; re-importing later is safe."
                confirmLabel="Cancel import"
                tone="danger"
                onConfirm={() => cancelImport(id)}
              />
            )}
            {!running && (
              <>
                {dryRun && s.status !== "failed" && (
                  <Button size="sm" loading={pending} onClick={() => start(async () => {
                    const r = await rerunImport(id, false);
                    toastResult(r);
                    if (r.ok && r.redirect) router.push(r.redirect);
                  })}>
                    {!pending && <Play />} Import for real
                  </Button>
                )}
                <Button variant="secondary" size="sm" disabled={pending} onClick={() => start(async () => {
                  const r = await rerunImport(id, dryRun);
                  toastResult(r);
                  if (r.ok && r.redirect) router.push(r.redirect);
                })}>
                  <RotateCcw /> Run again
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      {running && <ProgressBar className="mt-4" value={fraction} label="Import progress" />}
      {s.status === "failed" && s.error_message && (
        <p className="mt-4 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger-foreground">{s.error_message}</p>
      )}
      <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-5">
        {stats.map((x) => (
          <div key={x.label}>
            <dt className="text-xs text-muted-foreground">{x.label}</dt>
            <dd className={`tabular mt-0.5 text-xl font-semibold ${x.danger && x.value ? "text-danger-foreground" : ""}`}>{formatNumber(x.value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
