import type { ReactNode } from "react";
import { minutesLabel, periodRange, PERIODS } from "@pawmap/shared/analytics";
import {
  APPLICATION_STATUS_LABELS, BASIS_OF_RECORD_LABELS, RESCUE_ANIMAL_TYPES, RESCUE_OUTCOME_LABELS, URGENCY_LABELS,
} from "@pawmap/shared/constants";
import { formatDate, formatDateTime, formatNumber } from "@pawmap/shared/format";
import type { AnalyticsOverview } from "@pawmap/shared/types";
import { labelOf } from "@/utils";

const pct = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : "—");

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid-page mt-8 first:mt-0">
      <h2 className="border-b-2 border-foreground pb-1 text-base font-semibold">{title}</h2>
      {note && <p className="mt-1.5 text-xs text-muted-foreground">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Figures({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-8 sm:grid-cols-4 print:grid-cols-4">
      {rows.map(([label, value]) => (
        <div key={label} className="border-b border-border py-2">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="tabular text-lg font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SimpleTable({ head, rows, total }: { head: string[]; rows: (string | number)[][]; total?: (string | number)[] }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">No data for this period.</p>;
  return (
    <table className="w-full self-start border-collapse text-sm">
      <thead>
        <tr className="border-b border-border text-left text-xs text-muted-foreground">
          {head.map((h, i) => <th key={h} className={i ? "py-1.5 pl-3 text-right font-medium" : "py-1.5 font-medium"}>{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri} className="border-b border-border/70">
            {r.map((c, i) => <td key={i} className={i ? "tabular py-1.5 pl-3 text-right" : "py-1.5"}>{typeof c === "number" ? formatNumber(c) : c}</td>)}
          </tr>
        ))}
      </tbody>
      {total && (
        <tfoot>
          <tr className="font-semibold">
            {total.map((c, i) => <td key={i} className={i ? "tabular py-1.5 pl-3 text-right" : "py-1.5"}>{typeof c === "number" ? formatNumber(c) : c}</td>)}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

/** The printable summary for a period: the same figures as Analytics, as tables on paper. */
export function Summary({ overview, siteName, author }: { overview: AnalyticsOverview; siteName: string; author: string }) {
  const { period, region, rescue, obs, community } = overview;
  const t = rescue.totals;
  const { from } = periodRange(period);
  const generated = new Date();
  const provinces = [...rescue.provinces].sort((a, b) => b.received - a.received).slice(0, 15);
  const obsProvinces = [...obs.provinces].sort((a, b) => b.records - a.records).slice(0, 15);
  const apps = community.applications;
  const sum = (rows: { value: number }[]) => rows.reduce((s, r) => s + r.value, 0);

  return (
    <article className="rounded-xl border border-border bg-surface px-6 py-6 sm:px-10 sm:py-8 print:border-0 print:p-0">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{siteName}</p>
          <h1 className="mt-1 text-xl font-semibold">Animal rescue and records summary</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {PERIODS[period]}{from ? ` (${formatDate(from)} to ${formatDate(generated)})` : ""} · {region ? region.name : "All regions"}
          </p>
        </div>
        <p className="text-xs text-muted-foreground sm:text-right">Generated {formatDateTime(generated)}<br />by {author}</p>
      </header>

      <Section title="1. Rescue operations" note="Reports received are counted by submission date. Resolved cases and outcomes are counted by the date the case was closed.">
        <Figures rows={[
          ["Reports received", formatNumber(t.received)],
          ["Confirmed rescue outcomes", formatNumber(t.with_outcome)],
          ["Animals helped", formatNumber(t.animals_helped)],
          ["Unable to locate", formatNumber(t.unable)],
          ["Still open", formatNumber(t.open)],
          ["Awaiting review", formatNumber(t.pending)],
          ["Rejected", formatNumber(t.rejected)],
          ["Cancelled", formatNumber(t.cancelled)],
          ["Resolution rate", pct(t.resolved, t.resolved + t.unable)],
          ["Median review time", minutesLabel(t.review_min)],
          ["Median rescuer response", minutesLabel(t.accept_min)],
          ["Median time to resolve", t.resolve_hours == null ? "—" : `${t.resolve_hours} h`],
        ]} />
        <div className="mt-6 grid gap-8 md:grid-cols-2 print:grid-cols-2">
          <SimpleTable head={["Outcome", "Cases", "Share"]} rows={rescue.outcomes.map((o) => [o.key === "unrecorded" ? "Not recorded" : labelOf(RESCUE_OUTCOME_LABELS, o.key), o.value, pct(o.value, sum(rescue.outcomes))])} total={["Total", sum(rescue.outcomes), ""]} />
          <SimpleTable
            head={["Urgency", "Received", "Resolved"]}
            rows={(["critical", "high", "medium", "low"] as const).map((k) => { const u = rescue.urgency.find((x) => x.key === k); return [URGENCY_LABELS[k], u?.received ?? 0, u?.resolved ?? 0]; })}
          />
        </div>
        <div className="mt-6 grid gap-8 md:grid-cols-2 print:grid-cols-2">
          <SimpleTable head={["Animal", "Reports"]} rows={rescue.animals.map((a) => [labelOf(RESCUE_ANIMAL_TYPES, a.key), a.value])} />
          <SimpleTable head={["Province", "Received", "Resolved"]} rows={provinces.map((p) => [p.name, p.received, p.resolved])} />
        </div>
      </Section>

      <Section title="2. Animal records" note="Sightings, specimens and survey records from open datasets and contributors, counted by observation date. These show where species occur and are not rescue events.">
        <Figures rows={[
          ["Records", formatNumber(obs.totals.records)],
          ["Taxa recorded", formatNumber(obs.totals.species)],
          ["Verified", `${formatNumber(obs.totals.verified)} (${pct(obs.totals.verified, obs.totals.records)})`],
          ["Flagged", formatNumber(obs.totals.flagged)],
          ["Sensitive species records", formatNumber(obs.totals.sensitive)],
          ["Data sources", formatNumber(obs.totals.sources)],
          ["Undated records (not in totals)", formatNumber(obs.totals.undated)],
        ]} />
        <div className="mt-6 grid gap-8 md:grid-cols-2 print:grid-cols-2">
          <SimpleTable head={["Category", "Records"]} rows={obs.categories.map((c) => [c.label, c.value])} />
          <SimpleTable head={["Province", "Records"]} rows={obsProvinces.map((p) => [p.name, p.records])} />
        </div>
        <div className="mt-6 grid gap-8 md:grid-cols-2 print:grid-cols-2">
          <SimpleTable head={["Threatened species", "Records"]} rows={obs.threatened.map((s) => [s.label, s.value])} />
          <SimpleTable head={["Basis of record", "Records"]} rows={obs.basis.map((b) => [BASIS_OF_RECORD_LABELS[b.key] ?? "Not stated", b.value])} />
        </div>
      </Section>

      <Section title="3. Adoption, shelters and lost pets">
        <Figures rows={[
          ["Adoption applications", formatNumber(sum(apps))],
          ["Adoptions completed", formatNumber(community.adoption.completed)],
          ["Follow-up visits", formatNumber(community.adoption.followups)],
          ["Follow-ups with concerns", formatNumber(community.adoption.concerns)],
          ["Shelter intake", formatNumber(community.intake.intakes)],
          ["Animals in care now", formatNumber(community.intake.in_care)],
          ["Lost pet posts", formatNumber(community.lostFound.lost)],
          ["Found animal posts", formatNumber(community.lostFound.found)],
          ["Reunited", formatNumber(community.lostFound.reunited)],
          ["Median days to reunite", community.lostFound.median_days == null ? "—" : formatNumber(community.lostFound.median_days, 1)],
        ]} />
        <div className="mt-6 max-w-md">
          <SimpleTable head={["Application status", "Applications"]} rows={Object.keys(APPLICATION_STATUS_LABELS).flatMap((k) => { const a = apps.find((x) => x.key === k); return a ? [[labelOf(APPLICATION_STATUS_LABELS, k), a.value]] : []; })} total={["Total", sum(apps)]} />
        </div>
      </Section>

      <footer className="mt-10 border-t border-border pt-3 text-xs text-muted-foreground">
        Animal record data © the original contributors, shared through GBIF and other sources under their stated licenses. Locations of sensitive species are generalized in public views.
        Personal details of reporters and adopters are not included in this report.
      </footer>
    </article>
  );
}
