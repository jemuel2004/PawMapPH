import type { ExpressionSpecification, GeoJSONSource, Map as MapLibre, MapGeoJSONFeature, VectorTileSource } from "maplibre-gl";
import { animalAt } from "./animals";
import { addColumns, COLUMN_LAYERS, columnAt, ink, inkNumbers } from "./columns";
import { GROUP, LAYER_COLORS, PIN_FOOT } from "./icons";
import { PLACE_LAYERS, placeId, type PlaceLayer } from "./layers";

const NO_PLACES: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const at = (coords: [number, number] | null, properties = {}): GeoJSON.GeoJSON =>
  coords ? { type: "Feature", geometry: { type: "Point", coordinates: coords }, properties } : NO_PLACES;

const shortCount: ExpressionSpecification = [
  "case",
  [">=", ["get", "count"], 1000],
  ["concat", ["to-string", ["/", ["round", ["/", ["get", "count"], 100]], 10]], "k"],
  ["to-string", ["get", "count"]],
];
export const PLACE_ICONS: Record<PlaceLayer, string> = { services: "pm-icon-service", lostfound: "pm-icon-lost", rescues: "pm-icon-rescue", shelters: "pm-icon-shelter" };
/** The pictures hang from the pin's tip, a few pixels above their lower edge. */
export const PIN_LAYOUT = { "icon-anchor": "bottom" as const, "icon-offset": [0, PIN_FOOT] as [number, number], "icon-allow-overlap": true, "symbol-z-order": "viewport-y" as const };

const SINGLE_RECORDS = "pm-observations-points";
const FLAT_RECORDS = ["pm-observations-clusters", "pm-observations-count"];

/** Adds every layer, empty: records as circles for the flat map and as columns for the 3D one, then the places as pins. */
export function addExploreLayers(map: MapLibre, recordTiles: string) {
  map.addSource("pm-observations", { type: "vector", tiles: [recordTiles], minzoom: 3, maxzoom: 16, attribution: "Records: GBIF.org" });
  const records = { source: "pm-observations", "source-layer": "observations", layout: { visibility: "none" } } as const;
  const several: ExpressionSpecification = [">", ["get", "count"], 1];
  map.addLayer({
    ...records, id: "pm-observations-clusters", type: "circle", filter: several,
    paint: {
      "circle-color": LAYER_COLORS.observations, "circle-radius": ["step", ["get", "count"], 10, 10, 12.5, 100, 15.5, 1000, 19, 5000, 22],
      "circle-opacity": 0.85, "circle-stroke-width": 2, "circle-stroke-color": "#ffffff",
    },
  });
  map.addLayer({
    ...records, id: "pm-observations-count", type: "symbol", filter: several,
    layout: { ...records.layout, "text-field": shortCount, "text-font": ["Noto Sans Bold"], "text-size": 11, "text-allow-overlap": true },
    paint: { "text-color": "#ffffff" },
  });
  const general: ExpressionSpecification = ["==", ["get", "sensitive"], true];
  map.addLayer({
    ...records, id: SINGLE_RECORDS, type: "circle", filter: ["==", ["get", "count"], 1],
    paint: {
      "circle-color": LAYER_COLORS.observations,
      "circle-opacity": ["case", general, 0.25, 0.95],
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 4, 12, 5.5, 16, 7],
      "circle-stroke-width": ["case", general, 2, 1.5],
      "circle-stroke-color": ["case", general, LAYER_COLORS.observations, "#ffffff"],
    },
  });
  addColumns(map);

  // The chosen place: a ring on the ground that shows on light, dark and satellite maps, under a larger pin.
  map.addSource("pm-selected", { type: "geojson", data: NO_PLACES });
  const ring = (id: string, width: number, color: string) =>
    map.addLayer({ id, type: "circle", source: "pm-selected", paint: { "circle-radius": 15, "circle-opacity": 0, "circle-stroke-width": width, "circle-stroke-color": color, "circle-pitch-alignment": "map" } });
  ring("pm-selected-edge", 7, "#ffffff");
  ring("pm-selected-ring", 3.5, "#1d5c4d");

  // One source for all places, so that different kinds in one spot make one group instead of covering each other.
  map.addSource("pm-places", {
    type: "geojson", data: NO_PLACES, cluster: true, clusterRadius: 54, clusterMaxZoom: 13,
    clusterProperties: Object.fromEntries(PLACE_LAYERS.map((layer) => [layer, ["+", ["case", ["==", ["get", "layer"], layer], 1, 0]]])),
  });
  const name: ExpressionSpecification = ["case", ["in", ["get", "layer"], ["literal", ["shelters", "services"]]], ["get", "name"], ""];
  map.addLayer({
    id: "pm-places", type: "symbol", source: "pm-places",
    layout: {
      ...PIN_LAYOUT,
      "icon-image": [
        "case",
        ["has", "point_count"],
        ["concat", GROUP, ...PLACE_LAYERS.flatMap((layer, i) => (i ? [":", ["get", layer]] : [["get", layer]]))],
        ["match", ["get", "layer"], ...Object.entries(PLACE_ICONS).flat(), PLACE_ICONS.services],
      ] as unknown as ExpressionSpecification,
      // Close in, shelters and clinics carry their names wherever there is room.
      "text-field": ["step", ["zoom"], "", 13, name],
      "text-font": ["Noto Sans Bold"], "text-size": 12, "text-anchor": "top", "text-offset": [0, 0.3], "text-max-width": 9, "text-optional": true,
    },
    paint: { "text-color": "#1d1b16", "text-halo-color": "#ffffff", "text-halo-width": 1.6 },
  });
  map.addLayer({ id: "pm-selected-pin", type: "symbol", source: "pm-selected", filter: ["has", "icon"], layout: { ...PIN_LAYOUT, "icon-image": ["get", "icon"], "icon-size": 1.3, "icon-ignore-placement": true } });

  map.addSource("pm-me", { type: "geojson", data: NO_PLACES });
  map.addLayer({ id: "pm-me-halo", type: "circle", source: "pm-me", paint: { "circle-radius": 16, "circle-color": "#2a78d6", "circle-opacity": 0.18 } });
  map.addLayer({ id: "pm-me-dot", type: "circle", source: "pm-me", paint: { "circle-radius": 7, "circle-color": "#2a78d6", "circle-stroke-width": 2.5, "circle-stroke-color": "#ffffff" } });
}

