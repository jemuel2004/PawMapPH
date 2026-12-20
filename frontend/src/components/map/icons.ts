import type { Map as MapLibre } from "maplibre-gl";

/**
 * Map pins drawn on canvas: a glossy body in the layer's color around a white face with the layer's
 * glyph, so layers differ by shape as well as color. Colors come from the validated categorical
 * palette (see globals.css --series-*).
 */
export const LAYER_COLORS = {
  observations: "#2a78d6", // series-1 blue
  rescues: "#eb6834", // series-2 orange
  shelters: "#1baf7a", // series-3 aqua
  lostfound: "#e87ba4", // series-5 magenta
  services: "#6250d6", // series-7 violet
} as const;

// 24x24 glyph paths (Lucide-style strokes).
const GLYPHS = {
  rescue: { paths: ["M12 6.5v7", "M12 17.4h.01"] },
  shelter: { paths: ["M4 11 12 4.4l8 6.6", "M6.2 10v8.6h11.6V10", "M10.2 18.6v-4.4h3.6v4.4"] },
  service: { paths: ["M12 5.8v12.4", "M5.8 12h12.4"] },
  base: { paths: ["M12 5v3", "M12 16v3", "M5 12h3", "M16 12h3", "M12 12h.01"] },
  spot: { paths: ["M12 12h.01"], weight: 9 },
  lost: {
    fill: true,
    paths: [
      "M12 12.6c-2.5 0-4.8 2.3-4.8 4.6 0 1.4 1.1 2.2 2.4 2.2.9 0 1.6-.5 2.4-.5s1.5.5 2.4.5c1.3 0 2.4-.8 2.4-2.2 0-2.3-2.3-4.6-4.8-4.6Z",
      "M5.4 10.6a1.75 2.2 0 1 0 3.5 0a1.75 2.2 0 1 0-3.5 0Z",
      "M8.7 6.6a1.75 2.3 0 1 0 3.5 0a1.75 2.3 0 1 0-3.5 0Z",
      "M12.4 6.6a1.75 2.3 0 1 0 3.5 0a1.75 2.3 0 1 0-3.5 0Z",
      "M15.2 10.6a1.75 2.2 0 1 0 3.5 0a1.75 2.2 0 1 0-3.5 0Z",
    ],
  },
} satisfies Record<string, { paths: string[]; fill?: boolean; weight?: number }>;

const PINS: Record<string, { color: string; glyph: keyof typeof GLYPHS }> = {
  "pm-icon-rescue": { color: LAYER_COLORS.rescues, glyph: "rescue" },
  "pm-icon-shelter": { color: LAYER_COLORS.shelters, glyph: "shelter" },
  "pm-icon-service": { color: LAYER_COLORS.services, glyph: "service" },
  "pm-icon-lost": { color: LAYER_COLORS.lostfound, glyph: "lost" },
  // A rescuer's own base location; neutral so it never reads as a data layer.
  "pm-icon-home": { color: "#3f3d38", glyph: "base" },
  // A place of no layer: one found by name, or a pin the viewer dropped.
  "pm-icon-spot": { color: "#b8492a", glyph: "spot" },
};

/** A group of places is one pin, named by how many of each layer it holds: "pm-group:rescues:lostfound:shelters:services". */
export const GROUP = "pm-group:";
const GROUP_ORDER = ["rescues", "lostfound", "shelters", "services"] as const;

/** How far a pin's tip is from the bottom of its picture, which leaves room for the shadow (in pixels). */
export const PIN_FOOT = 5;
const RATIO = 2;

function surface(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * RATIO);
  canvas.height = Math.round(height * RATIO);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(RATIO, RATIO);
  return { canvas, ctx };
}

/** The body of a pin: a round head of radius `r` that runs out into a tip. Lit from the upper left, over a soft shadow. */
function drawBody(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, tip: number, paint: () => void) {
  const spread = r * 0.8;
  ctx.save();
  ctx.translate(x + 3, tip);
  ctx.scale(1, 0.33);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, spread);
  shadow.addColorStop(0, "rgba(8,20,24,.5)");
  shadow.addColorStop(0.55, "rgba(8,20,24,.22)");
  shadow.addColorStop(1, "rgba(8,20,24,0)");
  ctx.fillStyle = shadow;
  ctx.fillRect(-spread, -spread, spread * 2, spread * 2);
  ctx.restore();

  const from = 0.62; // How far around the head the sides begin, as an angle.
  const [cos, sin] = [r * Math.cos(from), r * Math.sin(from)];
  const body = new Path2D();
  body.moveTo(x - cos, y + sin);
  body.arc(x, y, r, Math.PI - from, from);
  body.quadraticCurveTo(x + r * 0.42, y + r * 1.28, x + 1.1, tip - 1.4);
  body.quadraticCurveTo(x, tip + 0.4, x - 1.1, tip - 1.4);
  body.quadraticCurveTo(x - r * 0.42, y + r * 1.28, x - cos, y + sin);
  body.closePath();

  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke(body);
  ctx.clip(body);
  paint();
  const light = (gradient: CanvasGradient, stops: [number, string][]) => {
    for (const [at, color] of stops) gradient.addColorStop(at, color);
    ctx.fillStyle = gradient;
    ctx.fillRect(x - r, y - r, r * 2, tip - y + r);
  };
  light(ctx.createLinearGradient(x - r, 0, x + r, 0), [[0, "rgba(255,255,255,.28)"], [0.42, "rgba(255,255,255,0)"], [0.6, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,.3)"]]);
  light(ctx.createLinearGradient(0, y, 0, tip), [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,.28)"]]);
  light(ctx.createRadialGradient(x - r * 0.42, y - r * 0.62, 0, x - r * 0.42, y - r * 0.62, r * 0.85), [[0, "rgba(255,255,255,.75)"], [0.35, "rgba(255,255,255,.28)"], [1, "rgba(255,255,255,0)"]]);
  ctx.restore();
}

function drawFace(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = "rgba(0,0,0,.16)";
  ctx.stroke();
}

const PIN = { width: 42, height: 54 };
const darker = (hex: string) => `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.84)).join()})`;
function drawPin(color: string, glyph: keyof typeof GLYPHS) {
  const { canvas, ctx } = surface(PIN.width, PIN.height);
  const [x, y, r] = [PIN.width / 2, 18, 15];
  drawBody(ctx, x, y, r, PIN.height - PIN_FOOT, () => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, PIN.width, PIN.height);
  });
  drawFace(ctx, x, y, 10.6);
  const g: { paths: string[]; fill?: boolean; weight?: number } = GLYPHS[glyph];
  ctx.translate(x - 7.9, y - 7.9);
  ctx.scale(0.66, 0.66);
  // A little darker than the body, to read well on white.
  ctx.strokeStyle = ctx.fillStyle = darker(color);
  ctx.lineWidth = g.weight ?? 3;
  ctx.lineCap = ctx.lineJoin = "round";
  for (const d of g.paths) {
    if (g.fill) ctx.fill(new Path2D(d));
    else ctx.stroke(new Path2D(d));
  }
  return canvas;
}

