import type { DataDrivenPropertyValueSpecification, ExpressionSpecification, LayerSpecification, SkySpecification, SourceSpecification, StyleSpecification } from "maplibre-gl";

/*
 * AniMap's own 3D map: the country as a model with real mountains and a sea that gets deeper in
 * color, drawn from free data (OpenFreeMap's streets and places, the AWS open elevation tiles).
 * A sunny day in light mode, a night with lit roads and towns in dark mode. It is drawn plainly on
 * purpose, with few names and no shop icons, so AniMap's own pins are what stands out.
 */

export const DEM: SourceSpecification = {
  type: "raster-dem",
  tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
  tileSize: 256,
  maxzoom: 14,
  encoding: "terrarium",
  attribution: "Elevation: Mapzen Terrain Tiles (SRTM and others)",
};

const GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
/** The description of the street tiles. */
export const STREETS = "https://tiles.openfreemap.org/planet";

type Palette = {
  land: string;
  /** Colors of the land by height in meters, and of the sea by depth. */
  heights: [meters: number, color: string][];
  depths: [meters: number, color: string][];
  water: string;
  river: string;
  wood: string;
  grass: string;
  sand: string;
  town: string;
  campus: string;
  park: string;
  shadow: string;
  highlight: string;
  road: string;
  mainRoad: string;
  motorway: string;
  casing: string;
  rail: string;
  border: string;
  building: ExpressionSpecification;
  name: string;
  faint: string;
  halo: string;
  seaName: string;
  seaHalo: string;
  /** Laid over the neighboring countries, so the Philippines stands out. */
  abroad: string;
  sky: SkySpecification;
};

// Buildings get a little lighter (by night, a little warmer) the taller they are.
const byHeight = (low: string, mid: string, high: string): ExpressionSpecification => ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 0], 0, low, 30, mid, 160, high];

const DAY: Palette = {
  land: "#eef1dd",
  heights: [[0, "#e3edc8"], [120, "#d0e5b0"], [400, "#b2d592"], [900, "#92c078"], [1400, "#b9b982"], [1900, "#c9a67c"], [2500, "#d9c3a5"], [3200, "#f6efe6"]],
  depths: [[-11000, "#12386b"], [-6000, "#1b5590"], [-3500, "#2674ad"], [-1500, "#3391c0"], [-400, "#48abcb"], [-110, "#6ac8d5"], [-35, "rgba(125,212,214,0)"]],
  water: "#83d5d8",
  river: "#7ccdd6",
  wood: "#a9d38d",
  grass: "#cfe6ae",
  sand: "#f3e3b5",
  town: "#f1efe9",
  campus: "#ebe5da",
  park: "#b9dd9b",
  shadow: "#3f5a45",
  highlight: "#fffdf2",
  road: "#ffffff",
  mainRoad: "#fff3d6",
  motorway: "#ffcf7d",
  casing: "#d8d3c6",
  rail: "#bdb8ae",
  border: "#7d8f74",
  building: byHeight("#f2f1ee", "#f9f9f7", "#ffffff"),
  name: "#24392f",
  faint: "#5f7266",
  halo: "rgba(255,255,250,0.92)",
  seaName: "#eafcff",
  seaHalo: "rgba(16,74,112,0.55)",
  abroad: "rgba(226,232,222,0.72)",
  sky: {
    "sky-color": "#5fb0ea",
    "horizon-color": "#e8f5f4",
    "fog-color": "#d9eef0",
    "sky-horizon-blend": 0.7,
    "horizon-fog-blend": 0.6,
    "fog-ground-blend": 0.75,
    "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.8, 4, 0.22, 7, 0.12, 9, 0],
  },
};

