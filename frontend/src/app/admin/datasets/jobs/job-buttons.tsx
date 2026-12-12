"use client";

import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { startMaintenanceJob } from "@/actions/datasets";
import { Button } from "@/components/ui/button";
import { toastResult } from "@/utils/toast";

export type JobType = Parameters<typeof startMaintenanceJob>[0];

export function RunJobButton({ type, entity, title }: { type: JobType; entity?: Parameters<typeof startMaintenanceJob>[1]; title: string }) {
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="secondary" loading={pending} onClick={() => start(async () => toastResult(await startMaintenanceJob(type, entity)))} aria-label={`Run: ${title}`}>
      Run
    </Button>
  );
}

/**
 * Refreshes the list every few seconds while a job is active. Each refresh waits for the
 * previous one to finish, so a slow page never stacks refreshes on top of each other (or
 * on top of a navigation away), and a hidden tab doesn't refresh at all.
 */
export function AutoRefresh() {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (refreshing) return;
    const t = setTimeout(() => {
      if (document.visibilityState === "visible") startRefresh(() => router.refresh());
      else setTick((n) => n + 1);
    }, 3000);
    return () => clearTimeout(t);
  }, [refreshing, router, tick]);
  return <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><LoaderCircle className="size-3.5 animate-spin" /> Updating</span>;
}
