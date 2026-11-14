// Interaction checks for shared widgets: search comboboxes, the location picker,
// area filters, the theme switcher, the notification bell and the explore map.
//   npm run test:widgets -w frontend --
import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let failures = 0;

async function session(email) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  if (email) {
    await page.goto(`${base}/login`);
    await page.fill("input[name=email]", email);
    await page.fill("input[name=password]", "PawMap#2026");
    await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 }), page.click("button[type=submit]")]);
  }
  return { page, close: () => context.close() };
}

async function step(name, fn) {
  const started = Date.now();
  try {
    const note = await fn();
    console.log(`  ok   ${name}${note ? ` — ${note}` : ""} (${Date.now() - started} ms)`);
  } catch (err) {
    failures++;
    console.log(`  FAIL ${name}: ${err.message.split("\n")[0]}`);
  }
}

const client = await session("client@pawmap.test");
const p = client.page;

await step("place search fills the location picker", async () => {
  await p.goto(`${base}/report`);
  const search = p.getByPlaceholder("Search a city or barangay");
  await search.fill("Marikina");
  const option = p.getByRole("listbox").getByRole("option").first();
  await option.waitFor({ timeout: 20000 });
  await option.click();
  const label = p.getByText(/Brgy\.|City of Marikina/).first();
  await label.waitFor({ timeout: 20000 });
  const brgy = p.getByRole("combobox", { name: "Barangay", exact: true }).first();
  await brgy.waitFor({ timeout: 20000 });
  const n = await brgy.locator("option").count();
  if (n < 2) throw new Error("barangay list is empty");
  return `${(await label.innerText()).trim()}; ${n - 1} barangays to choose from`;
});

await step("species search returns matches", async () => {
  // The species search appears for wildlife reports.
  await p.locator("label", { hasText: "Wildlife" }).first().click();
  const species = p.getByPlaceholder(/eagle-owl/i);
  await species.fill("python");
  const options = p.getByRole("listbox").getByRole("option");
  await options.first().waitFor({ timeout: 20000 });
  return `${await options.count()} results`;
});

await step("notification bell loads on open", async () => {
  await p.getByRole("button", { name: /notifications/i }).first().click();
  await p.waitForFunction(() => !document.querySelector("[data-radix-popper-content-wrapper] .animate-shimmer"), null, { timeout: 20000 });
  const text = await p.locator("[data-radix-popper-content-wrapper]").first().innerText();
  await p.keyboard.press("Escape");
  return text.split("\n")[0];
});

await step("theme switcher applies dark mode", async () => {
  await p.getByRole("button", { name: "Account menu" }).click();
  await p.getByRole("radio", { name: "Dark" }).click();
  const theme = await p.evaluate(() => document.documentElement.getAttribute("data-theme"));
  if (theme !== "dark") throw new Error(`data-theme is ${theme}`);
  const checked = await p.getByRole("radio", { name: "Dark" }).getAttribute("aria-checked");
  if (checked !== "true") throw new Error("switcher does not show Dark as selected");
  await p.getByRole("radio", { name: "System" }).click();
  await p.keyboard.press("Escape");
  return "dark, then back to system";
});
if (p.errors.length) { failures++; console.log("  page errors:", p.errors.slice(0, 3)); }
await client.close();

const admin = await session("admin@pawmap.test");
await step("province filter loads options", async () => {
  await admin.page.goto(`${base}/admin/records`);
  const select = admin.page.getByRole("combobox", { name: /province/i }).first();
  await select.waitFor({ timeout: 20000 });
  const n = await select.locator("option").count();
  if (n < 10) throw new Error(`only ${n} options`);
  return `${n - 1} provinces`;
});
await step("explore map renders with legend icons", async () => {
  await admin.page.goto(`${base}/map`);
  await admin.page.locator("canvas.maplibregl-canvas").waitFor({ timeout: 60000 });
  await admin.page.waitForTimeout(2500);
  const icons = await admin.page.locator("img[src^='data:image/png']").count();
  if (!icons) throw new Error("no legend icons");
  return `${icons} legend icons`;
});
if (admin.page.errors.length) { failures++; console.log("  page errors:", admin.page.errors.slice(0, 3)); }
await admin.close();

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : "\nAll widget checks passed");
process.exit(failures ? 1 : 0);
