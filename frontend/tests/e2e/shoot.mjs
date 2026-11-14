// Visual smoke test: screenshots pages as a given role.
//   npm run shots -w frontend -- <outDir> [--as admin@pawmap.test] [--mobile] [--dark] [--full] /path /other-path
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const outDir = args.shift();
const flag = (name) => {
  const i = args.indexOf(name);
  if (i === -1) return false;
  args.splice(i, 1);
  return true;
};
const option = (name) => {
  const i = args.indexOf(name);
  if (i === -1) return null;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const as = option("--as");
const wait = Number(option("--wait") ?? 1500);
const mobile = flag("--mobile");
const dark = flag("--dark");
const full = flag("--full");
const base = process.env.BASE_URL ?? "http://localhost:3000";

fs.mkdirSync(outDir, { recursive: true });
// Headless Chromium has no GPU; use SwiftShader so WebGL maps render.
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const context = await browser.newContext({
  viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 860 },
  deviceScaleFactor: 1,
  colorScheme: dark ? "dark" : "light",
  isMobile: mobile,
  hasTouch: mobile,
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));

if (as) {
  await page.goto(`${base}/login`, { waitUntil: "load" });
  await page.fill("input[name=email]", as);
  await page.fill("input[name=password]", "PawMap#2026");
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 }), page.click("button[type=submit]")]);
}

for (const p of args) {
  const started = Date.now();
  const res = await page.goto(`${base}${p}`, { waitUntil: "load", timeout: 90000 }).catch((e) => ({ status: () => `ERR ${e.message}` }));
  await page.waitForTimeout(wait);
  const name = `${(p.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home")}${mobile ? "-m" : ""}${dark ? "-d" : ""}.png`;
  await page.screenshot({ path: path.join(outDir, name), fullPage: full });
  console.log(`${res?.status?.()} ${p} -> ${name} (${Date.now() - started} ms)`);
}
if (errors.length) console.log("ERRORS:\n" + [...new Set(errors)].slice(0, 20).join("\n"));
await browser.close();
