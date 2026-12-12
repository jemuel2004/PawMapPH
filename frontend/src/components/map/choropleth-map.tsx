"use client";

import type { Map as MapLibre, MapLayerMouseEvent } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useIsDark } from "@/components/layout/theme";
import { formatNumber } from "@pawmap/shared/format";
import { firstName, keepDrawn, UNDER_LABELS } from "./basemaps";
import { MapCanvas } from "./map-canvas";

// Sequential blue ramp from the validated dataviz palette. The most always stands out most, so on
// the dark map it runs the other way.
const RAMP = ["#cde2fb", "#9ec5f4", "#5598e7", "#256abf", "#104281"];
const COLORS = {
  light: { ramp: RAMP, none: "#e1e0d9", line: "#ffffff" },
  dark: { ramp: [...RAMP].reverse(), none: "#33383a", line: "#0c0c0c" },
};

type Range = { from: number; to: number };

/** Ranges of counts that each hold about as many areas, the lowest first. */
function rangesOf(values: number[]): Range[] {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  const ends = new Set(RAMP.slice(1).map((_, i) => sorted[Math.floor(((i + 1) / RAMP.length) * (sorted.length - 1))]));
  ends.delete(sorted[sorted.length - 1]);
  return [...ends, Infinity].map((to, i, all) => ({ from: i ? all[i - 1] + 1 : 1, to }));
}

function rangeLabel({ from, to }: Range) {
  if (to === Infinity) return `${formatNumber(from)} or more`;
  return from === to ? formatNumber(from) : `${formatNumber(from)}–${formatNumber(to)}`;
}

type Area = { code: string; name: string };

/** Adds the outlines; `onPoint` hears which area the mouse is over, or was tapped. */
function drawAreas(map: MapLibre, shapes: GeoJSON.FeatureCollection, onPoint: (area: Area | null) => void) {
  map.addSource("pm-shapes", { type: "geojson", data: shapes, promoteId: "code" });
  const names = firstName(map);
  map.addLayer({ id: "pm-shapes-fill", type: "fill", source: "pm-shapes", metadata: UNDER_LABELS, paint: { "fill-color": "transparent", "fill-opacity": 0.85 } }, names);
  map.addLayer({
    id: "pm-shapes-line", type: "line", source: "pm-shapes", metadata: UNDER_LABELS,
    paint: { "line-width": ["case", ["boolean", ["feature-state", "hover"], false], 2.5, 0.8] },
  }, names);
  let pointed: string | null = null;
  const point = (area: Area | null) => {
    if (pointed === (area?.code ?? null)) return;
    if (map.getSource("pm-shapes")) {
      if (pointed) map.setFeatureState({ source: "pm-shapes", id: pointed }, { hover: false });
      if (area) map.setFeatureState({ source: "pm-shapes", id: area.code }, { hover: true });
    }
    pointed = area?.code ?? null;
    onPoint(area);
  };
  const over = (e: MapLayerMouseEvent) => {
    const p = e.features?.[0]?.properties;
    if (p) point({ code: String(p.code), name: String(p.name) });
  };
  map.on("mousemove", "pm-shapes-fill", over);
  map.on("click", "pm-shapes-fill", over);
  map.on("mouseleave", "pm-shapes-fill", () => point(null));
}

export type ChoroplethDatum = Area & { value: number };

/** Provinces shaded by a count, with the total of the one pointed at and a legend. */
export function ChoroplethMap({ data, label, level = "province", className = "h-[420px]" }: {
  data: ChoroplethDatum[];
  label: string;
  level?: "province" | "region";
  className?: string;
}) {
  // The map once it has the outlines, why it doesn't have them, or neither while they load.
  const [map, setMap] = useState<MapLibre | null>(null);
  const [failed, setFailed] = useState(false);
  const [area, setArea] = useState<Area | null>(null);
  const ranges = useMemo(() => rangesOf(data.map((d) => d.value)), [data]);
  const colors = useIsDark() ? COLORS.dark : COLORS.light;

  const onReady = useCallback(
    (map: MapLibre) => {
      let open = true;
      fetch(`/api/geo/shapes?level=${level}`, { signal: AbortSignal.timeout(30_000) })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((shapes: GeoJSON.FeatureCollection) => {
          if (!open) return;
          drawAreas(map, shapes, setArea);
          setMap(map);
        })
        .catch(() => open && setFailed(true));
      return () => {
        open = false;
        setMap(null);
        setFailed(false);
      };
    },
    [level],
  );

  useEffect(() => {
    if (!map) return;
    const shades = data.filter((d) => d.value > 0).flatMap((d) => [d.code, colors.ramp[ranges.findIndex((r) => d.value <= r.to)]]);
    return keepDrawn(map, () => {
      map.setPaintProperty("pm-shapes-fill", "fill-color", shades.length ? (["match", ["get", "code"], ...shades, colors.none] as never) : colors.none);
      map.setPaintProperty("pm-shapes-line", "line-color", colors.line);
    });
  }, [map, data, ranges, colors]);

  const total = area && (data.find((d) => d.code === area.code)?.value ?? 0);
  return (
    <div className="relative">
      <MapCanvas className={className} geolocate={false} embedded onReady={onReady} ariaLabel={`Map of ${label} by ${level}`} />
      <div className="pointer-events-none absolute left-3 top-3 max-w-[calc(100%-5rem)] rounded-md border border-border bg-surface/95 px-3 py-2 text-xs shadow-sm" role="status">
        {area ? (
          <>
            <p className="font-medium text-foreground">{area.name}</p>
            <p className="tabular text-muted-foreground"><span className="font-semibold text-foreground">{formatNumber(total)}</span> {label}</p>
          </>
        ) : (
          <p className="text-muted-foreground">
            {failed ? "The outlines couldn't be loaded. Reload the page to try again." : map ? `Choose a ${level} to see its total` : "Loading…"}
          </p>
        )}
      </div>
      <div className="absolute bottom-8 left-3 rounded-md border border-border bg-surface/95 px-3 py-2 text-xs shadow-sm">
        <p className="mb-1 font-medium first-letter:uppercase">{label}</p>
        <ul className="space-y-0.5">
          {[...ranges.map((r, i) => [colors.ramp[i], rangeLabel(r)]), [colors.none, "None"]].map(([color, text]) => (
            <li key={color} className="flex items-center gap-2">
              <span className="size-3 rounded-sm" style={{ background: color }} aria-hidden />
              <span className="tabular text-muted-foreground">{text}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
