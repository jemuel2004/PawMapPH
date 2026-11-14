import type { Metadata } from "next";
import { Download } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { requireRole } from "@/services/auth";
import { api } from "@/services/api-client";

export const metadata: Metadata = { title: "Exports" };

const DESCRIPTIONS: Record<string, string> = {
  observations: "All active animal records with taxonomy, area, source and license. Sensitive species coordinates are generalized.",
  species: "Species with names, category, IUCN status and record counts.",
  rescues: "Every rescue report with status, outcome and response time.",
  shelters: "Shelters and rescue groups with capacity and verification status.",
  services: "Veterinary and welfare services with location and source.",
  adoptions: "Completed adoptions with follow-up counts.",
  users: "Accounts with role, status and last sign-in (no passwords).",
  audit: "The most recent 100,000 audit log entries.",
};

export default async function ExportsPage() {
  await requireRole("admin");
  const allowed = await api<{ key: string; title: string }[]>("/api/export");
  const titles = new Map(allowed.map((d) => [d.key, d.title]));
  const keys = Object.keys(DESCRIPTIONS).filter((k) => titles.has(k));
  return (
    <div>
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Downloads stream directly from the database, so even the full records table exports quickly. Filtered exports are also
        available from the Records, Rescue reports and Audit log pages. Every export is recorded in the audit log.
      </p>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        {keys.map((k) => (
          <li key={k} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">{titles.get(k)}</p>
              <p className="text-sm text-muted-foreground">{DESCRIPTIONS[k]}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <a href={`/api/export/${k}`} className={buttonClass("secondary", "sm")}><Download /> CSV</a>
              <a href={`/api/export/${k}?format=xlsx`} className={buttonClass("secondary", "sm")}><Download /> Excel</a>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning-foreground">
        <p className="font-medium">Exact coordinates of sensitive species</p>
        <p className="mt-0.5">
          Only when needed for official conservation work:{" "}
          <a href="/api/export/observations?iucn=threatened&precise=1" className="font-medium underline">download threatened species records with exact coordinates</a>.
          This download is logged with your name.
        </p>
      </div>
    </div>
  );
}