export function inkNames(map: MapLibre, dark: boolean) {
  ink(map, "pm-places", dark, ["#1d1b16", "#f1f4f1"]);
  inkNumbers(map, dark);
}

/** Shows or hides the wildlife records: groups as columns where the map has ground to stand on, as circles on a flat one. */
export function showRecords(map: MapLibre, on: boolean) {
  const raised = Boolean(map.getTerrain());
  const show = (id: string, visible: boolean) => map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  show(SINGLE_RECORDS, on);
  for (const id of FLAT_RECORDS) show(id, on && !raised);
  for (const id of COLUMN_LAYERS) show(id, on && raised);
}

/** Switches the wildlife records to other tiles, such as those of the new filters. */
export function setRecordTiles(map: MapLibre, tiles: string) {
  const source = map.getSource("pm-observations") as VectorTileSource;
  // Read from its definition: `source.tiles` is only there once the source has loaded.
  if (source.serialize().tiles?.[0] !== tiles) source.setTiles([tiles]);
}
/** Shows these places. Each has its layer among its properties. */
export const showPlaces = (map: MapLibre, features: GeoJSON.Feature[]) =>
  (map.getSource("pm-places") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
export const showMe = (map: MapLibre, coords: [number, number] | null) => (map.getSource("pm-me") as GeoJSONSource | undefined)?.setData(at(coords));
/** Rings the chosen place and raises its pin, if it has one. */
export const showSelected = (map: MapLibre, coords: [number, number] | null, icon?: string) =>
  (map.getSource("pm-selected") as GeoJSONSource | undefined)?.setData(at(coords, icon ? { icon } : {}));

/** What can be chosen on the map: a place or a group of them, a wildlife record or a group of those. */
export type Marker = { coords: [number, number] } & (
  | { kind: "place"; layer: PlaceLayer; props: Record<string, unknown> }
  | { kind: "places"; id: number; total: number; counts: Record<PlaceLayer, number> }
  | { kind: "record"; id: string }
  | { kind: "records"; count: number; z?: number; column?: number }
);

/**
 * The markers at a point, the one drawn on top first. A finger often lands beside the marker it
 * means, so with nothing exactly there the closest one within `reach` pixels counts. There is more
 * than one only where places lie on the same spot (the locations of rescue cases are rounded, so
 * several can share one), as no amount of zooming would separate them.
 */
export function markersAt(map: MapLibre, point: { x: number; y: number }, reach: number): Marker[] {
  const coordsOf = (f: MapGeoJSONFeature) => (f.geometry as GeoJSON.Point).coordinates as [number, number];
  const distance = (coords: [number, number], to: { x: number; y: number }) => {
    const p = map.project(coords);
    return Math.hypot(p.x - to.x, p.y - to.y);
  };
  const find = (layers: string[], within: number, { x, y } = point) =>
    map
      .queryRenderedFeatures([[x - within, y - within], [x + within, y + within]], { layers: layers.filter((id) => map.getLayer(id)) })
      .map((f): Marker => {
        const [coords, p] = [coordsOf(f), f.properties];
        if (f.layer.id !== "pm-places") return p.count > 1 ? { kind: "records", count: Number(p.count), coords } : { kind: "record", id: String(p.id), coords };
        if (p.point_count) {
          const counts = Object.fromEntries(PLACE_LAYERS.map((layer) => [layer, Number(p[layer])])) as Record<PlaceLayer, number>;
          return { kind: "places", id: Number(p.cluster_id), total: Number(p.point_count), counts, coords };
        }
        return { kind: "place", layer: p.layer as PlaceLayer, props: p, coords };
      });
  const records = ["pm-observations-clusters", SINGLE_RECORDS];
  const look = (within: number) => {
    const places = find(["pm-places"], within);
    if (places.length) return places;
    const animal = animalAt(map, point, within);
    // With the places whose pins lie under the pin of this one.
    if (animal) return [{ kind: "place" as const, ...animal }, ...find(["pm-places"], 0, map.project(animal.coords))];
    const column = map.getTerrain() ? columnAt(map, point, within) : null;
    if (column) return [{ kind: "records" as const, count: column.count, z: column.z, column: column.id, coords: column.at }];
    return find(records, within);
  };
  let found = look(0);
  if (!found.length && reach) found = look(reach).sort((a, b) => distance(a.coords, point) - distance(b.coords, point));
  const [top, ...others] = found;
  if (!top) return [];
  if (top.kind !== "place") return [top];
  const spot = map.project(top.coords);
  const key = (m: Marker) => m.kind === "place" && `${m.layer}:${placeId(m.layer, m.props)}`;
  const seen = new Set([key(top)]);
  const same = others.filter((m) => m.kind === "place" && distance(m.coords, spot) < 4 && !seen.has(key(m)) && seen.add(key(m)));
  return [top, ...same];
}
