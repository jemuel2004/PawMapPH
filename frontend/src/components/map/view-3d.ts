import { LngLat, MercatorCoordinate, type Map as MapLibre, type TransformConstrainFunction } from "maplibre-gl";

/*
 * The camera of the maps: how far it may go, how it frames places when it looks at an angle, how
 * tall it draws the land, and its flights.
 */

type Point = [lng: number, lat: number];
export type Edges = { top: number; right: number; bottom: number; left: number };
export type View = { center: LngLat; zoom: number; pitch: number; bearing: number };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
/** The viewer asked for less motion. */
export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The outermost places of the Philippines, which hold all the others between them. */
export const PHILIPPINES: Point[] = [
  [121.95, 20.85], [122.3, 18.6], [124.45, 13.9], [125.85, 12.1], [126.65, 7.4], [125.45, 5.4], [119.35, 4.55], [116.9, 7.9], [119.7, 16.3], [120.4, 18.5],
];
/** The three island groups, to fly to. */
export const ISLANDS: { name: string; box: number[] }[] = [
  { name: "Luzon", box: [119.75, 12.9, 124.2, 18.65] },
  { name: "Visayas", box: [121.85, 9.05, 125.8, 12.6] },
  { name: "Mindanao", box: [121.9, 5.6, 126.6, 9.9] },
];
export const corners = ([west, south, east, north]: number[]): Point[] => [[west, south], [west, north], [east, north], [east, south]];

const FARTHEST = 3.5;
export const CLOSEST = 19;

/**
 * Keeps the camera over the Philippines. (The limits MapLibre comes with keep the whole screen inside
 * them instead, which on wide screens left no way to see all of the country.) `open` lifts this, for the flight in.
 */
export function cameraLimits() {
  const limits = { open: false };
  const constrain: TransformConstrainFunction = (at, zoom) =>
    limits.open
      ? { center: at, zoom: clamp(zoom, 0, CLOSEST) }
      : { center: new LngLat(clamp(at.lng, 112, 131), clamp(at.lat, 1, 23)), zoom: clamp(zoom, FARTHEST, CLOSEST) };
  return { limits, constrain };
}

/** How far the 3D view leans: from high up enough to see the mountains rise, over a town enough to see its buildings stand. */
export const tiltAt = (zoom: number) => Math.round(clamp(46 + (zoom - 6) * 2.4, 46, 62));
/** It is turned a little, as that shows the sides of things. */
export const TURN = -14;

/**
 * The camera that fits places into the part of the map that `edges` (in pixels) leave free. Unlike
 * MapLibre's own fitBounds this counts with the tilt, which makes near things larger and far ones smaller.
 */
export function viewOf(map: MapLibre, places: Point[], { edges, pitch = map.getPitch(), bearing = map.getBearing(), maxZoom = 16 }: { edges: Edges; pitch?: number; bearing?: number; maxZoom?: number }): View {
  const box = map.getContainer();
  const [width, height] = [box.clientWidth || 400, box.clientHeight || 300]; // A map that is out of sight has no size.
  const room = { x: Math.max(width - edges.left - edges.right, 60), y: Math.max(height - edges.top - edges.bottom, 60) };
  const middle = { x: (edges.left - edges.right) / 2, y: (edges.bottom - edges.top) / 2 };
  const away = height / 2 / Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360); // From the camera to the middle of the map.
  const [lean, turn] = [pitch, bearing].map((degrees) => (degrees * Math.PI) / 180);
  const world = places.map((p) => MercatorCoordinate.fromLngLat(p));
  const span = (values: number[]) => ({ from: Math.min(...values), to: Math.max(...values) });

  const [x, y] = [span(world.map((p) => p.x)), span(world.map((p) => p.y))];
  const center = { x: (x.from + x.to) / 2, y: (y.from + y.to) / 2 };
  // As seen from above, to begin with.
  let zoom = Math.min(Math.log2(Math.min(room.x / Math.max(x.to - x.from, 1e-9), room.y / Math.max(y.to - y.from, 1e-9)) / 512) - 0.5, maxZoom);
  // Each round looks where the places land on the screen, and moves the camera by most of what is missing.
  for (let round = 0; round < 24; round++) {
    const size = 512 * 2 ** zoom;
    const seen = world.map((p) => {
      const [east, north] = [(p.x - center.x) * size, (center.y - p.y) * size];
      const ahead = east * Math.sin(turn) + north * Math.cos(turn);
      const near = away / Math.max(away + ahead * Math.sin(lean), away * 0.1);
      return { x: (east * Math.cos(turn) - north * Math.sin(turn)) * near, y: ahead * Math.cos(lean) * near };
    });
    const [across, up] = [span(seen.map((p) => p.x)), span(seen.map((p) => p.y))];
    const fit = Math.min(room.x / Math.max(across.to - across.from, 1e-6), room.y / Math.max(up.to - up.from, 1e-6));
    const off = { x: (across.from + across.to) / 2 - middle.x, y: ((up.from + up.to) / 2 - middle.y) / Math.cos(lean) };
    center.x += ((off.x * Math.cos(turn) + off.y * Math.sin(turn)) / size) * 0.7;
    center.y -= ((off.y * Math.cos(turn) - off.x * Math.sin(turn)) / size) * 0.7;
    zoom = Math.min(zoom + clamp(Math.log2(fit), -3, 3) * 0.7, maxZoom);
  }
  return { center: new MercatorCoordinate(center.x, center.y).toLngLat(), zoom: Math.max(zoom, FARTHEST), pitch, bearing };
}

