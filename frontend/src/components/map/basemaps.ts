import type { ExpressionSpecification, FilterSpecification, LayerSpecification, Map as MapLibre, SourceSpecification, StyleSpecification, TransformStyleFunction } from "maplibre-gl";
import { preferenceStorage } from "@/utils/cookie-consent";
import { DEM, HEIGHT_TINT, labelled, SKY, style3d } from "./style-3d";
import { goodFor3d, landScale } from "./view-3d";

/**
 * Map types. All are free and need no API key: OpenFreeMap vector styles, Esri
 * World Imagery for satellite views, and the AWS open terrain tiles for relief
 * and 3D. "default" is the clean data map that follows light and dark mode.
 */
export type BasemapId = "default" | "streets" | "satellite" | "hybrid" | "terrain";

export const BASEMAPS: { id: BasemapId; label: string; hint: string }[] = [
  { id: "default", label: "Map", hint: "Clean map for seeing markers" },
  { id: "satellite", label: "Satellite", hint: "Aerial imagery" },
  { id: "hybrid", label: "Hybrid", hint: "Imagery with roads and names" },
  { id: "streets", label: "Streets", hint: "Roads, buildings and places" },
  { id: "terrain", label: "Terrain", hint: "Mountains and valleys" },
];

/**
 * How deep a map looks: "flat" from above; "tilted" at an angle, with buildings, for small maps; or
 * "globe", with real mountains on a round earth. Every map type can be seen flat or on the globe.
 */
export type Look = { type: BasemapId; depth: "flat" | "tilted" | "globe" };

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

export function styleFor({ type, depth }: Look, dark: boolean): string | StyleSpecification {
  if (type === "satellite") return imagery(false);
  if (type === "hybrid") return depth === "flat" ? imagery(true) : labelled(imagery(false));
  if (type === "default") return depth === "flat" ? (dark ? STYLE_DARK : STYLE_LIGHT) : style3d(dark);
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
 * Works around two mistakes in OpenFreeMap's styles. Positron and Liberty compare road properties
 * that most roads lack (["<=", ["get", "ref_length"], 6] on the highway shields), which MapLibre
 * reported as an error for every map while treating those filters as false; a fallback value gives
 * the same result quietly. Dark fills woods with a pattern it doesn't include, so they were missing.
 */
export function repairStyle(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((l) => {
      if (l.type === "fill" && l.paint?.["fill-pattern"] === "wood-pattern") {
        const paint = { ...l.paint };
        delete paint["fill-pattern"]; // Set to undefined it would make the whole style invalid.
        return { ...l, paint };
      }
      return "filter" in l && l.filter ? { ...l, filter: nullSafe(l.filter) as FilterSpecification } : l;
    }),
  };
}

// OpenFreeMap's dark style writes names in dark grey on near black, too dim to read.
const BRIGHTER: Record<string, string> = {
  "rgb(101,101,101)": "#98a39e", // places
  "rgba(80, 78, 78, 1)": "#7f8a85", // streets
  "hsl(0,0%,37%)": "#7f8a85", // motorways
  "hsla(0,0%,0%,0.7)": "#7c93a8", // water
};

/** Names in readable colors, and once: these styles repeat some in a second script, which takes the room of other places. */
export function tidyNames(style: StyleSpecification): StyleSpecification {
  const name = ["coalesce", ["get", "name_en"], ["get", "name:latin"], ["get", "name"]] as ExpressionSpecification;
  return {
    ...style,
    layers: style.layers.map((l) => {
      if (l.type !== "symbol") return l;
      const twice = JSON.stringify(l.layout?.["text-field"] ?? "").includes("name:nonlatin");
      const brighter = BRIGHTER[String(l.paint?.["text-color"])];
      return {
        ...l,
        ...(twice && { layout: { ...l.layout, "text-field": name } }),
        ...(brighter && { paint: { ...l.paint, "text-color": brighter, "text-halo-color": "rgba(0,0,0,0.7)" } }),
      };
    }),
  };
}

/** Our own sources and layers use this prefix so they survive basemap swaps. */
export const OWN = "pm-";
/** Metadata for a layer of ours that belongs under the names of the basemap, such as shaded areas. */
export const UNDER_LABELS = { "pm:under-labels": true };

/** Where the names on top of a basemap begin: after its last road, border or building. */
const namesStart = (layers: LayerSpecification[]) => layers.findLastIndex((l) => l.type !== "symbol" && !l.id.startsWith(OWN)) + 1;
/** The layer in front of which shaded areas are added. */
export function firstName(map: MapLibre) {
  const { layers } = map.getStyle();
  return layers[namesStart(layers)]?.id;
}

