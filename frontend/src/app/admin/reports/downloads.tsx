import { Download } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { buildQuery } from "@/utils";

export type Dataset = { key: string; title: string };

const DESCRIPTIONS: Record<string, string> = {
  observations: "Every active record with its taxonomy, area, source and license.",
  species: "Names, category, IUCN status and record counts.",
  rescues: "Status, outcome and response time of each report.",
  shelters: "Capacity and verification status.",
  services: "Veterinary and welfare services, with location and source.",
  adoptions: "Completed adoptions with follow-up counts.",
  users: "Accounts with role, status and last sign-in. No passwords.",
  audit: "The most recent 100,000 entries.",
};

/** Every table this person may download. `rescuesFrom` limits rescue reports to the period on screen. */
export function Downloads({ datasets, rescuesFrom, exactLocations }: { datasets: Dataset[]; rescuesFrom?: string; exactLocations: boolean }) {
  return (
    <section className="no-print rounded-xl border border-border bg-surface shadow-xs" aria-labelledby="downloads">
      <div className="border-b border-border px-4 py-3.5 sm:px-5">
        <h2 id="downloads" className="text-base font-semibold">Download data</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">Each download is recorded in the audit log.</p>
      </div>
      <ul className="divide-y divide-border">
        {datasets.map(({ key, title }) => {
          const filters = { from: key === "rescues" ? rescuesFrom : undefined };
          return (
            <li key={key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 px-4 py-3.5 sm:px-5">
              <div className="min-w-0 flex-[1_1_14rem]">
                <h3 className="text-sm font-medium">{title}{filters.from && " in this period"}</h3>
                {DESCRIPTIONS[key] && <p className="mt-0.5 text-xs text-muted-foreground">{DESCRIPTIONS[key]}</p>}
              </div>
              <div className="flex gap-2">
                <a className={buttonClass("secondary", "sm")} href={`/api/export/${key}${buildQuery(filters)}`} aria-label={`${title} as CSV`}><Download /> CSV</a>
                <a className={buttonClass("secondary", "sm")} href={`/api/export/${key}${buildQuery({ ...filters, format: "xlsx" })}`} aria-label={`${title} as an Excel file`}><Download /> Excel</a>
              </div>
            </li>
          );
        })}
      </ul>
      {datasets.some((d) => d.key === "observations") && (
        <p className="border-t border-border px-4 py-3.5 text-xs text-muted-foreground sm:px-5">
          Locations of sensitive species are approximate in these files.
          {exactLocations && (
            <>
              {" "}For official conservation work only:{" "}
              <a href="/api/export/observations?iucn=threatened&precise=1" className="font-medium text-primary hover:underline">threatened species with exact coordinates</a>.
            </>
          )}
        </p>
      )}
    </section>
  );
}
