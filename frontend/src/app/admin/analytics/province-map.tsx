"use client";

import { useState } from "react";
import type { ChoroplethDatum } from "@/components/map/choropleth-map";
import { LazyChoroplethMap } from "@/components/map/lazy";
import { cn } from "@/utils";

export type ProvinceMetric = { key: string; label: string; unit: string; data: ChoroplethDatum[] };

/** One province map with a switch between metrics, so they share a legend position and zoom. */
export function ProvinceMap({ metrics }: { metrics: ProvinceMetric[] }) {
  const [active, setActive] = useState(metrics[0].key);
  const metric = metrics.find((m) => m.key === active) ?? metrics[0];
  return (
    <div>
      <div role="tablist" aria-label="Map metric" className="mb-3 flex flex-wrap gap-1">
        {metrics.map((m) => (
          <button
            key={m.key}
            role="tab"
            aria-selected={m.key === active}
            onClick={() => setActive(m.key)}
            className={cn(
              "h-8 rounded-md px-3 text-sm transition-colors",
              m.key === active ? "bg-foreground text-background" : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
            )}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-md border border-border">
        <LazyChoroplethMap data={metric.data} label={metric.unit} className="h-[460px]" />
      </div>
    </div>
  );
}