const NIGHT: Palette = {
  land: "#20382e",
  heights: [[0, "#213b2f"], [120, "#264636"], [400, "#2d553f"], [900, "#37674a"], [1400, "#4a7355"], [1900, "#667f62"], [2500, "#8a957c"], [3200, "#b3b8a6"]],
  depths: [[-11000, "#02070f"], [-6000, "#041020"], [-3500, "#061a2e"], [-1500, "#08263b"], [-400, "#0b3346"], [-110, "#0f4452"], [-35, "rgba(17,77,88,0)"]],
  water: "#124e5a",
  river: "#124a56",
  wood: "#24503a",
  grass: "#284a37",
  sand: "#4a4636",
  town: "#26362f",
  campus: "#2c3b34",
  park: "#235040",
  shadow: "#000000",
  highlight: "#4c6b58",
  road: "#4b4a3d",
  mainRoad: "#a87f3f",
  motorway: "#f2b255",
  casing: "#0f1a16",
  rail: "#3a4641",
  border: "#6f8a7b",
  building: byHeight("#33504a", "#40665e", "#5f9085"),
  name: "#eef5ef",
  faint: "#a4b8ac",
  halo: "rgba(6,14,11,0.85)",
  seaName: "#8fc3cf",
  seaHalo: "rgba(2,10,18,0.7)",
  abroad: "rgba(9,19,20,0.72)",
  sky: {
    "sky-color": "#050b1a",
    "horizon-color": "#1b3f52",
    "fog-color": "#0d2430",
    "sky-horizon-blend": 0.75,
    "horizon-fog-blend": 0.7,
    "fog-ground-blend": 0.7,
    "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.8, 4, 0.3, 7, 0.16, 9, 0],
  },
};

/*
 * A line around the Philippines that runs only over the sea, as the country has no land borders.
 * Outside it the land is faded and unnamed.
 */
const PHILIPPINES: GeoJSON.Position[] = [
  [113, 21.4], [127.6, 21.4], [127.6, 6.2], [126.2, 5.7], [125.9, 5], [125, 4.6], [120.5, 4.2], [119.35, 4.3], [119.35, 5.5], [118.4, 6.35], [117.9, 6.9], [117.3, 7.45], [116.6, 7.65], [113, 8], [113, 21.4],
];
const INSIDE: ExpressionSpecification = ["within", { type: "Polygon", coordinates: [PHILIPPINES] }];
const ABROAD: GeoJSON.Feature = {
  type: "Feature",
  properties: {},
  geometry: { type: "Polygon", coordinates: [[[60, -40], [175, -40], [175, 65], [60, 65], [60, -40]], PHILIPPINES] },
};

const NAME: ExpressionSpecification = ["coalesce", ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];
const zoomed = (...stops: (number | string | ExpressionSpecification)[]) => ["interpolate", ["exponential", 1.5], ["zoom"], ...stops] as unknown as DataDrivenPropertyValueSpecification<number>;
const oneOf = (key: string, ...values: string[]): ExpressionSpecification => ["match", ["get", key], values, true, false];

