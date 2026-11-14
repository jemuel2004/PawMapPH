import type { FilterSpecification, Map as MapLibre, SourceSpecification, StyleSpecification } from "maplibre-gl";

/**
 * Map types. All are free and need no API key: OpenFreeMap vector styles, Esri
 * World Imagery for satellite views, and the AWS open terrain tiles for relief
 * and 3D. "default" is the clean data map that follows light and dark mode.
 */
export type BasemapId = "default" | "streets" | "satellite" | "hybrid" | "terrain" | "3d";

export const BASEMAPS: { id: BasemapId; label: string; hint: string }[] = [
  { id: "default", label: "Map", hint: "Clean map for seeing markers" },
  { id: "streets", label: "Streets", hint: "Roads, buildings and places" },
  { id: "satellite", label: "Satellite", hint: "Aerial imagery" },
  { id: "hybrid", label: "Hybrid", hint: "Imagery with roads and names" },
  { id: "terrain", label: "Terrain", hint: "Mountains and valleys" },
  { id: "3d", label: "3D", hint: "Tilted view with terrain and buildings" },
];

export const STYLE_LIGHT = process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT || "https://tiles.openfreemap.org/styles/positron";
export const STYLE_DARK = process.env.NEXT_PUBLIC_MAP_STYLE_DARK || "https://tiles.openfreemap.org/styles/dark";
export const STYLE_STREETS = process.env.NEXT_PUBLIC_MAP_STYLE_STREETS || "https://tiles.openfreemap.org/styles/liberty";

// Raster styles still need glyphs for our cluster counts and labels.
const GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
// Credits as each Esri layer's service description gives them.
const ESRI_CREDIT = "Imagery © Esri, Vantor, Earthstar Geographics and the GIS User Community";
const ESRI_LABELS_CREDIT = "Roads and labels © Esri, HERE, Garmin, OpenStreetMap contributors";

/** A satellite thumbnail of Manila Bay for the map-type picker. */
export const IMAGERY_THUMB = `${ESRI}/World_Imagery/MapServer/tile/10/469/856`;

function raster(path: string, attribution?: string): SourceSpecification {
  return { type: "raster", tiles: [`${ESRI}/${path}/MapServer/tile/{z}/{y}/{x}`], tileSize: 256, maxzoom: 19, ...(attribution ? { attribution } : {}) };
}

function imagery(withLabels: boolean): StyleSpecification {
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      "esri-imagery": raster("World_Imagery", ESRI_CREDIT),
      ...(withLabels
        ? { "esri-roads": raster("Reference/World_Transportation", ESRI_LABELS_CREDIT), "esri-labels": raster("Reference/World_Boundaries_and_Places") }
        : {}),
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": "#0e1214" } },
      { id: "imagery", type: "raster", source: "esri-imagery" },
      ...(withLabels
        ? ([
            { id: "roads", type: "raster", source: "esri-roads" },
            { id: "labels", type: "raster", source: "esri-labels" },
          ] as const)
        : []),
    ],
  };
}

export function styleFor(id: BasemapId, dark: boolean): string | StyleSpecification {
  if (id === "satellite") return imagery(false);
  if (id === "hybrid") return imagery(true);
  if (id === "default") return dark ? STYLE_DARK : STYLE_LIGHT;
  return STYLE_STREETS;
}

const COMPARE = new Set(["<", "<=", ">", ">="]);

/** Rewrites ["<=", ["get", key], 6] (either way round) so a missing key compares false without a type error. */
function nullSafe(expr: unknown): unknown {
  if (!Array.isArray(expr)) return expr;
  const [op, a, b] = expr;
  if (typeof op === "string" && COMPARE.has(op) && expr.length === 3) {
    // The fallback lands on the side that makes the comparison false, as MapLibre's own fallback does.
    const far = op.startsWith("<") ? 1e9 : -1e9;
    const wrap = (side: unknown, other: unknown, fallback: number) =>
      Array.isArray(side) && side[0] === "get" && typeof other === "number" ? ["coalesce", side, fallback] : side;
    return [op, wrap(a, b, far), wrap(b, a, -far)];
  }
  return expr.map(nullSafe);
}

/**
 * OpenFreeMap's Positron and Liberty styles compare road properties that most roads
 * lack (["<=", ["get", "ref_length"], 6] on the highway shields), so MapLibre logged
 * "Expected value to be of type number, but found null" for every map and treated
 * those filters as false. A fallback value keeps the same result without the errors.
 */
export function nullSafeFilters(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((l) => ("filter" in l && l.filter ? { ...l, filter: nullSafe(l.filter) as FilterSpecification } : l)),
  };
}

/** Identifies the style actually shown (the default map differs between light and dark). */
export function styleKey(id: BasemapId, dark: boolean) {
  return id === "default" ? `default:${dark ? "dark" : "light"}` : id;
}

const DEM: SourceSpecification = {
  type: "raster-dem",
  tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
  tileSize: 256,
  maxzoom: 15,
  encoding: "terrarium",
  attribution: "Elevation: Mapzen Terrain Tiles (SRTM and others)",
};

/** Adds hill shading (and in 3D, real terrain and a sky) on top of the street style. */
export function addRelief(map: MapLibre, id: "terrain" | "3d") {
  if (!map.getSource("dem")) map.addSource("dem", DEM);
  if (!map.getLayer("hillshade")) {
    // Under the labels, so names stay crisp.
    const firstSymbol = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
    map.addLayer(
      {
        id: "hillshade",
        type: "hillshade",
        source: "dem",
        paint: { "hillshade-exaggeration": id === "3d" ? 0.3 : 0.5, "hillshade-shadow-color": "#3b3833", "hillshade-highlight-color": "#ffffff" },
      },
      firstSymbol,
    );
  }
  if (id === "3d") {
    map.setTerrain({ source: "dem", exaggeration: 1.4 });
    map.setSky({
      "sky-color": "#9ec4e6",
      "horizon-color": "#e5edf2",
      "fog-color": "#f2f4f5",
      "sky-horizon-blend": 0.6,
      "horizon-fog-blend": 0.5,
      "fog-ground-blend": 0.35,
      "atmosphere-blend": 0.7,
    });
  }
}

const KEY = "pawmap.basemap";

/** The viewer's last map type (a per-browser convenience; falls back to the default). */
export function readSavedBasemap(): BasemapId {
  try {
    const v = localStorage.getItem(KEY);
    return BASEMAPS.some((b) => b.id === v) ? (v as BasemapId) : "default";
  } catch {
    return "default";
  }
}

export function saveBasemap(id: BasemapId) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Private mode or blocked storage: the choice just isn't remembered.
  }
}
