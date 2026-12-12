import type { ExpressionSpecification, GeoJSONSource, Map as MapLibre, MapGeoJSONFeature, VectorTileSource } from "maplibre-gl";
import { LAYER_COLORS } from "./icons";

/** What the main map can show. Wildlife records come as tiles, the places as one list per layer. */
export type LayerKey = "observations" | "rescues" | "lostfound" | "shelters" | "services";
export type PlaceLayer = Exclude<LayerKey, "observations">;
export const LAYER_KEYS: LayerKey[] = ["observations", "rescues", "lostfound", "shelters", "services"];
export const PLACE_LAYERS: PlaceLayer[] = ["rescues", "lostfound", "shelters", "services"];

export const LAYER_LABELS: Record<LayerKey, string> = {
  observations: "Wildlife records",
  rescues: "Rescue cases",
  lostfound: "Lost and found pets",
  shelters: "Shelters and rescue groups",
  services: "Veterinary services",
};

/** Report statuses grouped the way people think about them. */
export const RESCUE_GROUPS = [
  { id: "waiting", label: "Waiting for help", statuses: ["pending", "approved", "assigned"] },
  { id: "underway", label: "Rescue under way", statuses: ["accepted", "in_progress"] },
  { id: "closed", label: "Resolved", statuses: ["resolved", "unable_to_locate"] },
] as const;

/** Which places of each layer are shown. */
export type Show = { rescues: string[]; lostfound: string[]; verifiedShelters: boolean; verifiedServices: boolean };
export const SHOW_ALL: Show = { rescues: RESCUE_GROUPS.map((g) => g.id), lostfound: ["lost", "found"], verifiedShelters: false, verifiedServices: false };

export function isShown(layer: PlaceLayer, p: Record<string, unknown>, show: Show) {
  if (layer === "rescues") {
    const group = RESCUE_GROUPS.find((g) => (g.statuses as readonly string[]).includes(String(p.status)));
    return !group || show.rescues.includes(group.id);
  }
  if (layer === "lostfound") return show.lostfound.includes(String(p.kind));
  if (layer === "shelters") return !show.verifiedShelters || Boolean(p.verified);
  return !show.verifiedServices || Boolean(p.verified);
}

/** What identifies a place across reloads, so an open card can follow its changes. */
export const placeId = (layer: PlaceLayer, p: Record<string, unknown>) => String(layer === "rescues" ? p.ref : layer === "lostfound" ? p.id : p.slug);

// Each layer has clusters, the number inside them, and single markers.
const PARTS = ["clusters", "count", "points"] as const;
const layerId = (layer: LayerKey, part: (typeof PARTS)[number]) => `pm-${layer}-${part}`;
const CLICKABLE = LAYER_KEYS.flatMap((l) => [layerId(l, "clusters"), layerId(l, "points")]);

const NO_PLACES: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const at = (coords: [number, number] | null, properties = {}): GeoJSON.GeoJSON =>
  coords ? { type: "Feature", geometry: { type: "Point", coordinates: coords }, properties } : NO_PLACES;

const shortCount: ExpressionSpecification = [
  "case",
  [">=", ["get", "count"], 1000],
  ["concat", ["to-string", ["/", ["round", ["/", ["get", "count"], 100]], 10]], "k"],
  ["to-string", ["get", "count"]],
];
const ICONS: Record<PlaceLayer, string> = { services: "pm-icon-service", lostfound: "pm-icon-lost", rescues: "pm-icon-rescue", shelters: "pm-icon-shelter" };