/** Mountains are drawn taller from farther away, as from high up their true height would hardly show. */
export const landScale = (zoom: number) => Math.min(1.15 + 8.2 * 2 ** ((5 - zoom) * 0.85), 11);

/**
 * Keeps the height of the land right for the distance while the map zooms. Setting the terrain anew
 * would draw everything again, so this changes the scale it works with; where a later MapLibre
 * keeps that elsewhere, the land simply stays at the height it started with.
 */
export function scaleLand(map: MapLibre) {
  type Ground = { exaggeration: number; options: { exaggeration?: number }; coverage?: { exaggeration: number }; resetElevationCache?: () => void };
  const ground = map.terrain as unknown as Ground | null;
  if (!ground?.coverage || !ground.resetElevationCache) return;
  const scale = landScale(map.getZoom());
  if (Math.abs(scale / ground.exaggeration - 1) < 0.01) return;
  ground.exaggeration = ground.coverage.exaggeration = ground.options.exaggeration = scale;
  ground.resetElevationCache();
  (map.painter as { markTerrainDepthDirty?: () => void }).markTerrainDepthDirty?.();
  map.triggerRepaint();
}

/**
 * Opens the map from space: the globe, then down to the view given. Whatever the viewer does on the
 * way stops the flight where it is. Resolves when the camera rests.
 */
export async function flyIn(map: MapLibre, limits: { open: boolean }, to: View) {
  const { clientWidth, clientHeight } = map.getContainer();
  limits.open = true;
  map.jumpTo({ center: [to.center.lng - 24, 2], zoom: Math.log2((0.8 * Math.min(clientWidth, clientHeight) * Math.PI) / 512), pitch: 0, bearing: 0 });
  await settled(map, 2500);
  map.flyTo({ ...to, duration: 3200, curve: 1.3 });
  await new Promise((done) => map.once("moveend", done));
  limits.open = false;
  if (map.getZoom() < FARTHEST) map.easeTo({ zoom: FARTHEST, duration: 300 });
}

/** Waits until everything in view is drawn, but no longer than `ms`. */
export const settled = (map: MapLibre, ms: number) =>
  new Promise<void>((done) => {
    const late = window.setTimeout(done, ms);
    map.once("idle", () => {
      window.clearTimeout(late);
      done();
    });
  });

/** Whether the map should open with the flight: once for each time the site is loaded, and never against the viewer's wishes. */
let flown = false;
export function mayFlyIn() {
  if (flown || calm()) return false;
  return (flown = true);
}

/** Circles slowly around the middle of the map until the viewer takes over. Returns how to stop it. */
export function flyAround(map: MapLibre, onEnd: () => void) {
  const box = map.getContainer();
  const takesOver = ["pointerdown", "wheel", "keydown"] as const;
  let on = true;
  const stop = () => {
    if (!on) return;
    on = false;
    map.off("moveend", turn);
    for (const type of takesOver) box.removeEventListener(type, stop, true);
    map.stop();
    onEnd();
  };
  const turn = () => {
    if (on) map.rotateTo(map.getBearing() + 120, { duration: 24_000, easing: (t) => t, essential: true });
  };
  for (const type of takesOver) box.addEventListener(type, stop, { capture: true, passive: true });
  map.on("moveend", turn);
  if (map.getPitch() < 40) map.easeTo({ pitch: tiltAt(map.getZoom()), duration: 900, essential: true });
  else turn();
  return stop;
}

type Device = Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
let able: boolean | null = null;

/** Whether this device draws the 3D map smoothly, so the map may start with it. It can be turned on anywhere. */
export function goodFor3d() {
  return (able ??= (() => {
    const device = navigator as Device;
    if (device.connection?.saveData) return false;
    // Only Chromium tells the memory; elsewhere the number of cores is made up too.
    if (device.deviceMemory !== undefined && (device.deviceMemory <= 2 || device.hardwareConcurrency <= 2)) return false;
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return false;
    let chip = String(gl.getParameter(gl.RENDERER));
    if (chip === "WebKit WebGL") {
      const named = gl.getExtension("WEBGL_debug_renderer_info");
      if (named) chip = String(gl.getParameter(named.UNMASKED_RENDERER_WEBGL));
    }
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    // Without a graphics chip the browser draws by itself, which is far too slow for this.
    return !/swiftshader|llvmpipe|software|basic render/i.test(chip);
  })());
}
