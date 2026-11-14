// Renders the app icons (home-screen, install prompt, link previews) from the logo.
// Run from the repository root after changing the logo:  node frontend/scripts/make-app-icons.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// sharp is a backend dependency, hoisted to the root node_modules.
const require = createRequire(path.join(process.cwd(), "package.json"));
const sharp = require("sharp");
const frontend = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const FOREST = "#12372c";
const FOREST_DEEP = "#0e2c23";
const MINT = "#8fdcb8";

// The map pin with a paw, as in components/shared/brand.tsx.
const pin = (fill, paw) => `
  <path d="M16 2C9.9 2 5 6.8 5 12.8c0 7.6 9.2 16 10.2 16.9a1.2 1.2 0 0 0 1.6 0C17.8 28.8 27 20.4 27 12.8 27 6.8 22.1 2 16 2Z" fill="${fill}"/>
  <g fill="${paw}">
    <ellipse cx="16" cy="15.6" rx="3.9" ry="3.2"/>
    <ellipse cx="11.2" cy="11.6" rx="1.55" ry="2" transform="rotate(-18 11.2 11.6)"/>
    <ellipse cx="14.3" cy="9.2" rx="1.55" ry="2.05" transform="rotate(-6 14.3 9.2)"/>
    <ellipse cx="17.7" cy="9.2" rx="1.55" ry="2.05" transform="rotate(6 17.7 9.2)"/>
    <ellipse cx="20.8" cy="11.6" rx="1.55" ry="2" transform="rotate(18 20.8 11.6)"/>
  </g>`;

/** A square icon: forest background, mint pin. `inset` is the logo's share of the canvas. */
const square = (size, inset, radius) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${FOREST_DEEP}"/><stop offset="1" stop-color="${FOREST}"/></linearGradient></defs>
  <rect width="${size}" height="${size}" rx="${radius}" fill="url(#g)"/>
  <g transform="translate(${(size * (1 - inset)) / 2} ${(size * (1 - inset)) / 2}) scale(${(size * inset) / 32})">${pin(MINT, FOREST_DEEP)}</g>
</svg>`;

// The picture shown when a link to the site is shared (1200 × 630).
const preview = `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${FOREST_DEEP}"/><stop offset="1" stop-color="${FOREST}"/></linearGradient>
    <pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="#ffffff" opacity="0.07"/></pattern>
  </defs>
  <rect width="1200" height="630" fill="url(#g)"/>
  <rect width="1200" height="630" fill="url(#dots)"/>
  <g transform="translate(820 60) scale(15) rotate(8 16 16)" opacity="0.1">${pin("#ffffff", FOREST)}</g>
  <g transform="translate(90 96) scale(3.4)">${pin(MINT, FOREST_DEEP)}</g>
  <text x="216" y="172" font-family="Segoe UI, Arial, sans-serif" font-size="60" font-weight="700" fill="#f2f5f1">PawMap <tspan fill="${MINT}" font-size="34">PH</tspan></text>
  <text x="90" y="340" font-family="Segoe UI, Arial, sans-serif" font-size="68" font-weight="700" fill="#f2f5f1">Help animals in need,</text>
  <text x="90" y="424" font-family="Segoe UI, Arial, sans-serif" font-size="68" font-weight="700" fill="${MINT}">anywhere in the Philippines.</text>
  <text x="90" y="520" font-family="Segoe UI, Arial, sans-serif" font-size="30" fill="#b5c9bf">Report a rescue · Find lost pets · Adopt · Vets and shelters near you</text>
</svg>`;

const out = (file) => path.join(frontend, file);
fs.mkdirSync(out("public/icons"), { recursive: true });
const jobs = [
  ["public/icons/icon-192.png", square(192, 0.62, 44)],
  ["public/icons/icon-512.png", square(512, 0.62, 116)],
  // Maskable: full-bleed background, logo inside the safe zone (the launcher crops the corners).
  ["public/icons/icon-maskable-512.png", square(512, 0.48, 0)],
  ["src/app/apple-icon.png", square(180, 0.62, 0)],
  ["src/app/opengraph-image.png", preview],
];
for (const [file, svg] of jobs) {
  await sharp(Buffer.from(svg)).png().toFile(out(file));
  console.log("wrote", file, `${(fs.statSync(out(file)).size / 1024).toFixed(1)} KB`);
}