function layers(c: Palette, night: boolean): LayerSpecification[] {
  const base = { source: "openmaptiles" } as const;
  const road = (id: string, filter: ExpressionSpecification, color: string, width: DataDrivenPropertyValueSpecification<number>, minzoom: number, extra: Record<string, unknown> = {}): LayerSpecification => ({
    id,
    type: "line",
    ...base,
    "source-layer": "transportation",
    minzoom,
    filter: ["all", filter, ["!=", ["get", "brunnel"], "tunnel"]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": color, "line-width": width, ...extra },
  });
  const major = oneOf("class", "motorway", "trunk");
  const main = oneOf("class", "primary", "secondary");
  const local = oneOf("class", "tertiary", "minor", "busway");
  const small = oneOf("class", "service", "track", "path");
  // Under their place (or beside it, where that is taken), so a pin standing there doesn't push them away.
  const beside = { "text-variable-anchor": ["top", "left", "right"] as ("top" | "left" | "right")[], "text-radial-offset": 0.75, "text-justify": "auto" as const };
  const text = (size: DataDrivenPropertyValueSpecification<number>, bold = false) => ({ "text-field": NAME, "text-font": [bold ? "Noto Sans Bold" : "Noto Sans Regular"], "text-size": size, "text-max-width": 8 });
  const ink = (color = c.name, halo = c.halo, width = 1.5) => ({ "text-color": color, "text-halo-color": halo, "text-halo-width": width, "text-halo-blur": 0.4 });

  return [
    { id: "land", type: "background", paint: { "background-color": c.land } },
    {
      id: "heights",
      type: "color-relief",
      source: "dem",
      // Far out the colors tell the mountains; in town they would only tint the streets.
      paint: {
        "color-relief-opacity": ["interpolate", ["linear"], ["zoom"], 8, 1, 13, night ? 0.5 : 0.4],
        "color-relief-color": ["interpolate", ["linear"], ["elevation"], ...c.heights.flat()] as unknown as ExpressionSpecification,
      },
    },
    { id: "wood", type: "fill", ...base, "source-layer": "landcover", filter: oneOf("class", "wood"), paint: { "fill-color": c.wood, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0, 11, 0.55] } },
    { id: "grass", type: "fill", ...base, "source-layer": "landcover", filter: oneOf("class", "grass", "farmland", "wetland"), paint: { "fill-color": c.grass, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0, 12, 0.6] } },
    { id: "sand", type: "fill", ...base, "source-layer": "landcover", filter: oneOf("class", "sand"), paint: { "fill-color": c.sand } },
    { id: "town", type: "fill", ...base, "source-layer": "landuse", filter: oneOf("class", "residential", "commercial", "retail", "industrial", "suburb", "quarter", "neighbourhood"), paint: { "fill-color": c.town, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0.5, 11, 0.9] } },
    { id: "campus", type: "fill", ...base, "source-layer": "landuse", minzoom: 12, filter: oneOf("class", "school", "university", "college", "hospital", "stadium"), paint: { "fill-color": c.campus } },
    { id: "park", type: "fill", ...base, "source-layer": "landcover", minzoom: 11, filter: oneOf("subclass", "park", "garden", "golf_course", "village_green", "recreation_ground"), paint: { "fill-color": c.park } },
    {
      id: "shade",
      type: "hillshade",
      source: "dem",
      paint: {
        "hillshade-method": "igor",
        "hillshade-exaggeration": ["interpolate", ["linear"], ["zoom"], 4, night ? 0.85 : 0.62, 12, night ? 0.6 : 0.4],
        "hillshade-shadow-color": c.shadow,
        "hillshade-highlight-color": c.highlight,
        "hillshade-illumination-direction": 315,
        "hillshade-illumination-anchor": "map",
      },
    },
    { id: "abroad", type: "fill", source: "abroad", paint: { "fill-color": c.abroad } },
    { id: "river", type: "line", ...base, "source-layer": "waterway", minzoom: 8, filter: ["!=", ["get", "brunnel"], "tunnel"], layout: { "line-cap": "round" }, paint: { "line-color": c.river, "line-width": zoomed(8, 0.4, 13, 1.6, 18, 8) } },
    { id: "water", type: "fill", ...base, "source-layer": "water", filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "fill-color": c.water } },
    {
      id: "depths",
      type: "color-relief",
      source: "dem",
      paint: {
        "color-relief-opacity": ["interpolate", ["linear"], ["zoom"], 9, 1, 13, 0.55],
        "color-relief-color": ["interpolate", ["linear"], ["elevation"], ...c.depths.flat(), 0, "rgba(0,0,0,0)"] as unknown as ExpressionSpecification,
      },
    },
    {
      id: "border",
      type: "line",
      ...base,
      "source-layer": "boundary",
      filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
      paint: { "line-color": c.border, "line-width": 1, "line-opacity": 0.7, "line-dasharray": [3, 2] },
    },
    { id: "province", type: "line", ...base, "source-layer": "boundary", minzoom: 6, filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]], paint: { "line-color": c.border, "line-width": 0.8, "line-opacity": 0.35, "line-dasharray": [2, 2] } },
    { id: "pier", type: "fill", ...base, "source-layer": "transportation", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": c.land } },
    { id: "runway", type: "line", ...base, "source-layer": "aeroway", minzoom: 10, filter: oneOf("class", "runway", "taxiway"), paint: { "line-color": c.road, "line-width": zoomed(10, 1, 14, 8, 18, 50) } },

    road("small", small, c.road, zoomed(14, 0.4, 18, 5), 14.5, { "line-opacity": 0.8 }),
    road("local-casing", local, c.casing, zoomed(12, 0.6, 14, 2.6, 18, 19), 12.5),
    road("main-casing", main, c.casing, zoomed(8, 0.6, 12, 2.6, 18, 25), 8.5),
    road("major-casing", major, c.casing, zoomed(5, 0.4, 12, 4, 18, 31), 7),
    road("local", local, c.road, zoomed(12, 0.3, 14, 1.7, 18, 16), 12),
    road("main", main, c.mainRoad, zoomed(8, 0.4, 12, 1.7, 18, 21), 8),
    // By night the big roads glow.
    ...(night ? [road("major-glow", major, c.motorway, zoomed(5, 2, 12, 12, 18, 60), 5, { "line-opacity": 0.22, "line-blur": zoomed(5, 2, 12, 9, 18, 40) })] : []),
    road("major", major, c.motorway, zoomed(5, 0.5, 12, 2.7, 18, 26), 5.5),
    { id: "rail", type: "line", ...base, "source-layer": "transportation", minzoom: 11, filter: oneOf("class", "rail", "transit"), paint: { "line-color": c.rail, "line-width": zoomed(11, 0.6, 18, 4) } },

    {
      id: "buildings",
      type: "fill-extrusion",
      ...base,
      "source-layer": "building",
      minzoom: 13,
      filter: ["!", ["has", "hide_3d"]],
      paint: {
        // They rise out of the ground as the map gets close.
        "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 13.2, 0, 14.6, ["coalesce", ["get", "render_height"], 5]],
        "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], 13.2, 0, 14.6, ["coalesce", ["get", "render_min_height"], 0]],
        "fill-extrusion-color": c.building,
        "fill-extrusion-opacity": 0.94,
      },
    },

    // By night, towns show as warm spots of light from far away.
    ...(night
      ? ([
          {
            id: "town-lights",
            type: "circle",
            ...base,
            "source-layer": "place",
            maxzoom: 11,
            filter: ["all", oneOf("class", "city", "town"), INSIDE],
            paint: {
              "circle-color": "#ffbe63",
              "circle-blur": 1,
              "circle-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.55, 9, 0.4, 11, 0],
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["match", ["get", "class"], "city", 9, 4], 9, ["match", ["get", "class"], "city", 46, 18]],
              "circle-pitch-alignment": "map",
            },
          },
        ] as LayerSpecification[])
      : []),

    { id: "road-names", type: "symbol", ...base, "source-layer": "transportation_name", minzoom: 14, filter: oneOf("class", "motorway", "trunk", "primary", "secondary", "tertiary", "minor"), layout: { ...text(zoomed(14, 10.5, 18, 13)), "symbol-placement": "line", "text-rotation-alignment": "map" }, paint: ink(c.faint, c.halo, 1.3) },
    { id: "water-names", type: "symbol", ...base, "source-layer": "water_name", filter: ["==", ["geometry-type"], "Point"], layout: { ...text(["interpolate", ["linear"], ["zoom"], 4, 12, 10, 15]), "text-font": ["Noto Sans Italic"], "text-letter-spacing": 0.14, "text-max-width": 6 }, paint: ink(c.seaName, c.seaHalo, 1.2) },
    {
      id: "peaks",
      type: "symbol",
      ...base,
      "source-layer": "mountain_peak",
      minzoom: 8.5,
      filter: ["all", ["<=", ["coalesce", ["get", "rank"], 9], 2], INSIDE],
      layout: { ...text(11), "text-field": ["concat", "▲ ", NAME, ["case", ["has", "ele"], ["concat", "\n", ["to-string", ["round", ["get", "ele"]]], " m"], ""]], "text-max-width": 9 },
      paint: ink(c.faint),
    },
    { id: "local-names", type: "symbol", ...base, "source-layer": "place", minzoom: 12, filter: ["all", oneOf("class", "suburb", "quarter", "neighbourhood"), INSIDE], layout: { ...text(["interpolate", ["linear"], ["zoom"], 12, 10.5, 16, 13]), "text-letter-spacing": 0.04 }, paint: ink(c.faint) },
    { id: "village-names", type: "symbol", ...base, "source-layer": "place", minzoom: 11, filter: ["all", oneOf("class", "village", "hamlet"), INSIDE], layout: text(["interpolate", ["linear"], ["zoom"], 11, 11, 15, 14]), paint: ink(c.faint) },
    { id: "town-names", type: "symbol", ...base, "source-layer": "place", minzoom: 8, filter: ["all", oneOf("class", "town"), INSIDE], layout: { ...beside, ...text(["interpolate", ["linear"], ["zoom"], 8, 11, 14, 16]), "symbol-sort-key": ["coalesce", ["get", "rank"], 99] }, paint: ink() },
    { id: "city-names", type: "symbol", ...base, "source-layer": "place", minzoom: 4.5, filter: ["all", oneOf("class", "city"), INSIDE], layout: { ...beside, ...text(["interpolate", ["linear"], ["zoom"], 5, 11.5, 12, 19], true), "symbol-sort-key": ["coalesce", ["get", "rank"], 99] }, paint: ink() },
    { id: "country-names", type: "symbol", ...base, "source-layer": "place", maxzoom: 7, filter: ["all", oneOf("class", "country"), ["!=", ["get", "iso_a2"], "PH"]], layout: { ...text(["interpolate", ["linear"], ["zoom"], 3, 11, 6, 15], true), "text-letter-spacing": 0.06 }, paint: ink(c.faint) },
  ];
}

