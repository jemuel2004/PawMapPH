// Where the browser tests run, and how they sign in.
//
// By default every run sets up a small world of its own and removes it afterwards: an API and
// worker on a throwaway database (backend/tests/support/harness.mjs), the production build of
// this website pointed at that API, and accounts made for the run. The development database
// and everyone's accounts are never touched. Build the website first: npm run build -w frontend
//
// To test a site that is already running instead (a staging server, say), name it and give it
// test accounts that share one password. The flows change data, so never use real accounts:
//   BASE_URL=https://staging.example.ph E2E_PASSWORD=… E2E_ADMIN=… E2E_SHELTER=… E2E_RESCUER=… E2E_CLIENT=…
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FRONTEND = path.resolve(import.meta.dirname, "..", "..");
const VARIABLES = { admin: "E2E_ADMIN", shelter: "E2E_SHELTER", rescuer: "E2E_RESCUER", client: "E2E_CLIENT" };

/** Headless Chromium has no GPU; SwiftShader lets the WebGL maps draw. */
export const LAUNCH = { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] };

const freePort = () =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

async function waitFor(check, what, ms) {
  const deadline = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** A site that is already running, with its test accounts from the environment. */
function given() {
  return {
    base: process.env.BASE_URL.replace(/\/$/, ""),
    account(role) {
      const email = process.env[VARIABLES[role]];
      if (!email || !process.env.E2E_PASSWORD) throw new Error(`Set ${VARIABLES[role]} and E2E_PASSWORD to a test account for this part.`);
      return { email, password: process.env.E2E_PASSWORD };
    },
    stop: async () => {},
  };
}

/** A world of its own: a throwaway database, an API and worker, and the built website. */
async function own() {
  if (!fs.existsSync(path.join(FRONTEND, ".next", "BUILD_ID"))) throw new Error("Build the website first: npm run build -w frontend");
  const { start } = await import("../../../backend/tests/support/harness.mjs");
  const port = await freePort();
  const base = `http://localhost:${port}`;
  const t = await start({ worker: true, env: { APP_URL: base } });
  let web;
  let people;
  const output = [];
  async function stop() {
    if (web && web.exitCode === null) await new Promise((done) => (web.once("exit", done), web.kill()));
    await t.stop();
  }
  try {
    const [shelter] = await t.sql`
      INSERT INTO shelters (slug, name, verification_status, latitude, longitude, capacity_total)
      VALUES ('test-shelter', 'Test Shelter', 'verified', 14.6, 121, 60) RETURNING id`;
    people = {
      admin: await t.person("admin"),
      shelter: await t.person("shelter_manager", { shelter_id: shelter.id }),
      rescuer: await t.person("rescuer"),
      client: await t.person("client"),
    };
    // A case waiting for the rescuer, and an animal for the report form's species search.
    await t.sql`INSERT INTO rescue_reports ${t.sql({
      reporter_id: people.client.id, animal_type: "dog", situation: "injured", urgency: "high", description: "A hurt dog beside the road.",
      latitude: 14.6, longitude: 121, contact_name: "Test", contact_phone: "09171234567",
      status: "assigned", assigned_rescuer_id: people.rescuer.id, assigned_at: new Date(),
    })}`;
    await t.sql`INSERT INTO species (scientific_name, slug, common_name) VALUES ('Malayopython reticulatus', 'malayopython-reticulatus', 'Reticulated python')`;

    const next = fileURLToPath(import.meta.resolve("next/dist/bin/next"));
    web = spawn(process.execPath, [next, "start", "-p", String(port)], {
      cwd: FRONTEND,
      env: { ...process.env, NODE_ENV: "production", BACKEND_URL: `http://127.0.0.1:${t.port}`, APP_URL: base, PAWMAP_DEMO: "" },
    });
    for (const stream of [web.stdout, web.stderr]) stream.on("data", (d) => output.push(String(d)));
    await waitFor(() => fetch(`${base}/login`).then((r) => r.ok, () => false), "the website to start", 60_000);
  } catch (err) {
    await stop();
    throw new Error(`${err.message}\n${output.join("")}\n${t.log.join("")}`);
  }
  return {
    base,
    account: (role) => ({ email: people[role].email, password: people[role].password }),
    stop,
  };
}

export const environment = () => (process.env.BASE_URL ? given() : own());

/**
 * A browser window, signed in as the test account for `role` when one is given. A failed
 * sign-in ends the run: trying again would only count more wrong tries against the account.
 * The cookie choice is made beforehand, so the cookie notice doesn't cover buttons; pass
 * `cookieChoice: null` to see the notice.
 */
export async function session(browser, env, role, contextOptions = {}, { cookieChoice = "necessary" } = {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, ...contextOptions });
  if (cookieChoice) await context.addCookies([{ name: "pawmap_cookies", value: cookieChoice, url: env.base }]);
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  if (role) {
    const { email, password } = env.account(role);
    await page.goto(`${env.base}/login`);
    await page.fill("input[name=email]", email);
    await page.fill("input[name=password]", password);
    await page.click("button[type=submit]");
    try {
      await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
    } catch {
      const said = (await page.locator("[data-sonner-toast], [role=alert]").allInnerTexts()).join(" ").replace(/\s+/g, " ").trim();
      await context.close();
      throw new Error(`Signing in as ${email} didn't work${said ? ` (${said})` : ""}. Stopping here, so the account doesn't collect more failed tries.`);
    }
  }
  return { page, close: () => context.close() };
}