/** Adds every layer, empty and transparent: each fades in with its first data (`revealLayer`). */
export function addExploreLayers(map: MapLibre, recordTiles: string) {
  const fade = { duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 400, delay: 0 };
  type Source = { source: string; "source-layer"?: string };
  const clusters = (layer: LayerKey, source: Source, filter: ExpressionSpecification, radius: ExpressionSpecification, count: ExpressionSpecification) => {
    map.addLayer({
      id: layerId(layer, "clusters"), type: "circle", ...source, filter,
      paint: {
        "circle-color": LAYER_COLORS[layer], "circle-radius": radius, "circle-opacity": 0, "circle-opacity-transition": fade,
        "circle-stroke-width": 2, "circle-stroke-color": "#ffffff", "circle-stroke-opacity": 0, "circle-stroke-opacity-transition": fade,
      },
    });
    map.addLayer({
      id: layerId(layer, "count"), type: "symbol", ...source, filter,
      layout: { "text-field": count, "text-font": ["Noto Sans Bold"], "text-size": 11, "text-allow-overlap": true },
      paint: { "text-color": "#ffffff", "text-opacity": 0, "text-opacity-transition": fade },
    });
  };

  map.addSource("pm-observations", { type: "vector", tiles: [recordTiles], minzoom: 3, maxzoom: 16, attribution: "Records: GBIF.org" });
  const records = { source: "pm-observations", "source-layer": "observations" };
  clusters("observations", records, [">", ["get", "count"], 1], ["step", ["get", "count"], 10, 10, 12.5, 100, 15.5, 1000, 19, 5000, 22], shortCount);
  const general: ExpressionSpecification = ["==", ["get", "sensitive"], true];
  map.addLayer({
    id: layerId("observations", "points"), type: "circle", ...records, filter: ["==", ["get", "count"], 1],
    paint: {
      "circle-color": LAYER_COLORS.observations,
      "circle-opacity": ["case", general, 0.25, 0.9],
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 4, 12, 5.5, 16, 7],
      "circle-stroke-width": ["case", general, 2, 1.5],
      "circle-stroke-color": ["case", general, LAYER_COLORS.observations, "#ffffff"],
    },
  });

  // Drawn in this order, so what matters most when places overlap (a rescue) lies on top.
  for (const layer of ["services", "shelters", "lostfound", "rescues"] as const) {
    const source = { source: `pm-${layer}` };
    map.addSource(source.source, { type: "geojson", data: NO_PLACES, cluster: true, clusterRadius: 56, clusterMaxZoom: 13 });
    clusters(layer, source, ["has", "point_count"], ["step", ["get", "point_count"], 12, 10, 15, 50, 19], ["to-string", ["get", "point_count"]]);
    map.addLayer({
      id: layerId(layer, "points"), type: "symbol", ...source, filter: ["!", ["has", "point_count"]],
      layout: {
        "icon-image": ICONS[layer], "icon-allow-overlap": true,
        // Close in, shelters and clinics carry their names wherever there is room.
        ...(layer === "shelters" || layer === "services"
          ? {
              "text-field": ["step", ["zoom"], "", 13, ["get", "name"]] as ExpressionSpecification,
              "text-font": ["Noto Sans Bold"], "text-size": 12, "text-anchor": "top" as const, "text-offset": [0, 1.2] as [number, number], "text-max-width": 9, "text-optional": true,
            }
          : {}),
      },
      paint: { "icon-opacity": 0, "icon-opacity-transition": fade, "text-color": "#1d1b16", "text-halo-color": "#ffffff", "text-halo-width": 1.6 },
    });
  }

  // The viewer's position, and a ring around the chosen place that shows on light, dark and satellite maps.
  map.addSource("pm-me", { type: "geojson", data: NO_PLACES });
  map.addLayer({ id: "pm-me-halo", type: "circle", source: "pm-me", paint: { "circle-radius": 16, "circle-color": "#2a78d6", "circle-opacity": 0.18 } });
  map.addLayer({ id: "pm-me-dot", type: "circle", source: "pm-me", paint: { "circle-radius": 7, "circle-color": "#2a78d6", "circle-stroke-width": 2.5, "circle-stroke-color": "#ffffff" } });
  map.addSource("pm-selected", { type: "geojson", data: NO_PLACES });
  const ring = (id: string, width: number, color: string) =>
    map.addLayer({ id, type: "circle", source: "pm-selected", paint: { "circle-radius": 18, "circle-opacity": 0, "circle-stroke-width": width, "circle-stroke-color": color } });
  ring("pm-selected-edge", 6, "#ffffff");
  ring("pm-selected-ring", 3, "#1d5c4d");
  // A spot without a marker of its own (a place found by name, a dropped pin) gets a dot inside the ring.
  map.addLayer({
    id: "pm-selected-spot", type: "circle", source: "pm-selected", filter: ["get", "bare"],
    paint: { "circle-radius": 8, "circle-color": "#b8492a", "circle-stroke-width": 2, "circle-stroke-color": "#ffffff" },
  });

  for (const id of CLICKABLE) {
    map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", id, () => (map.getCanvas().style.cursor = ""));
  }
}

