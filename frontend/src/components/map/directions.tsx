"use client";

import { LngLat, LngLatBounds, type GeoJSONSource, type Map as MapLibre, type MapLayerMouseEvent } from "maplibre-gl";
import { Bike, Car, Eye, Footprints, Navigation, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/layout-bits";
import { useFetched } from "@/hooks/use-fetched";
import { formatDistance } from "@pawmap/shared/format";
import { cn, directionsUrl, streetViewUrl } from "@/utils";
import { keepDrawn } from "./basemaps";
import { coveredEdges, MapPanel } from "./map-panel";

type TravelMode = "driving" | "walking" | "cycling";
type Point = [lng: number, lat: number];
export type RouteTarget = { lng: number; lat: number; name: string };
type Route = { distance: number; duration: number; summary: string; geometry: GeoJSON.LineString };

const MODES: { id: TravelMode; label: string; icon: typeof Car }[] = [
  { id: "driving", label: "Drive", icon: Car },
  { id: "walking", label: "Walk", icon: Footprints },
  { id: "cycling", label: "Cycle", icon: Bike },
];
/** Steps shorter than this (in metres) don't make the route out of date. */
const MOVED = 75;

function travelTime(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const SOURCE = "pm-route";
const LAYERS = ["pm-route-alt", "pm-route-touch", "pm-route-casing", "pm-route-line", "pm-route-ends"];
const isLine: ["==", ["geometry-type"], "LineString"] = ["==", ["geometry-type"], "LineString"];

/** Draws the routes under the markers: the chosen one in blue, alternatives in grey. */
function drawRoutes(map: MapLibre, routes: Route[], selected: number, origin: Point, target: RouteTarget) {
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
  const before = map.getLayer("pm-observations-clusters") ? "pm-observations-clusters" : undefined;
  const line = (id: string, chosen: boolean, color: string, width: number, opacity = 1) =>
    map.addLayer({
      id, type: "line", source: SOURCE, filter: ["all", isLine, chosen ? ["get", "selected"] : ["!", ["get", "selected"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": color, "line-width": width, "line-opacity": opacity },
    }, before);
  line("pm-route-alt", false, "#8794a3", 5, 0.8);
  line("pm-route-touch", false, "#8794a3", 24, 0); // An alternative can be tapped from close by.
  line("pm-route-casing", true, "#ffffff", 9.5);
  line("pm-route-line", true, "#2a78d6", 5.5);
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
 * Directions from the viewer's location: driving, walking or cycling routes from OpenStreetMap
 * with distance and estimated time, alternatives selectable on the map, and Google Maps and
 * Street View as fallbacks.
 */
export function Directions({
  map,
  target,
  origin,
  locationProblem,
  onRequestOrigin,
  onClose,
}: {
  map: MapLibre | null;
  target: RouteTarget;
  /** Where the viewer is now; null until they share it. */
  origin: Point | null;
  locationProblem: string | null;
  onRequestOrigin: () => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<TravelMode>("driving");
  // A route keeps its starting point as the viewer moves, until they ask for a new one.
  const [from, setFrom] = useState(origin);
  if (!from && origin) setFrom(origin);
  const moved = Boolean(from && origin && new LngLat(...from).distanceTo(new LngLat(...origin)) > MOVED);

  const url = from && `/api/routes?from=${from.join(",")}&to=${target.lng},${target.lat}&mode=${mode}`;
  const { data, problem, reload } = useFetched<{ routes: Route[] }>(url);
  const routes = data?.routes;
  // The chosen route belongs to one answer; a new answer starts at the fastest again.
  const [choice, setChoice] = useState<{ url: string | null; i: number }>({ url: null, i: 0 });
  const selected = choice.url === url ? choice.i : 0;

  // Ask for the viewer's position once, when the card opens without one.
  useEffect(() => {
    if (!origin) onRequestOrigin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A grey alternative is chosen by clicking it on the map.
  useEffect(() => {
    if (!map) return;
    const pick = (e: MapLayerMouseEvent) => {
      const i = e.features?.[0]?.properties?.i;
      if (typeof i === "number") setChoice({ url, i });
    };
    const pointer = () => (map.getCanvas().style.cursor = "pointer");
    const reset = () => (map.getCanvas().style.cursor = "");
    map.on("click", "pm-route-touch", pick);
    map.on("mouseenter", "pm-route-touch", pointer);
    map.on("mouseleave", "pm-route-touch", reset);
    return () => {
      map.off("click", "pm-route-touch", pick);
      map.off("mouseenter", "pm-route-touch", pointer);
      map.off("mouseleave", "pm-route-touch", reset);
      reset();
    };
  }, [map, url]);

  useEffect(() => {
    if (map && from && routes) return keepDrawn(map, () => drawRoutes(map, routes, selected, from, target), () => clearRoutes(map));
  }, [map, from, routes, selected, target]);

  // Frame the fastest route in the part of the map the card leaves free.
  useEffect(() => {
    if (!map || !routes?.length) return;
    const bounds = new LngLatBounds();
    for (const c of routes[0].geometry.coordinates) bounds.extend(c as Point);
    map.fitBounds(bounds, { padding: coveredEdges(map), maxZoom: 16, duration: 900 });
  }, [map, routes]);

  return (
    <MapPanel label={`Directions to ${target.name}`} title="Directions" subtitle={`From your location to ${target.name}`} onClose={onClose}>
      <div className="space-y-3">
        <div role="group" aria-label="Travel mode" className="grid grid-cols-3 gap-1 rounded-md bg-surface-muted p-1">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={mode === m.id}
              onClick={() => setMode(m.id)}
              className={cn(
                "flex h-9 items-center justify-center gap-1.5 rounded text-xs transition-colors",
                mode === m.id ? "bg-surface font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <m.icon className="size-4" aria-hidden /> {m.label}
            </button>
          ))}
        </div>
        {moved && origin && (
          <p className="text-xs text-muted-foreground">
            You&apos;ve moved since this route was made.{" "}
            <button type="button" className="font-medium text-primary hover:underline" onClick={() => setFrom(origin)}>Start from here</button>
          </p>
        )}
        {!from ? (
          locationProblem ? (
            <div className="space-y-2 text-sm" role="alert">
              <p className="text-muted-foreground">{locationProblem} Directions start from where you are.</p>
              <Button size="sm" variant="secondary" onClick={onRequestOrigin}><RotateCcw /> Try again</Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground" role="status">Finding your location…</p>
          )
        ) : problem ? (
          <p className="text-sm text-muted-foreground" role="alert">
            {problem} You can still open the route in Google Maps, or{" "}
            <button type="button" className="font-medium text-primary hover:underline" onClick={reload}>try again</button>.
          </p>
        ) : !routes ? (
          <div className="space-y-2" role="status" aria-label="Finding routes">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : (
          <ol className="space-y-1.5" aria-label="Routes">
            {routes.map((r, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => setChoice({ url, i })}
                  aria-pressed={i === selected}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors",
                    i === selected ? "border-info bg-info-soft" : "border-border hover:bg-surface-muted",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">
                      {travelTime(r.duration)}
                      {i === 0 && routes.length > 1 && <span className="ml-2 rounded bg-success-soft px-1.5 py-0.5 text-2xs font-medium text-success-foreground">Fastest</span>}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{r.summary ? `via ${r.summary}` : `Route ${i + 1}`}</span>
                  </span>
                  <span className="tabular shrink-0 text-sm text-muted-foreground">{formatDistance(r.distance)}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
        <div className="flex flex-wrap gap-2">
          <a href={directionsUrl(target.lat, target.lng, mode)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
            <Navigation /> Open in Google Maps
          </a>
          <a href={streetViewUrl(target.lat, target.lng)} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}>
            <Eye /> Street View
          </a>
        </div>
        <p className="text-xs text-subtle-foreground">Estimated times without traffic. Routes from OpenStreetMap.</p>
      </div>
    </MapPanel>
  );
}
