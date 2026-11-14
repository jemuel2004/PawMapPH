"use client";

import { useRouter } from "next/navigation";
import { BookOpen, Copy, Image as ImageIcon, LoaderCircle, RefreshCw } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { startMaintenanceJob } from "@/actions/datasets";
import { Button } from "@/components/ui/button";
import { toastResult } from "@/utils/toast";

const JOBS = [
  { type: "duplicate_scan" as const, entity: "observation" as const, icon: Copy, title: "Scan animal records for duplicates", text: "Compares records of the same species by date, observer and distance." },
  { type: "duplicate_scan" as const, entity: "rescue_report" as const, icon: Copy, title: "Scan rescue reports for duplicates", text: "Finds reports of the same animal made by different people." },
  { type: "refresh_stats" as const, icon: RefreshCw, title: "Recount statistics", text: "Recounts records per species and places any unplaced records in their area." },
  { type: "enrich_species" as const, icon: BookOpen, title: "Fill in species information", text: "Looks up names, descriptions and habitat for the 300 most-recorded species without them." },
  { type: "species_photos" as const, icon: ImageIcon, title: "Find species photos", text: "Adds a credited photo to every species without one, from field photos, museum collections and Wikipedia." },
];

export function JobButtons() {
  const [pending, start] = useTransition();
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {JOBS.map((j) => (
        <li key={j.title} className="flex items-start gap-3 rounded-md border border-border p-3">
          <j.icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{j.title}</p>
            <p className="text-xs text-muted-foreground">{j.text}</p>
          </div>
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => toastResult(await startMaintenanceJob(j.type, j.entity)))}>
            Run
          </Button>
        </li>
      ))}
    </ul>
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
