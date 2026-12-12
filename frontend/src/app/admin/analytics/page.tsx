import type { Metadata } from "next";
import Link from "next/link";
import { Info, Printer } from "lucide-react";
import { BarList, ColumnChart, TrendChart } from "@/components/charts/charts";
import { buttonClass } from "@/components/ui/button";
import { PageHeader, Panel, Stat, StatStrip } from "@/components/ui/layout-bits";
import { minutesLabel, PERIODS } from "@pawmap/shared/analytics";
import type { AnalyticsOverview } from "@pawmap/shared/types";
import { requirePermission } from "@/services/auth";
import { can, type Permission } from "@pawmap/shared/permissions";
import { APPLICATION_STATUS_LABELS, BASIS_OF_RECORD_LABELS, RESCUE_ANIMAL_TYPES, RESCUE_OUTCOME_LABELS, RESCUE_SITUATIONS, URGENCY_LABELS } from "@pawmap/shared/constants";
import { formatCompact, formatNumber } from "@pawmap/shared/format";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { buildQuery, labelOf } from "@/utils";
import { AnalyticsFilters } from "./filters";
import { ProvinceMap } from "./province-map";
import { api, qs } from "@/services/api-client";

export const metadata: Metadata = { title: "Analytics" };

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");
const keyed = <T extends string>(rows: { key: string; value: number }[], labels: Record<T, string>, fallback?: string) =>
  rows.map((r) => ({ label: r.key in labels ? labels[r.key as T] : (fallback ?? r.key), value: r.value }));

