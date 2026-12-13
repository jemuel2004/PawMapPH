// Screenshots of pages of a running site (BASE_URL, by default the dev server), as a visitor
// or signed in as a test account whose password is in E2E_PASSWORD. Use an account made for
// testing: a wrong password counts against the account.
//   npm run shots -w frontend -- <outDir> [--as tester@example.ph] [--mobile] [--dark] [--full] /path /other-path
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
// Pages without the cookie notice over them.
await context.addCookies([{ name: "pawmap_cookies", value: "necessary", url: base }]);
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));

if (as) {
  if (!process.env.E2E_PASSWORD) {
    console.error("Set E2E_PASSWORD to the password of the account given with --as.");
    process.exit(1);
  }
  await page.goto(`${base}/login`, { waitUntil: "load" });
  await page.fill("input[name=email]", as);
  await page.fill("input[name=password]", process.env.E2E_PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 }).catch(async () => {
    console.error(`Signing in as ${as} didn't work. Check E2E_PASSWORD.`);
    await browser.close();
    process.exit(1);
  });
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
