"use client";

import { useState } from "react";
import type { ChoroplethDatum } from "@/components/map/choropleth-map";
import { LazyChoroplethMap } from "@/components/map/lazy";
import { Segmented } from "@/components/ui/segmented";

export type ProvinceMetric = { key: string; label: string; unit: string; data: ChoroplethDatum[] };

/** One province map with a switch between metrics, so they share a legend position and zoom. */
export function ProvinceMap({ metrics }: { metrics: ProvinceMetric[] }) {
  const [active, setActive] = useState(metrics[0].key);
  const metric = metrics.find((m) => m.key === active) ?? metrics[0];
  return (
    <div>
      <Segmented label="Show on the map" className="mb-3" value={active} options={metrics.map((m) => ({ value: m.key, label: m.label }))} onChange={setActive} />
      <div className="overflow-hidden rounded-md border border-border">
        <LazyChoroplethMap data={metric.data} label={metric.unit} className="h-[460px]" />
      </div>
    </div>
  );
}
