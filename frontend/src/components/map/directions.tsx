"use client";

import { LngLatBounds, type GeoJSONSource, type Map as MapLibre, type MapLayerMouseEvent } from "maplibre-gl";
import { Bike, Car, Eye, Footprints, Navigation, RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/layout-bits";
import { cn, directionsUrl, streetViewUrl } from "@/utils";

export type TravelMode = "driving" | "walking" | "cycling";
export type RouteTarget = { lng: number; lat: number; name: string };
type Route = { distance: number; duration: number; summary: string; geometry: GeoJSON.LineString };

const MODES: { id: TravelMode; label: string; icon: typeof Car }[] = [
  { id: "driving", label: "Drive", icon: Car },
  { id: "walking", label: "Walk", icon: Footprints },
  { id: "cycling", label: "Cycle", icon: Bike },
];

export function formatDuration(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function formatDistance(meters: number) {
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} km`;
}

const SOURCE = "pm-route";
const LAYERS = ["pm-route-alt", "pm-route-casing", "pm-route-line", "pm-route-ends"];
const isLine: ["==", ["geometry-type"], "LineString"] = ["==", ["geometry-type"], "LineString"];

/** Draws the routes under the markers: the chosen one in blue, alternatives in grey. */
function drawRoutes(map: MapLibre, routes: Route[], selected: number, origin: [number, number], target: RouteTarget) {
  const data: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [
      ...routes.map((r, i) => ({ type: "Feature" as const, geometry: r.geometry, properties: { i, selected: i === selected } })),
      { type: "Feature", geometry: { type: "Point", coordinates: origin }, properties: { end: "start" } },
      { type: "Feature", geometry: { type: "Point", coordinates: [target.lng, target.lat] }, properties: { end: "finish" } },
    ],
  };
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
  if (source) return source.setData(data);
  map.addSource(SOURCE, { type: "geojson", data });
  const before = map.getLayer("pm-obs-clusters") ? "pm-obs-clusters" : undefined;
  const lineLayout = { "line-cap": "round" as const, "line-join": "round" as const };
  map.addLayer({ id: "pm-route-alt", type: "line", source: SOURCE, filter: ["all", isLine, ["!", ["get", "selected"]]], layout: lineLayout, paint: { "line-color": "#8794a3", "line-width": 5, "line-opacity": 0.8 } }, before);
  map.addLayer({ id: "pm-route-casing", type: "line", source: SOURCE, filter: ["all", isLine, ["get", "selected"]], layout: lineLayout, paint: { "line-color": "#ffffff", "line-width": 9.5 } }, before);
  map.addLayer({ id: "pm-route-line", type: "line", source: SOURCE, filter: ["all", isLine, ["get", "selected"]], layout: lineLayout, paint: { "line-color": "#2a78d6", "line-width": 5.5 } }, before);
  map.addLayer({
    id: "pm-route-ends",
    type: "circle",
    source: SOURCE,
    filter: ["==", ["geometry-type"], "Point"],
    paint: { "circle-radius": 6.5, "circle-color": ["match", ["get", "end"], "start", "#2a78d6", "#eb6834"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5 },
  });
}

function clearRoutes(map: MapLibre) {
  for (const id of LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SOURCE)) map.removeSource(SOURCE);
}

/**
 * In-app directions from the viewer's location: driving, walking or cycling
 * routes from OpenStreetMap with distance and estimated time, alternatives
 * selectable on the map, and Google Maps and Street View as fallbacks.
 */
export function Directions({
  map,
  target,
  origin,
  locating,
  locationProblem,
  onRequestOrigin,
  onClose,
}: {
  map: MapLibre | null;
  target: RouteTarget;
  origin: [number, number] | null;
  locating: boolean;
  locationProblem: string | null;
  onRequestOrigin: () => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<TravelMode>("driving");
  const [selected, setSelected] = useState(0);
  const key = origin ? `${mode}|${origin.join(",")}|${target.lng},${target.lat}` : null;
  const [result, setResult] = useState<{ key: string; routes?: Route[]; error?: string } | null>(null);
  const current = result && result.key === key ? result : null;

  // Ask for the viewer's position once, when the panel opens without one.
  useEffect(() => {
    if (!origin) onRequestOrigin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!key || !origin) return;
    let alive = true;
    fetch(`/api/routes?from=${origin[0]},${origin[1]}&to=${target.lng},${target.lat}&mode=${mode}`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error ?? "Directions aren't available right now.");
        return data as { routes: Route[] };
      })
      .then((data) => {
        if (!alive) return;
        setSelected(0);
        setResult({ key, routes: data.routes });
      })
      .catch((err: Error) => alive && setResult({ key, error: err.message }));
    return () => {
      alive = false;
    };
  }, [key, origin, target.lng, target.lat, mode]);

  // Draw the routes and frame the chosen one.
  useEffect(() => {
    if (!map || !origin || !current?.routes) return;
    drawRoutes(map, current.routes, selected, origin, target);
  }, [map, origin, current, selected, target]);

  useEffect(() => {
    if (!map || !current?.routes?.length) return;
    const bounds = new LngLatBounds();
    for (const c of current.routes[0].geometry.coordinates) bounds.extend(c as [number, number]);
    const wide = window.matchMedia("(min-width: 640px)").matches;
    map.fitBounds(bounds, { padding: wide ? { top: 80, right: 70, bottom: 70, left: 410 } : { top: 80, right: 40, bottom: 340, left: 40 }, maxZoom: 16, duration: 900 });
  }, [map, current]);

  // Clicking a grey alternative on the map selects it.
  useEffect(() => {
    if (!map) return;
    const pick = (e: MapLayerMouseEvent) => {
      const i = e.features?.[0]?.properties?.i;
      if (typeof i === "number") setSelected(i);
    };
    const pointer = () => (map.getCanvas().style.cursor = "pointer");
    const reset = () => (map.getCanvas().style.cursor = "");
    map.on("click", "pm-route-alt", pick);
    map.on("mouseenter", "pm-route-alt", pointer);
    map.on("mouseleave", "pm-route-alt", reset);
    return () => {
      map.off("click", "pm-route-alt", pick);
      map.off("mouseenter", "pm-route-alt", pointer);
      map.off("mouseleave", "pm-route-alt", reset);
      clearRoutes(map);
    };
  }, [map]);

  const body = !origin ? (
    locationProblem ? (
      <div className="space-y-2 text-sm">
        <p className="text-muted-foreground">{locationProblem} Directions start from where you are.</p>
        <Button size="sm" variant="secondary" onClick={onRequestOrigin}><RotateCcw /> Try again</Button>
      </div>
    ) : (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
        <span className={cn("size-2 rounded-full bg-info", locating && "animate-shimmer")} /> Finding your location…
      </p>
    )
  ) : !current ? (
    <div className="space-y-2" aria-busy>
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  ) : current.error ? (
    <p className="text-sm text-muted-foreground" role="alert">{current.error} You can still open the route in Google Maps.</p>
  ) : (
    <ol className="space-y-1.5" aria-label="Routes">
      {current.routes!.map((r, i) => (
        <li key={i}>
          <button
            type="button"
            onClick={() => setSelected(i)}
            aria-pressed={i === selected}
            className={cn(
              "flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors",
              i === selected ? "border-info bg-info-soft" : "border-border hover:bg-surface-muted",
            )}
          >
            <span className="min-w-0">
              <span className="block text-sm font-semibold">
                {formatDuration(r.duration)}
                {i === 0 && <span className="ml-2 rounded bg-success-soft px-1.5 py-0.5 text-2xs font-medium text-success-foreground">Fastest</span>}
              </span>
              <span className="block truncate text-xs text-muted-foreground">{r.summary ? `via ${r.summary}` : "Route " + (i + 1)}</span>
            </span>
            <span className="tabular shrink-0 text-sm text-muted-foreground">{formatDistance(r.distance)}</span>
          </button>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="max-h-[60dvh] animate-fade-up overflow-y-auto rounded-xl border border-border bg-surface shadow-lg" role="dialog" aria-label={`Directions to ${target.name}`}>
      <div className="sticky top-0 z-10 flex items-start justify-between gap-2 border-b border-border bg-surface px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold leading-snug">Directions</h3>
          <p className="truncate text-xs text-muted-foreground">From your location to {target.name}</p>
        </div>
        <button onClick={onClose} className="-mr-1 rounded-md p-1 text-subtle-foreground hover:bg-surface-muted hover:text-foreground" aria-label="Close directions">
          <X className="size-4" />
        </button>
      </div>
      <div className="space-y-3 px-4 py-3">
        <div role="radiogroup" aria-label="Travel mode" className="grid grid-cols-3 gap-1 rounded-md bg-surface-muted p-1">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={mode === m.id}
              onClick={() => setMode(m.id)}
              className={cn(
                "flex h-8 items-center justify-center gap-1.5 rounded text-xs transition-colors",
                mode === m.id ? "bg-surface font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <m.icon className="size-3.5" aria-hidden /> {m.label}
            </button>
          ))}
        </div>
        {body}
        <p className="text-xs text-subtle-foreground">Estimated times without traffic. Routes from OpenStreetMap.</p>
        <div className="flex flex-wrap gap-2">
          <a href={directionsUrl(target.lat, target.lng, mode)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
            <Navigation /> Open in Google Maps
          </a>
          <a href={streetViewUrl(target.lat, target.lng)} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}>
            <Eye /> Street View
          </a>
        </div>
      </div>
    </div>
  );
}
