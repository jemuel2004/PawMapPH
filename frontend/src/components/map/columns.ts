import type { GeoJSONSource, Map as MapLibre } from "maplibre-gl";
import { firstName, UNDER_LABELS } from "./basemaps";
import { LAYER_COLORS } from "./icons";
import { calm } from "./view-3d";

/*
 * Wildlife records on the 3D map: a glass column for every group, taller the more records it stands
 * for, with their number on top. The tiles only have the middle of each group, so the columns are
 * raised here from the tiles in view, again whenever those change.
 */

const TILES = "pm-observations";
const COLUMNS = "pm-columns";
export const COLUMN_LAYERS = ["pm-columns-shade", "pm-columns-glass", "pm-columns-top", "pm-columns-count"];

/** `z` is the zoom level of the tile that made the group: far away in a tilted view that is a lower one than the map's. */
type Column = { id: number; at: [number, number]; count: number; z: number; radius: number; height: number };

/** What stands on each map now. Columns keep their number as long as they stand, so only new ones rise. */
const standing = new WeakMap<MapLibre, Map<string, Column>>();
let numbers = 0;

const EARTH = 40_075_016.7;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** A column's size in pixels where its zoom level begins. From there it grows with the land until the next level's columns take over. */
function size(count: number) {
  const digits = Math.log10(count);
  return { radius: 4 + digits * 1.25, height: 6 + 3.9 * digits ** 1.7 };
}

function hexagon([lng, lat]: [number, number], radius: number) {
  const east = radius / (111_320 * Math.cos(radians(lat)));
  const north = radius / 110_574;
  return Array.from({ length: 7 }, (_, i) => [lng + east * Math.cos((i * Math.PI) / 3 + 0.26), lat + north * Math.sin((i * Math.PI) / 3 + 0.26)]);
}

const short = (count: number) => (count >= 1000 ? `${Math.round(count / 100) / 10}k` : String(count));