function SectionHeading({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-3 mt-10 first:mt-0">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("analytics.view");
  const open = (permission: Permission, href: string) => (can(user, permission) ? href : undefined);
  const sp = await searchParams;
  const { period, regions, region, rescue, obs, community } = await api<AnalyticsOverview>(`/api/admin/analytics${qs({ period: getParam(sp, "period"), region: getParam(sp, "region") })}`);
  const t = rescue.totals;
  const closed = t.resolved + t.unable;
  const scope = `${PERIODS[period].toLowerCase()}${region ? `, ${region.name}` : ""}`;
  const urgencyOrder = ["low", "medium", "high", "critical"] as const;
  const urgency = urgencyOrder.map((k) => {
    const row = rescue.urgency.find((u) => u.key === k);
    return { label: URGENCY_LABELS[k], received: row?.received ?? 0, resolved: row?.resolved ?? 0 };
  });
  const apps = Object.fromEntries(community.applications.map((a) => [a.key, a.value])) as Record<string, number>;
  const appsTotal = community.applications.reduce((s, a) => s + a.value, 0);
  const lf = community.lostFound;
  const provinceRescues = [...rescue.provinces].sort((a, b) => b.received - a.received).slice(0, 10);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Analytics"
        description="Rescue operations, animal records and community activity across the Philippines."
        actions={
          <Link href={`/admin/reports${buildQuery({ period: period === "12m" ? null : period, region: region?.code })}`} className={buttonClass("secondary", "md")}>
            <Printer /> Printable report
          </Link>
        }
      />
      <AnalyticsFilters regions={regions}>
        <div className="mb-6 flex gap-3 rounded-lg border border-info/30 bg-info-soft px-4 py-3 text-sm text-info-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            <strong className="font-semibold">Animal records are not rescues.</strong> They are sightings, specimens and survey records from open
            datasets showing where species occur. Rescue figures count only reports handled through PawMap, and a rescue counts as confirmed
            only when the rescuer closed the case with a recorded outcome.
          </p>
        </div>

        <SectionHeading title="Rescue operations" description={`Reports submitted ${scope}. Resolved cases and outcomes are counted by the date the case was closed.`} />
        <StatStrip columns={4}>
          <Stat label="Reports received" value={formatNumber(t.received)} hint={`${t.pending} waiting for review · ${t.open} in progress`} href={open("rescues.view", "/admin/rescues")} />
          <Stat label="Confirmed rescue outcomes" value={formatNumber(t.with_outcome)} hint={`${formatNumber(t.animals_helped)} animals helped`} />
          <Stat label="Resolution rate" value={pct(t.resolved, closed)} hint={`${t.unable} unable to locate`} />
          <Stat label="Median time to resolve" value={t.resolve_hours == null ? "—" : `${t.resolve_hours} h`} hint="From report to closed case" />
          <Stat label="Median review time" value={minutesLabel(t.review_min)} hint="Submitted to approved or rejected" />
          <Stat label="Median rescuer response" value={minutesLabel(t.accept_min)} hint="Assigned to accepted" />
          <Stat label="Rejected" value={formatNumber(t.rejected)} hint="Duplicates, not actionable or out of area" />
          <Stat label="Cancelled by reporter" value={formatNumber(t.cancelled)} />
        </StatStrip>

        <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
          <TrendChart
            title="Reports received and resolved"
            description={`Per ${rescue.trend.length > 20 ? "day" : period === "90d" ? "week" : "month"}`}
            data={rescue.trend}
            series={[{ key: "received", label: "Received" }, { key: "resolved", label: "Resolved" }]}
          />
          <ColumnChart
            title="Urgency"
            description="Received compared with resolved"
            data={urgency}
            series={[{ key: "received", label: "Received" }, { key: "resolved", label: "Resolved" }]}
          />
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <BarList title="Outcomes of resolved cases" data={keyed(rescue.outcomes, RESCUE_OUTCOME_LABELS, "Not recorded")} valueLabel="Cases" labelWidth={170} empty="No cases closed in this period" />
          <BarList title="Animals reported" data={keyed(rescue.animals, RESCUE_ANIMAL_TYPES)} valueLabel="Reports" labelWidth={110} />
          <BarList title="Situation" data={keyed(rescue.situations, RESCUE_SITUATIONS)} valueLabel="Reports" labelWidth={120} />
        </div>

        <SectionHeading title="By province" description="Where rescue reports come from compared with where animal records were made." />
        <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
          <Panel>
            <ProvinceMap
              metrics={[
                { key: "received", label: "Rescue reports", unit: "rescue reports", data: rescue.provinces.map((p) => ({ code: p.code, name: p.name, value: p.received })) },
                { key: "resolved", label: "Resolved rescues", unit: "resolved rescues", data: rescue.provinces.map((p) => ({ code: p.code, name: p.name, value: p.resolved })) },
                { key: "records", label: "Animal records", unit: "animal records", data: obs.provinces.map((p) => ({ code: p.code, name: p.name, value: p.records })) },
              ]}
            />
          </Panel>
          <BarList title="Provinces with the most rescue reports" data={provinceRescues.map((p) => ({ label: p.name, value: p.received }))} valueLabel="Reports" labelWidth={140} empty="No reports in this period" />
        </div>

        <SectionHeading title="Animal records" description={`Observation and specimen records dated ${scope}. Counts reflect survey effort as much as animal numbers.`} />
        <StatStrip columns={5}>
          <Stat label="Records" value={formatCompact(obs.totals.records)} hint={`${formatNumber(obs.totals.undated)} records have no date`} href={open("records.view", "/admin/records")} />
          <Stat label="Taxa recorded" value={formatNumber(obs.totals.species)} href={open("species.view", "/admin/species")} />
          <Stat label="Verified" value={pct(obs.totals.verified, obs.totals.records)} hint={`${formatNumber(obs.totals.verified)} records`} />
          <Stat label="Flagged for checking" value={formatNumber(obs.totals.flagged)} href={open("records.view", "/admin/records?verification=flagged")} />
          <Stat label="Sensitive species" value={formatNumber(obs.totals.sensitive)} hint="Locations generalized on the public map" />
        </StatStrip>
        <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
          <ColumnChart
            title="Records by date observed"
            description={obs.unit === "year" ? "Per year, last 30 years" : `Per ${obs.unit}`}
            data={obs.trend}
            series={[{ key: "records", label: "Records" }]}
            empty="No dated records in this period"
          />
          <BarList title="Basis of record" data={keyed(obs.basis, BASIS_OF_RECORD_LABELS, "Not stated")} valueLabel="Records" labelWidth={140} />
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <BarList title="Records by category" data={obs.categories} valueLabel="Records" labelWidth={150} />
          <BarList title="Most recorded threatened species" description="IUCN Vulnerable, Endangered or Critically Endangered" data={obs.threatened} valueLabel="Records" labelWidth={200} empty="No threatened species recorded in this period" />
        </div>

        <SectionHeading title="Adoption and lost pets" description={`Applications and posts created ${scope}; adoptions counted by adoption date.`} />
        <StatStrip columns={4}>
          <Stat label="Adoption applications" value={formatNumber(appsTotal)} hint={`${apps.approved ?? 0} approved · ${apps.rejected ?? 0} not approved`} href={open("adoptions.view", "/admin/adoptions")} />
          <Stat label="Adoptions completed" value={formatNumber(community.adoption.completed)} hint={`${community.adoption.followups} follow-ups, ${community.adoption.concerns} with concerns`} />
          <Stat label="Shelter intake" value={formatNumber(community.intake.intakes)} hint={`${community.intake.in_care} in care now`} />
          <Stat label="Verified shelter occupancy" value={pct(community.intake.in_care, community.intake.capacity)} hint={`of ${formatNumber(community.intake.capacity)} spaces`} />
          <Stat label="Lost pet posts" value={formatNumber(lf.lost)} href={open("lostfound.view", "/admin/lost-found")} />
          <Stat label="Found animal posts" value={formatNumber(lf.found)} />
          <Stat label="Reunited" value={formatNumber(lf.reunited)} hint={pct(lf.reunited, lf.lost + lf.found) + " of posts"} />
          <Stat label="Median days to reunite" value={lf.median_days == null ? "—" : formatNumber(lf.median_days, 1)} />
        </StatStrip>
        <div className="mt-6">
          <BarList
            title="Adoption applications by status"
            data={(Object.keys(APPLICATION_STATUS_LABELS) as (keyof typeof APPLICATION_STATUS_LABELS)[]).map((k) => ({ label: labelOf(APPLICATION_STATUS_LABELS, k), value: apps[k] ?? 0 })).filter((r) => r.value > 0)}
            valueLabel="Applications"
            labelWidth={160}
            empty="No applications in this period"
          />
        </div>
      </AnalyticsFilters>
    </div>
  );
}
