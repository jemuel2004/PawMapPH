// End-to-end checks of the main workflows, in a world of their own (see environment.mjs).
//   npm run build -w frontend      once, and again after changing the website
//   npm run test:flows -w frontend -- [visitor|shelter|rescuer|admin ...]
import { chromium } from "playwright";
import { environment, LAUNCH, session as signedIn } from "./environment.mjs";

const only = new Set(process.argv.slice(2));
const env = await environment();
const base = env.base;
const browser = await chromium.launch(LAUNCH).catch(async (err) => {
  await env.stop();
  throw err;
});
let failures = 0;

const session = (role) => signedIn(browser, env, role);

/**
 * Dashboard pages show a placeholder until their content has streamed in, which can be a moment
 * after the browser's load event. Checks that look before acting wait for it to go.
 */
const settled = (page) => page.getByRole("status", { name: "Loading", exact: true }).waitFor({ state: "detached", timeout: 30000 });

/**
 * Waits for a toast whose text matches `expected` and returns it. On timeout the
 * error lists the toasts that did appear, which usually explains the failure.
 */
async function toast(page, expected, timeout = 45000) {
  const deadline = Date.now() + timeout;
  let seen = [];
  while (Date.now() < deadline) {
    seen = (await page.locator("[data-sonner-toast]").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
    const hit = seen.find((t) => expected.test(t));
    if (hit) return hit;
    await page.waitForTimeout(150);
  }
  throw new Error(`no toast matching ${expected} (saw: ${seen.map((t) => JSON.stringify(t)).join(", ") || "none"})`);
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

try {
// --- Visitor: the cookie notice asks once, and the choice can be changed on /cookies
if (!only.size || only.has("visitor")) {
  console.log("Visitor");
  const { page, close } = await signedIn(browser, env, null, {}, { cookieChoice: null });
  const notice = page.getByRole("region", { name: "Cookies on AniMap" });
  const choice = async () => (await page.context().cookies()).find((c) => c.name === "pawmap_cookies");
  await step("the cookie notice asks once", async () => {
    await page.goto(`${base}/`);
    await notice.waitFor({ timeout: 30000 });
    await notice.getByRole("button", { name: "Accept all" }).click();
    await notice.waitFor({ state: "detached", timeout: 10000 });
    await page.reload({ waitUntil: "load" });
    if (await notice.count()) throw new Error("the notice came back after a reload");
    const cookie = await choice();
    return `"${cookie?.value}" kept for ${Math.round((cookie.expires - Date.now() / 1000) / 86400)} days`;
  });
  await step("change the choice on the cookie page", async () => {
    await page.goto(`${base}/cookies`);
    const necessary = page.getByRole("group", { name: "Cookie choice" }).getByRole("button", { name: /Necessary only/ });
    await necessary.click();
    await toast(page, /saved/i);
    if ((await necessary.getAttribute("aria-pressed")) !== "true") throw new Error("the new choice isn't shown as selected");
    return `now "${(await choice())?.value}"`;
  });
  if (page.errors.length) { failures++; console.log("  page errors:", page.errors.slice(0, 3)); }
  await close();
}

// --- Shelter manager: intake → listing → application review → adoption → follow-up
if (!only.size || only.has("shelter")) {
  console.log("Shelter manager");
  const { page, close } = await session("shelter");
  const name = `QA Pup ${Date.now().toString(36).slice(-4)}`;
  let animalUrl = "";
  await step("record an intake", async () => {
    await page.goto(`${base}/shelter/animals/new`);
    await page.fill("input[name=name]", name);
    await page.fill("textarea[name=intakeNotes]", "Found near the barangay hall, friendly.");
    await page.click("button:has-text('Add animal')");
    await page.waitForURL(/\/shelter\/animals\/\d+$/, { timeout: 60000 });
    animalUrl = page.url();
    return await toast(page, /added/i);
  });
  await step("intake validation rejects an empty name", async () => {
    await page.goto(`${base}/shelter/animals/new`);
    await page.click("button:has-text('Add animal')");
    const error = page.locator("#name-error");
    await error.waitFor({ timeout: 20000 });
    if (!(await page.locator("input[name=name]").evaluate((el) => el === document.activeElement))) throw new Error("the name field didn't get the focus");
    return `"${(await error.innerText()).trim()}" at the field, which has the focus`;
  });
  await step("edit the record", async () => {
    await page.goto(animalUrl);
    await page.selectOption("select[name=condition]", "under_treatment");
    await page.click("button:has-text('Save changes')");
    return await toast(page, /saved/i);
  });
  await step("publish an adoption listing", async () => {
    const id = animalUrl.split("/").pop();
    await page.goto(`${base}/shelter/listings/new?animal=${id}`);
    await page.fill("input[name=headline]", `${name} is ready for a home`);
    await page.fill("textarea[name=story]", `${name} was found near the barangay hall. Friendly with people, curious, and already house-trained.`);
    await page.click("button:has-text('Publish listing')");
    await page.waitForURL(/\/shelter\/listings$/, { timeout: 60000 });
    return await toast(page, /listed|published/i);
  });
  await step("pause and republish from the menu", async () => {
    const card = page.locator("li", { hasText: name }).first();
    await card.getByRole("button", { name: /Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Pause applications" }).click();
    await toast(page, /paused/i);
    await page.goto(`${base}/shelter/listings?status=paused`);
    await page.locator("li", { hasText: name }).first().getByRole("button", { name: /Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Publish" }).click();
    return await toast(page, /published/i);
  });
  await step("change capacity", async () => {
    await page.goto(`${base}/shelter/capacity`);
    await page.fill("input[name=capacityTotal]", "61");
    await page.click("button:has-text('Save capacity')");
    return await toast(page, /capacity updated/i);
  });
  if (page.errors.length) { failures++; console.log("  page errors:", page.errors.slice(0, 3)); }
  await close();

  console.log("Client applies for the new listing");
  const client = await session("client");
  await step("account menu opens with its links", async () => {
    await client.page.goto(`${base}/`);
    await client.page.getByRole("button", { name: /account menu/i }).click();
    const items = await client.page.getByRole("menuitem").allInnerTexts();
    if (items.length < 3) throw new Error(`only ${items.length} menu items`);
    await client.page.keyboard.press("Escape");
    return `${items.length} items`;
  });
  await step("submit an adoption application", async () => {
    await client.page.goto(`${base}/adopt`);
    await client.page.getByRole("link", { name: new RegExp(name) }).first().click();
    await client.page.waitForURL(/\/adopt\/\d+$/);
    await client.page.goto(`${client.page.url()}/apply`);
    await client.page.fill("input[name=phone]", "0917 555 0101");
    await client.page.fill("input[name=address]", "12 Sampaguita St., Marikina");
    await client.page.selectOption("select[name=homeType]", "house");
    await client.page.selectOption("select[name=homeOwnership]", "own");
    await client.page.fill("input[name=householdSize]", "3");
    await client.page.fill("textarea[name=reason]", "We have a fenced yard and someone is home all day to look after a pup.");
    await client.page.check("input[name=agree]");
    await client.page.click("button[type=submit]");
    await client.page.waitForURL(/\/account\/applications/, { timeout: 60000 });
    return await toast(client.page, /sent/i);
  });
  await client.close();

  console.log("Shelter reviews and completes the adoption");
  const s2 = await session("shelter");
  await step("schedule interview, approve, complete", async () => {
    await s2.page.goto(`${base}/shelter/applications`);
    await s2.page.locator("tr", { hasText: name }).getByRole("link").first().click();
    await s2.page.waitForURL(/\/shelter\/applications\/\d+$/);
    await s2.page.click("button:has-text('Schedule interview')");
    await s2.page.fill("textarea[name=note]", "Video call on Saturday at 10 AM.");
    await s2.page.getByRole("dialog").getByRole("button", { name: "Schedule interview" }).click();
    await toast(s2.page, /interview/i);
    await s2.page.click("button:has-text('Approve')");
    await s2.page.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
    await toast(s2.page, /approved/i);
    await s2.page.click("button:has-text('Complete adoption')");
    await s2.page.fill("input[name=feePaid]", "500");
    await s2.page.getByRole("dialog").getByRole("button", { name: "Record adoption" }).click();
    await s2.page.waitForURL(/\/shelter\/adoptions\/\d+$/, { timeout: 60000 });
    return await toast(s2.page, /adoption is recorded/i);
  });
  await step("record a follow-up", async () => {
    await s2.page.check("input[name=wellbeing][value=adjusting]");
    await s2.page.fill("textarea[name=notes]", "Still shy with visitors but eating well.");
    await s2.page.click("button:has-text('Save follow-up')");
    return await toast(s2.page, /follow-up recorded/i);
  });
  if (s2.page.errors.length) { failures++; console.log("  page errors:", s2.page.errors.slice(0, 3)); }
  await s2.close();
}

// --- Rescuer: accept → on my way → record outcome
if (!only.size || only.has("rescuer")) {
  console.log("Rescuer");
  const { page, close } = await session("rescuer");
  await step("accept a new case from the dashboard", async () => {
    await page.goto(`${base}/rescuer`);
    await settled(page);
    const accept = page.getByRole("button", { name: /^Accept RR-/ }).first();
    if (!(await accept.count())) return "no new cases to accept (skipped)";
    await accept.click();
    return await toast(page, /accepted/i);
  });
  await step("start and resolve an accepted case", async () => {
    await page.goto(`${base}/rescuer/cases?status=accepted`);
    await settled(page);
    const open = page.getByRole("link", { name: "Open case" }).first();
    if (!(await open.count())) return "no accepted cases (skipped)";
    await open.click();
    await page.waitForURL(/\/rescuer\/cases\/\d+$/);
    await page.click("button:has-text('on my way')");
    await toast(page, /in progress/i);
    await page.click("button:has-text('Record outcome')");
    await page.selectOption("select[name=outcome]", "treated_on_site");
    await page.fill("textarea[name=notes]", "Cleaned and bandaged a cut on the front leg; the animal stayed with the barangay caretaker.");
    await page.click("button:has-text('Close the case')");
    return await toast(page, /resolved/i);
  });
  await step("update availability", async () => {
    await page.goto(`${base}/rescuer`);
    const availability = page.getByRole("group", { name: "Your availability" });
    await availability.getByRole("button", { name: /Off duty/ }).click();
    await toast(page, /off duty/i);
    await availability.getByRole("button", { name: /Available/ }).click();
    return await toast(page, /available/i);
  });
  if (page.errors.length) { failures++; console.log("  page errors:", page.errors.slice(0, 3)); }
  await close();
}

// --- Admin: settings, categories, announcements, backup
if (!only.size || only.has("admin")) {
  console.log("Administrator");
  const { page, close } = await session("admin");
  await step("save general settings", async () => {
    await page.goto(`${base}/admin/settings`);
    await page.fill("input[name=hotline]", "0917 800 7297");
    await page.click("button:has-text('Save settings')");
    return await toast(page, /saved|no changes/i);
  });
  await step("settings validation", async () => {
    await page.goto(`${base}/admin/settings/privacy`);
    await page.fill("input[name=sensitiveGridKm]", "500");
    await page.click("button:has-text('Save settings')");
    const error = page.locator("#sensitiveGridKm-error");
    await error.waitFor({ timeout: 20000 });
    return `500 km refused: "${(await error.innerText()).trim()}"`;
  });
  await step("create and delete a category", async () => {
    await page.goto(`${base}/admin/settings/categories`);
    await page.click("button:has-text('New category')");
    await page.fill("input[name=name]", "QA Test Category");
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await toast(page, /saved/i);
    await page.getByRole("button", { name: "Delete QA Test Category" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    return await toast(page, /deleted/i);
  });
  await step("publish and delete an announcement", async () => {
    await page.goto(`${base}/admin/notifications`);
    await page.click("button:has-text('New announcement')");
    await page.fill("input[name=title]", "QA announcement");
    await page.fill("textarea[name=body]", "This is a temporary announcement from the QA script.");
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await toast(page, /saved/i);
    await page.getByRole("button", { name: "Delete QA announcement" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    return await toast(page, /deleted/i);
  });
  await step("toggle a notification type", async () => {
    const sw = page.getByRole("switch", { name: /Send "Feedback response"/ });
    await sw.click();
    await toast(page, /turned off/i);
    await sw.click();
    return await toast(page, /turned on/i);
  });
  await step("back up the database through the worker", async () => {
    await page.goto(`${base}/admin/settings/backups`);
    await page.click("button:has-text('Back up now')");
    const t = await toast(page, /backup/i);
    // The page refreshes itself while the job runs.
    await page.waitForFunction(() => !document.body.innerText.includes("Updating"), null, { timeout: 120000 });
    return t;
  });
  if (page.errors.length) { failures++; console.log("  page errors:", page.errors.slice(0, 3)); }
  await close();
}

} finally {
  await browser.close();
  await env.stop();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
