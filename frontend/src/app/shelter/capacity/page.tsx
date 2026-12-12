import type { Metadata } from "next";
import { BarList, ColumnChart } from "@/components/charts/charts";
import { PageHeader, Panel, ProgressBar, Stat, StatStrip } from "@/components/ui/layout-bits";
import { requireShelterManager } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { CONDITION_LABELS, SHELTER_ANIMAL_TYPES } from "@pawmap/shared/constants";
import { formatRelative } from "@pawmap/shared/format";
import { labelOf, pluralize } from "@/utils";
import { CapacityForm } from "./capacity-form";
import { api } from "@/services/api-client";
import { type ManagedShelter } from "@pawmap/shared/types";

type Capacity = {
  shelter: ManagedShelter;
  byType: { key: string; value: number }[];
  byCondition: { key: string; value: number }[];
  monthly: { label: string; intakes: number; outcomes: number }[];
  stay: { median_days: number | null; longest: number | null; longest_name: string | null };
};

export const metadata: Metadata = { title: "Capacity" };

export default async function CapacityPage() {
  const canEdit = can(await requireShelterManager(), "shelter.edit");
  const { shelter, byType, byCondition, monthly, stay } = await api<Capacity>("/api/shelter/capacity");
  const used = byType.reduce((s, r) => s + r.value, 0);
  const total = shelter.capacity_total;
  const pct = total ? used / Math.max(1, total) : null;

  return (
    <div className="animate-fade-in">
      <PageHeader title="Capacity" description="How full your shelter is. Rescuers see your free spaces and whether you're taking animals." />
      <StatStrip className="mb-6">
        <Stat label="In care" value={used} hint={total != null && `of ${pluralize(total, "space")}`} />
        <Stat label="Free spaces" value={total == null ? "—" : Math.max(0, total - used)} hint={shelter.accepts_intake ? "Accepting new animals" : "Not accepting new animals"} />
        <Stat label="Median stay before adoption" value={stay.median_days == null ? "—" : pluralize(Math.round(stay.median_days), "day")} hint="Adoptions in the last 12 months" />
      </StatStrip>

      <div className="grid gap-6 xl:grid-cols-[22rem_1fr]">
        <div className="space-y-6">
          <Panel title="Spaces">
            {pct != null && (
              <div>
                <ProgressBar value={pct} tone={pct >= 0.95 ? "danger" : pct >= 0.8 ? "warning" : "primary"} label={`${Math.round(pct * 100)}% full`} />
                <p className="mt-1.5 text-sm text-muted-foreground">{Math.round(pct * 100)}% full{shelter.capacity_updated_at ? ` · updated ${formatRelative(shelter.capacity_updated_at)}` : ""}</p>
              </div>
            )}
            {canEdit ? <div className="mt-5 first:mt-0"><CapacityForm total={total} acceptsIntake={shelter.accepts_intake} /></div> : pct == null && <p className="text-sm text-muted-foreground">No capacity has been set yet.</p>}
          </Panel>
          {stay.longest != null && stay.longest > 0 && (
            <Panel title="Longest stay">
              <p className="text-sm"><span className="font-medium">{stay.longest_name}</span> has been with you for {pluralize(stay.longest, "day")}.</p>
            </Panel>
          )}
        </div>
        <div className="space-y-6">
          <ColumnChart
            title="Arrivals and departures"
            description="Intakes compared with adoptions, transfers and other outcomes, last 12 months"
            data={monthly}
            series={[{ key: "intakes", label: "Arrived" }, { key: "outcomes", label: "Left care" }]}
            height={230}
          />
          <div className="grid gap-6 lg:grid-cols-2">
            <BarList title="In care by animal" data={byType.map((r) => ({ label: labelOf(SHELTER_ANIMAL_TYPES, r.key), value: r.value }))} valueLabel="Animals" labelWidth={80} empty="No animals in care" />
            <BarList title="In care by condition" data={byCondition.map((r) => ({ label: labelOf(CONDITION_LABELS, r.key), value: r.value }))} valueLabel="Animals" labelWidth={120} empty="No animals in care" />
          </div>
        </div>
      </div>
    </div>
  );
}