/** Over the horizon, where the map is no longer a globe. (Beyond the globe itself the page shows through: globals.css, data-sky.) */
export const SKY = { day: DAY.sky, night: NIGHT.sky };

const STREET_TILES: SourceSpecification = { type: "vector", url: STREETS };
const light = (night: boolean): StyleSpecification["light"] => ({ anchor: "map", position: [1.3, 225, 42], color: night ? "#a9c1ee" : "#ffffff", intensity: night ? 0.35 : 0.26 });

/** Tints the land by its height, for any style that has the source "dem". It belongs under the water. */
export const HEIGHT_TINT: LayerSpecification = {
  id: "tint",
  type: "color-relief",
  source: "dem",
  paint: {
    "color-relief-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0.75, 14, 0.4],
    "color-relief-color": ["interpolate", ["linear"], ["elevation"], ...DAY.heights.flat()] as unknown as ExpressionSpecification,
  },
};

/** Aerial pictures with the big roads, the tall buildings and upright names on them. (Esri's own names are pictures too, which a tilted map would smear over the ground.) */
export function labelled(imagery: StyleSpecification): StyleSpecification {
  const own = layers({ ...NIGHT, mainRoad: "#ffffff", motorway: "#ffd27a", faint: "#dbe6df", seaName: "#d6f1f7", building: byHeight("#e9e7e1", "#f1f0ec", "#ffffff") }, false);
  const add = (ids: string[], paint = {}, rest = {}) => own.filter(({ id }) => ids.includes(id)).map((l) => ({ ...l, ...rest, paint: { ...l.paint, ...paint } }) as LayerSpecification);
  return {
    ...imagery,
    glyphs: GLYPHS,
    sources: { ...imagery.sources, openmaptiles: STREET_TILES },
    light: light(false),
    layers: [
      ...imagery.layers,
      ...add(["main", "major"], { "line-opacity": 0.6 }),
      ...add(["border"]),
      // Small houses are clear enough in the picture itself.
      ...add(["buildings"], { "fill-extrusion-opacity": 0.8 }, { filter: ["all", ["!", ["has", "hide_3d"]], [">=", ["coalesce", ["get", "render_height"], 0], 15]] }),
      ...own.filter((l) => l.type === "symbol"),
    ],
  };
}

/** AniMap's 3D style, by day or by night. What makes any style stand on the globe is added in basemaps.ts. */
export function style3d(night: boolean): StyleSpecification {
  const c = night ? NIGHT : DAY;
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: { openmaptiles: STREET_TILES, dem: DEM, abroad: { type: "geojson", data: ABROAD } },
    light: light(night),
    layers: layers(c, night),
  };
}
