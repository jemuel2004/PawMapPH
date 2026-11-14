"use client";

import { FilterBar, FilterSelect, FilterTabs, ListProvider, PendingRegion } from "@/components/data/list-controls";
import type { ReactNode } from "react";

const PERIOD_TABS = [
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "", label: "12 months" },
  { value: "ytd", label: "This year" },
  { value: "all", label: "All time" },
];

/** Period and region filters; the page re-renders on the server when they change. */
export function AnalyticsFilters({ regions, children }: { regions: { code: string; name: string }[]; children: ReactNode }) {
  return (
    <ListProvider>
      <FilterBar filterKeys={["region"]} className="no-print">
        <FilterTabs name="period" options={PERIOD_TABS} />
        <FilterSelect name="region" label="Region" allLabel="All regions" options={regions.map((r) => ({ value: r.code, label: r.name }))} className="sm:ml-auto" />
      </FilterBar>
      <PendingRegion>{children}</PendingRegion>
    </ListProvider>
  );
}
