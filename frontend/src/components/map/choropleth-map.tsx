"use client";

import type { Map as MapLibre, MapLayerMouseEvent } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapCanvas } from "./map-canvas";

// Sequential blue ramp from the validated dataviz palette (light -> dark).
const RAMP = ["#cde2fb", "#9ec5f4", "#5598e7", "#256abf", "#104281"];

function quantileBreaks(values: number[], bins = RAMP.length) {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!sorted.length) return [1];
  const breaks: number[] = [];
  for (let i = 1; i < bins; i++) breaks.push(sorted[Math.floor((i / bins) * (sorted.length - 1))]);
  return [...new Set(breaks)];
}

export type ChoroplethDatum = { code: string; name: string; value: number };

/** Provinces shaded by a count, with hover readout and legend. */
export function ChoroplethMap({ data, label, level = "province", className = "h-[420px]" }: {
  data: ChoroplethDatum[];
  label: string;
  level?: "province" | "region";
  className?: string;
}) {
  const mapRef = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<{ name: string; value: number } | null>(null);
  const breaks = useMemo(() => quantileBreaks(data.map((d) => d.value)), [data]);
  const byCode = useMemo(() => new Map(data.map((d) => [d.code, d])), [data]);
  // The hover handler is registered once, so it reads the latest values through a ref.
  const byCodeRef = useRef(byCode);
  useEffect(() => {
    byCodeRef.current = byCode;
  }, [byCode]);

  const onReady = useCallback(
    async (map: MapLibre) => {
      mapRef.current = map;
      const res = await fetch(`/api/geo/shapes?level=${level}`);
      const shapes = await res.json();
      map.addSource("pm-shapes", { type: "geojson", data: shapes, promoteId: "code" });
      map.addLayer({ id: "pm-shapes-fill", type: "fill", source: "pm-shapes", paint: { "fill-color": "#e1e0d9", "fill-opacity": 0.85 } });
      map.addLayer({
        id: "pm-shapes-line", type: "line", source: "pm-shapes",
        paint: { "line-color": "#ffffff", "line-width": ["case", ["boolean", ["feature-state", "hover"], false], 2.5, 0.8] },
      });
      let hovered: string | null = null;
      map.on("mousemove", "pm-shapes-fill", (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        const code = String(f.properties.code);
        if (hovered && hovered !== code) map.setFeatureState({ source: "pm-shapes", id: hovered }, { hover: false });
        hovered = code;
        map.setFeatureState({ source: "pm-shapes", id: code }, { hover: true });
        map.getCanvas().style.cursor = "pointer";
        setHover({ name: String(f.properties.name), value: byCodeRef.current.get(code)?.value ?? 0 });
      });
      map.on("mouseleave", "pm-shapes-fill", () => {
        if (hovered) map.setFeatureState({ source: "pm-shapes", id: hovered }, { hover: false });
        hovered = null;
        map.getCanvas().style.cursor = "";
        setHover(null);
      });
      setReady(true);
    },
    [level],
  );

  // Paint values whenever data changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const match: (string | number)[] = [];
    for (const d of data) {
      const idx = breaks.findIndex((b) => d.value <= b);
      match.push(d.code, d.value <= 0 ? "#e1e0d9" : RAMP[idx === -1 ? RAMP.length - 1 : idx]);
    }
    map.setPaintProperty(
      "pm-shapes-fill",
      "fill-color",
      match.length ? (["match", ["get", "code"], ...match, "#e1e0d9"] as never) : "#e1e0d9",
    );
  }, [ready, data, breaks]);

  const legend = [0, ...breaks];
  return (
    <div className="relative">
      <MapCanvas className={className} geolocate={false} onReady={onReady} ariaLabel={`Map of ${label} by ${level}`} />
      <div className="pointer-events-none absolute left-3 top-3 rounded-md border border-border bg-surface/95 px-3 py-2 text-xs shadow-sm">
        {hover ? (
          <>
            <p className="font-medium text-foreground">{hover.name}</p>
            <p className="tabular text-muted-foreground"><span className="font-semibold text-foreground">{hover.value.toLocaleString()}</span> {label}</p>
          </>
        ) : (
          <p className="text-muted-foreground">Hover over a {level} to see its total</p>
        )}
      </div>
      <div className="absolute bottom-8 left-3 rounded-md border border-border bg-surface/95 px-3 py-2 text-xs shadow-sm">
        <p className="mb-1 font-medium">{label}</p>
        <ul className="space-y-0.5">
          {RAMP.slice(0, legend.length).map((color, i) => (
            <li key={color} className="flex items-center gap-2">
              <span className="size-3 rounded-sm" style={{ background: color }} aria-hidden />
              <span className="tabular text-muted-foreground">
                {i === legend.length - 1 ? `${(legend[i] + 1).toLocaleString()}+` : `${(i === 0 ? 1 : legend[i] + 1).toLocaleString()}–${legend[i + 1].toLocaleString()}`}
              </span>
            </li>
          ))}
          <li className="flex items-center gap-2">
            <span className="size-3 rounded-sm" style={{ background: "#e1e0d9" }} aria-hidden />
            <span className="text-muted-foreground">No records</span>
          </li>
        </ul>
      </div>
    </div>
  );
}