export function addColumns(map: MapLibre) {
  map.addSource(COLUMNS, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const source = { source: COLUMNS };
  // The names of places stay readable in front of the glass.
  const names = firstName(map);
  // New columns start low and rise (`rise`); one under the mouse lights up.
  const height = ["*", ["get", "height"], ["-", 1, ["coalesce", ["feature-state", "low"], 0]]];
  const pointed = ["boolean", ["feature-state", "pointed"], false];
  map.addLayer({
    id: "pm-columns-shade", type: "circle", ...source, metadata: UNDER_LABELS, filter: ["==", ["geometry-type"], "Point"],
    paint: { "circle-color": LAYER_COLORS.observations, "circle-radius": 17, "circle-blur": 0.9, "circle-opacity": 0.4, "circle-pitch-alignment": "map" },
  }, names);
  map.addLayer({
    id: "pm-columns-glass", type: "fill-extrusion", ...source, metadata: UNDER_LABELS, filter: ["==", ["geometry-type"], "Polygon"],
    paint: { "fill-extrusion-color": ["case", pointed, "#63aaff", "#2f83ee"] as never, "fill-extrusion-height": height as never, "fill-extrusion-opacity": 0.8 },
  }, names);
  map.addLayer({
    id: "pm-columns-top", type: "fill-extrusion", ...source, metadata: UNDER_LABELS, filter: ["==", ["geometry-type"], "Polygon"],
    paint: { "fill-extrusion-color": "#d9ebff", "fill-extrusion-base": height as never, "fill-extrusion-height": ["*", height, 1.03] as never, "fill-extrusion-opacity": 0.95 },
  }, names);
  map.addLayer({
    id: "pm-columns-count", type: "symbol", ...source, filter: ["==", ["geometry-type"], "Point"],
    layout: {
      "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": 11.5, "text-anchor": "bottom", "text-offset": [0, -0.25],
      "symbol-height-offset": ["get", "height"],
      // Where numbers would overlap, the largest group keeps its own.
      "symbol-sort-key": ["-", 0, ["get", "count"]],
    },
    paint: { "text-color": "#123f78", "text-halo-color": "#ffffff", "text-halo-width": 1.7 },
  });

  let due = 0;
  const soon = () => {
    if (!due) due = window.setTimeout(() => { due = 0; raise(map); }, 90);
  };
  map.on("sourcedata", (e) => {
    if (e.sourceId === TILES && e.isSourceLoaded) soon();
  });
  map.on("moveend", soon);
  map.on("style.load", soon);
  map.on("remove", () => window.clearTimeout(due));
}

/** Writes names or numbers of ours light on dark or dark on light, as suits the theme. */
export function ink(map: MapLibre, layer: string, dark: boolean, [day, night]: [string, string]) {
  map.setPaintProperty(layer, "text-color", dark ? night : day);
  map.setPaintProperty(layer, "text-halo-color", dark ? "#101715" : "#ffffff");
}
export const inkNumbers = (map: MapLibre, dark: boolean) => ink(map, "pm-columns-count", dark, ["#123f78", "#cfe4ff"]);

/** Puts up the columns for the tiles in view, once those have all arrived. */
function raise(map: MapLibre) {
  const source = map.getSource(COLUMNS) as GeoJSONSource | undefined;
  if (!source || !map.getSource(TILES) || map.getLayoutProperty(COLUMN_LAYERS[0], "visibility") === "none" || !map.isSourceLoaded(TILES)) return;
  const level = Math.floor(map.getZoom());
  const pixel = EARTH / 512 / 2 ** level; // In meters, where the zoom level begins.
  const before = standing.get(map) ?? new Map<string, Column>();
  const now = new Map<string, Column>();
  for (const f of map.querySourceFeatures(TILES, { sourceLayer: "observations", filter: [">", ["get", "count"], 1], validate: false })) {
    const at = (f.geometry as GeoJSON.Point).coordinates as [number, number];
    const count = Number(f.properties.count);
    const key = `${level}:${at[0].toFixed(5)},${at[1].toFixed(5)}`; // Neighboring tiles repeat what lies on their edge.
    const { radius, height } = size(count);
    const z = (f as unknown as { _z?: number })._z ?? level;
    now.set(key, { id: before.get(key)?.id ?? ++numbers, at, count, z, radius: radius * pixel, height: height * pixel });
  }
  standing.set(map, now);
  const fresh = [...now].filter(([key]) => !before.has(key)).map(([, column]) => column);
  if (!fresh.length && now.size === before.size) return;
  for (const { id } of before.values()) map.removeFeatureState({ source: COLUMNS, id });
  rise(map, fresh);
  source.setData({
    type: "FeatureCollection",
    features: [...now.values()].flatMap(({ id, at, count, radius, height }): GeoJSON.Feature[] => [
      { type: "Feature", id, properties: { height }, geometry: { type: "Polygon", coordinates: [hexagon(at, radius)] } },
      { type: "Feature", id, properties: { height, count, label: short(count) }, geometry: { type: "Point", coordinates: at } },
    ]),
  });
}

/** Lets new columns grow out of the ground. */
function rise(map: MapLibre, columns: Column[]) {
  if (calm()) return;
  const set = (low: number) => {
    for (const { id } of columns) map.setFeatureState({ source: COLUMNS, id }, { low });
  };
  set(1);
  const start = performance.now();
  const step = (time: number) => {
    if (!map.getSource(COLUMNS)) return;
    const t = Math.min(Math.max(time - start - 60, 0) / 420, 1);
    set((1 - t) ** 3);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** The column at a point of the screen, the nearest to the viewer first. (MapLibre finds extrusions only by where they stand.) */
export function columnAt(map: MapLibre, point: { x: number; y: number }, reach: number) {
  const lean = Math.sin(radians(Math.min(map.getPitch() + 10, 90)));
  const turn = radians(map.getBearing());
  let found: { column: Column; y: number } | null = null;
  for (const column of standing.get(map)?.values() ?? []) {
    const [lng, lat] = column.at;
    const foot = map.project(column.at);
    if (Math.abs(foot.x - point.x) > 60 || point.y > foot.y + 30) continue;
    // Measured across the view, where the tilt doesn't shorten it.
    const east = (column.radius * Math.cos(turn)) / (111_320 * Math.cos(radians(lat)));
    const side = map.project([lng + east, lat - (column.radius * Math.sin(turn)) / 110_574]);
    const radius = Math.hypot(side.x - foot.x, side.y - foot.y);
    const top = foot.y - (column.height / column.radius) * radius * lean;
    if (Math.abs(foot.x - point.x) <= radius + reach && point.y >= top - 16 - reach / 2 && point.y <= foot.y + radius + reach && (!found || foot.y > found.y)) found = { column, y: foot.y };
  }
  return found?.column ?? null;
}

const lit = new WeakMap<MapLibre, number>();
/** Lights up the column under the mouse. */
export function pointAtColumn(map: MapLibre, id: number | null) {
  const before = lit.get(map);
  if (before === (id ?? undefined) || !map.getSource(COLUMNS)) return;
  if (before !== undefined) map.setFeatureState({ source: COLUMNS, id: before }, { pointed: false });
  if (id === null) lit.delete(map);
  else {
    map.setFeatureState({ source: COLUMNS, id }, { pointed: true });
    lit.set(map, id);
  }
}
