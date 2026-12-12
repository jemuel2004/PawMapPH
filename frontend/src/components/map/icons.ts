import type { Map as MapLibre } from "maplibre-gl";

/**
 * Map markers drawn on canvas: a colored disc with a white ring and a white
 * glyph, so each layer differs by shape as well as color. Colors come from
 * the validated categorical palette (see globals.css --series-*).
 */
export const LAYER_COLORS = {
  observations: "#2a78d6", // series-1 blue
  rescues: "#eb6834", // series-2 orange
  shelters: "#1baf7a", // series-3 aqua
  lostfound: "#e87ba4", // series-5 magenta
  services: "#6250d6", // series-7 violet
} as const;

// 24x24 glyph paths (Lucide-style strokes).
const GLYPHS: Record<string, { paths: string[]; fill?: boolean }> = {
  rescue: { paths: ["M12 7v6", "M12 17h.01"] },
  shelter: { paths: ["M4 11 12 4l8 7", "M6 10v9h12v-9", "M10 19v-5h4v5"] },
  service: { paths: ["M12 6v12", "M6 12h12"] },
  base: { paths: ["M12 5v3", "M12 16v3", "M5 12h3", "M16 12h3", "M12 12h.01"] },
  lost: {
    fill: true,
    paths: [
      "M12 13.2c-2.2 0-4.2 2-4.2 4.1 0 1.2 1 1.9 2.1 1.9.8 0 1.4-.4 2.1-.4s1.3.4 2.1.4c1.1 0 2.1-.7 2.1-1.9 0-2.1-2-4.1-4.2-4.1Z",
      "M8 11.2a1.6 2 0 1 0 0-.01Z",
      "M10.6 8a1.6 2 0 1 0 0-.01Z",
      "M13.4 8a1.6 2 0 1 0 0-.01Z",
      "M16 11.2a1.6 2 0 1 0 0-.01Z",
    ],
  },
};

const ICONS: Record<string, { color: string; glyph: keyof typeof GLYPHS }> = {
  "pm-icon-rescue": { color: LAYER_COLORS.rescues, glyph: "rescue" },
  "pm-icon-shelter": { color: LAYER_COLORS.shelters, glyph: "shelter" },
  "pm-icon-service": { color: LAYER_COLORS.services, glyph: "service" },
  "pm-icon-lost": { color: LAYER_COLORS.lostfound, glyph: "lost" },
  // A rescuer's own base location; neutral so it never reads as a data layer.
  "pm-icon-home": { color: "#3f3d38", glyph: "base" },
};

function drawIcon(color: string, glyph: keyof typeof GLYPHS, ratio = 2) {
  const size = 30;
  const canvas = document.createElement("canvas");
  canvas.width = size * ratio;
  canvas.height = size * ratio;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(ratio, ratio);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 13, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 11, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.save();
  ctx.translate(size / 2 - 7.2, size / 2 - 7.2);
  ctx.scale(0.6, 0.6);
  ctx.strokeStyle = "#ffffff";
  ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const g = GLYPHS[glyph];
  for (const d of g.paths) {
    const p = new Path2D(d);
    if (g.fill) ctx.fill(p);
    else ctx.stroke(p);
  }
  ctx.restore();
  return { width: size * ratio, height: size * ratio, data: new Uint8Array(ctx.getImageData(0, 0, size * ratio, size * ratio).data.buffer) };
}

/** A small grey place dot (the basemap's missing "circle-11", below). */
function drawDot(ratio = 2) {
  const size = 11;
  const canvas = document.createElement("canvas");
  canvas.width = size * ratio;
  canvas.height = size * ratio;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(ratio, ratio);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 3.25, 0, Math.PI * 2);
  ctx.fillStyle = "#8f9a94";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#141a17";
  ctx.stroke();
  return { width: size * ratio, height: size * ratio, data: new Uint8Array(ctx.getImageData(0, 0, size * ratio, size * ratio).data.buffer) };
}

export function addMarkerIcons(map: MapLibre) {
  const add = (id: string) => {
    if (map.hasImage(id)) return;
    // The dark basemap marks towns and cities with "circle-11", which its sprite sheet
    // doesn't include: without this the dots were missing and MapLibre warned on every map.
    if (id === "circle-11") {
      map.addImage(id, drawDot(), { pixelRatio: 2 });
      return;
    }
    const spec = ICONS[id];
    if (spec) map.addImage(id, drawIcon(spec.color, spec.glyph), { pixelRatio: 2 });
  };
  // Basemap swaps drop images; re-add them on demand. The resolver runs before MapLibre (v6)
  // treats an image as missing; its "styleimagemissing" event comes after, too late to help.
  map.setMissingStyleImageResolver(add);
  map.once("load", () => Object.keys(ICONS).forEach(add));
}

/** Small legend glyph for HTML (mirrors the canvas markers). */
export const LEGEND_ICON: Record<string, string> = {
  rescues: "pm-icon-rescue",
  shelters: "pm-icon-shelter",
  services: "pm-icon-service",
  lostfound: "pm-icon-lost",
};

const dataUrls = new Map<string, string>();

/** The marker icon as an image URL for legends (browser only; cached). */
export function iconDataUrl(id: string) {
  const spec = ICONS[id];
  if (!spec || typeof document === "undefined") return "";
  const cached = dataUrls.get(id);
  if (cached) return cached;
  const img = drawIcon(spec.color, spec.glyph);
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  const url = canvas.toDataURL();
  dataUrls.set(id, url);
  return url;
}

/** The pin for one exact place. */
export function pinElement(color = "#b8492a") {
  const el = document.createElement("div");
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", "Pin on the map");
  el.innerHTML = `<svg width="34" height="44" viewBox="0 0 34 44" aria-hidden="true"><path d="M17 1C8.2 1 1 8 1 16.7 1 28.6 15.4 42 16 42.6a1.4 1.4 0 0 0 2 0C18.6 42 33 28.6 33 16.7 33 8 25.8 1 17 1Z" fill="${color}" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16.5" r="5.5" fill="#fff"/></svg>`;
  return el;
}