/** Carries our own layers over to the next basemap. */
export function keepOwnLayers(prev: StyleSpecification | undefined, next: StyleSpecification): StyleSpecification {
  if (!prev) return next;
  const sources = { ...next.sources };
  for (const [id, src] of Object.entries(prev.sources)) if (id.startsWith(OWN)) sources[id] = src;
  const own = prev.layers.filter((l) => l.id.startsWith(OWN));
  const under = own.filter((l) => l.metadata && "pm:under-labels" in (l.metadata as object));
  const names = namesStart(next.layers);
  return { ...next, sources, layers: [...next.layers.slice(0, names), ...under, ...next.layers.slice(names), ...own.filter((l) => !under.includes(l))] };
}

/**
 * Draws something now, and again after every change of basemap. MapLibre refuses changes while the
 * next basemap is loading, and then restores what was there before; this puts back what changed
 * meanwhile. The returned function stops it and, with `erase`, takes the drawing off the map.
 */
export function keepDrawn(map: MapLibre, draw: () => void, erase?: () => void) {
  const ready = () => map.getLayersOrder().length > 0;
  if (ready()) draw();
  map.on("style.load", draw);
  return () => {
    map.off("style.load", draw);
    if (!erase) return;
    if (ready()) return erase();
    const late = () => {
      map.off("style.load", late);
      erase();
    };
    map.on("style.load", late);
  };
}

/** Identifies the style actually shown (the default map and the 3D sky differ between light and dark). */
export const styleKey = ({ type, depth }: Look, dark: boolean) => [type, depth, dark && (type === "default" || depth !== "flat") ? "dark" : "light"].join(":");

/** Hill shading, with or without colors for the height, under the names so those stay crisp. */
function withShading(style: StyleSpecification, tinted: boolean): StyleSpecification {
  const names = style.layers.findIndex((l) => l.type === "symbol");
  const shade: LayerSpecification = {
    id: "shade", type: "hillshade", source: "dem",
    paint: { "hillshade-exaggeration": 0.5, "hillshade-shadow-color": "#3b3833", "hillshade-highlight-color": "#ffffff" },
  };
  const layers = style.layers.toSpliced(names < 0 ? style.layers.length : names, 0, shade);
  if (tinted) layers.splice(Math.max(0, layers.findIndex((l) => "source-layer" in l && /^water/.test(l["source-layer"] ?? ""))), 0, HEIGHT_TINT);
  return { ...style, sources: { ...style.sources, dem: DEM }, layers };
}

/** Puts a style on the globe, with real mountains under a sky. */
const onGlobe = (style: StyleSpecification, dark: boolean): StyleSpecification => ({
  ...style,
  projection: { type: "globe" },
  // The ground reads its own copy of the heights: sharing the shading's would coarsen the shading.
  sources: { ...style.sources, ground: DEM },
  terrain: { source: "ground", exaggeration: landScale(5) },
  sky: SKY[dark ? "night" : "day"],
});

/** What every style passes through on its way to the map. */
export const prepared = ({ type, depth }: Look, dark: boolean): TransformStyleFunction => (prev, next) => {
  const style = tidyNames(repairStyle(next));
  const shaded = type === "terrain" || (type === "streets" && depth === "globe") ? withShading(style, type === "terrain") : style;
  return keepOwnLayers(prev, depth === "globe" ? onGlobe(shaded, dark) : shaded);
};

const KEY = "pawmap.map-view";

/** What was saved, as "type:depth". Empty without a choice so far, or where the browser blocks storage. */
function savedLook() {
  try {
    const [type = "", depth = ""] = preferenceStorage().getItem(KEY)?.split(":") ?? [];
    return { type, depth };
  } catch {
    return { type: "", depth: "" };
  }
}

/** The viewer's last map type (a per-browser convenience). Kept across visits only with cookie consent. A map that may be in 3D starts so where the device is up to it. */
export function readSavedLook(may3d: boolean): Look {
  const saved = savedLook();
  const type = BASEMAPS.find((b) => b.id === saved.type)?.id ?? "default";
  return { type, depth: may3d && (saved.depth ? saved.depth === "globe" : goodFor3d()) ? "globe" : "flat" };
}

/** Remembers the look. A map that is always flat leaves the choice between flat and 3D as it was. */
export function saveLook({ type, depth }: Look, may3d: boolean) {
  try {
    preferenceStorage().setItem(KEY, `${type}:${may3d ? depth : savedLook().depth}`);
  } catch {
    // The choice just isn't remembered.
  }
}