export function revealLayer(map: MapLibre, layer: LayerKey) {
  const show = (part: (typeof PARTS)[number], property: Parameters<MapLibre["setPaintProperty"]>[1], value = 1) => {
    if (map.getLayer(layerId(layer, part))) map.setPaintProperty(layerId(layer, part), property, value);
  };
  show("clusters", "circle-opacity", layer === "observations" ? 0.85 : 1);
  show("clusters", "circle-stroke-opacity");
  show("count", "text-opacity");
  if (layer !== "observations") show("points", "icon-opacity");
}

export function showLayers(map: MapLibre, shown: Record<LayerKey, boolean>) {
  for (const layer of LAYER_KEYS) {
    for (const part of PARTS) map.setLayoutProperty(layerId(layer, part), "visibility", shown[layer] ? "visible" : "none");
  }
}

/** Switches the wildlife records to other tiles, such as those of the new filters. */
export function showRecords(map: MapLibre, tiles: string) {
  const source = map.getSource("pm-observations") as VectorTileSource;
  // Read from its definition: `source.tiles` is only there once the source has loaded.
  if (source.serialize().tiles?.[0] !== tiles) source.setTiles([tiles]);
}
export const showPlaces = (map: MapLibre, layer: PlaceLayer, features: GeoJSON.Feature[]) =>
  (map.getSource(`pm-${layer}`) as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
export const showMe = (map: MapLibre, coords: [number, number] | null) => (map.getSource("pm-me") as GeoJSONSource | undefined)?.setData(at(coords));
/** Rings the chosen place. `bare`: nothing is drawn there yet, so it gets a dot too. */
export const showSelected = (map: MapLibre, coords: [number, number] | null, bare = false) =>
  (map.getSource("pm-selected") as GeoJSONSource | undefined)?.setData(at(coords, { bare }));

export type Marker = { layer: LayerKey; cluster: boolean; coords: [number, number]; props: Record<string, unknown> };

/**
 * The markers at a point, the one drawn on top first. A finger often lands beside the marker it
 * means, so with nothing exactly there the closest one within `reach` pixels counts. There is more
 * than one only where places lie on the same spot (the locations of rescue cases are rounded, so
 * several can share one), as no amount of zooming would separate them.
 */
export function markersAt(map: MapLibre, point: { x: number; y: number }, reach: number): Marker[] {
  const layers = CLICKABLE.filter((id) => map.getLayer(id));
  const coordsOf = (f: MapGeoJSONFeature) => (f.geometry as GeoJSON.Point).coordinates as [number, number];
  const distance = (coords: [number, number], to: { x: number; y: number }) => {
    const p = map.project(coords);
    return Math.hypot(p.x - to.x, p.y - to.y);
  };
  let found = map.queryRenderedFeatures([point.x, point.y], { layers });
  if (!found.length) {
    found = map.queryRenderedFeatures([[point.x - reach, point.y - reach], [point.x + reach, point.y + reach]], { layers });
    found.sort((a, b) => distance(coordsOf(a), point) - distance(coordsOf(b), point));
  }
  const [top, ...others] = found.map((f): Marker => {
    const [, layer, part] = f.layer.id.split("-") as [string, LayerKey, string];
    return { layer, cluster: part === "clusters", coords: coordsOf(f), props: f.properties };
  });
  if (!top) return [];
  const isPlace = (m: Marker) => m.layer !== "observations" && !m.cluster;
  if (!isPlace(top)) return [top];
  const spot = map.project(top.coords);
  const key = (m: Marker) => `${m.layer}:${placeId(m.layer as PlaceLayer, m.props)}`;
  const seen = new Set([key(top)]);
  const same = others.filter((m) => isPlace(m) && distance(m.coords, spot) < 4 && !seen.has(key(m)) && seen.add(key(m)));
  return [top, ...same];
}