/** A group's pin: the number of places, in a ring that shows which layers they belong to. */
function drawGroup(counts: number[]) {
  const total = counts.reduce((sum, n) => sum + n, 0);
  const r = total < 10 ? 17 : total < 100 ? 19.5 : 22;
  const [width, x, y] = [r * 2 + 12, r + 6, r + 4];
  const tip = y + r * 2.02;
  const { canvas, ctx } = surface(width, tip + PIN_FOOT);
  // Shares of the square roots, and never just a sliver, so a few rescues still show among hundreds of clinics.
  const shares = counts.map((n) => (n ? Math.max(Math.sqrt(n), Math.sqrt(total) * 0.16) : 0));
  const whole = shares.reduce((sum, n) => sum + n, 0);
  const mixed = counts.filter(Boolean).length > 1;
  drawBody(ctx, x, y, r, tip, () => {
    ctx.fillStyle = LAYER_COLORS[GROUP_ORDER[counts.indexOf(Math.max(...counts))]];
    ctx.fillRect(0, 0, width, tip + PIN_FOOT);
    let from = -Math.PI / 2;
    shares.forEach((share, i) => {
      if (!mixed || !share) return;
      const to = from + (share / whole) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, r + 2, from, to);
      ctx.closePath();
      ctx.fillStyle = LAYER_COLORS[GROUP_ORDER[i]];
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      from = to;
    });
  });
  drawFace(ctx, x, y, r - 5.2);
  ctx.fillStyle = "#1d2b25";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${total > 99 ? 12 : 13.5}px ui-sans-serif, system-ui, "Segoe UI", sans-serif`;
  ctx.fillText(String(total), x, y + 0.8);
  return canvas;
}

/** A small grey place dot (the basemap's missing "circle-11", below). */
function drawDot() {
  const { canvas, ctx } = surface(11, 11);
  ctx.beginPath();
  ctx.arc(5.5, 5.5, 3.25, 0, Math.PI * 2);
  ctx.fillStyle = "#8f9a94";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#141a17";
  ctx.stroke();
  return canvas;
}

function draw(id: string) {
  // The dark basemap marks towns and cities with "circle-11", which its sprite sheet
  // doesn't include: without this the dots were missing and MapLibre warned on every map.
  if (id === "circle-11") return drawDot();
  if (id.startsWith(GROUP)) return drawGroup(id.slice(GROUP.length).split(":").map(Number));
  return PINS[id] ? drawPin(PINS[id].color, PINS[id].glyph) : null;
}

export function addMarkerIcons(map: MapLibre) {
  // Pictures are drawn when a map first needs them, and again after basemap swaps, which drop them.
  // The resolver runs before MapLibre (v6) treats an image as missing; its "styleimagemissing"
  // event comes after, too late to help.
  map.setMissingStyleImageResolver((id) => {
    const canvas = map.hasImage(id) ? null : draw(id);
    if (canvas) map.addImage(id, canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: RATIO });
  });
}

/** The pin of each layer, for legends in HTML. */
export const LEGEND_ICON: Record<string, string> = {
  rescues: "pm-icon-rescue",
  shelters: "pm-icon-shelter",
  services: "pm-icon-service",
  lostfound: "pm-icon-lost",
};

const dataUrls = new Map<string, string>();

/** A pin as an image URL (browser only; cached). */
export function iconDataUrl(id: string) {
  if (typeof document === "undefined") return "";
  const url = dataUrls.get(id) ?? draw(id)?.toDataURL() ?? "";
  dataUrls.set(id, url);
  return url;
}

/** The pin for one exact place, as an element for a MapLibre marker (anchored at the bottom). */
export function pinElement(color: string = PINS["pm-icon-spot"].color) {
  const el = document.createElement("div");
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", "Pin on the map");
  const picture = document.createElement("img");
  picture.src = drawPin(color, "spot").toDataURL();
  picture.alt = "";
  picture.draggable = false;
  picture.width = PIN.width;
  picture.height = PIN.height;
  // The marker stands on the picture's lower edge, the place is at the pin's tip.
  picture.style.cssText = `display:block;max-width:none;margin-bottom:-${PIN_FOOT}px`;
  el.append(picture);
  return el;
}
