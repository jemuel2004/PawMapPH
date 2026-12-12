// Starts everything a test file needs, apart from the real system: a throwaway database
// with all migrations applied, an API (and, on request, a worker) of its own, and a small
// mail server that keeps what it receives. The development database, its accounts and the
// outside world are never touched. Everything is removed again by stop().
import { spawn } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

const BACKEND = path.resolve(import.meta.dirname, "..", "..");

function databaseUrl() {
  const file = path.join(BACKEND, ".env.local");
  if (!process.env.DATABASE_URL && fs.existsSync(file)) process.loadEnvFile(file);
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL (or run npm run db:setup) to run the tests.");
  return new URL(process.env.DATABASE_URL);
}

/** Runs a TypeScript file from the backend to completion. */
function run(file, env) {
  return new Promise((resolve, reject) => {
    let output = "";
    const child = spawn(process.execPath, ["--import", "tsx", file], { cwd: BACKEND, env });
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("exit", (code) => (code === 0 ? resolve(output) : reject(new Error(`${file} failed:\n${output}`))));
  });
}

/** A mail server that accepts everything and keeps it. Set `refuse` to make it turn messages down. */
async function startMailServer() {
  const mail = { messages: [], refuse: false };
  const server = net.createServer((socket) => {
    let pending = "";
    let data = null;
    let to = "";
    const say = (line) => socket.write(`${line}\r\n`);
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      pending += chunk.toString("utf8");
      for (let end = pending.indexOf("\r\n"); end >= 0; end = pending.indexOf("\r\n")) {
        const line = pending.slice(0, end);
        pending = pending.slice(end + 2);
        if (data !== null) {
          if (line !== ".") {
            data += `${line.startsWith("..") ? line.slice(1) : line}\n`;
            continue;
          }
          // Undo quoted-printable line breaks and escapes so tests can read the text.
          const raw = data.replace(/=\n/g, "").replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
          mail.messages.push({ to, raw, subject: /^Subject: (.*)$/m.exec(raw)?.[1] ?? "" });
          data = null;
          say("250 kept");
        } else if (/^(EHLO|HELO)/i.test(line)) say("250 test");
        else if (/^RCPT TO:/i.test(line)) {
          to = /<(.+?)>/.exec(line)?.[1] ?? "";
          say(mail.refuse ? "450 not now" : "250 ok");
        } else if (/^DATA/i.test(line)) {
          data = "";
          say("354 go ahead");
        } else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
        else say("250 ok");
      }
    });
    say("220 test mail server");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { mail, port: server.address().port, close: () => server.close() };
}

const freePort = () =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

/** Same format as src/lib/auth/password.ts. */
function hashPassword(password) {
  const salt = randomBytes(16);
  const key = scryptSync(password.normalize("NFKC"), salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return ["scrypt", 16384, 8, 1, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function waitFor(check, what, ms = 10_000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

export async function start({ worker = false, settings = {}, env: extra = {} } = {}) {
  const base = databaseUrl();
  const name = `pawmap_test_${process.pid}_${randomBytes(3).toString("hex")}`;
  const owner = postgres(base.toString(), { max: 1, onnotice: () => {} });
  // The local server keeps a template with PostGIS in it, as only a superuser can install that.
  const [template] = await owner`SELECT 1 FROM pg_database WHERE datname = 'pawmap_template'`;
  await owner.unsafe(`CREATE DATABASE ${name}${template ? " TEMPLATE pawmap_template" : ""}`);
  const url = new URL(base);
  url.pathname = `/${name}`;

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pawmap-test-"));
  const smtp = await startMailServer();
  const port = await freePort();
  const env = {
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: url.toString(),
    HOST: "127.0.0.1",
    PORT: String(port),
    APP_URL: "http://localhost:3000",
    STORAGE_DIR: path.join(folder, "storage"),
    BACKUP_DIR: path.join(folder, "backups"),
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(smtp.port),
    SMTP_USER: "",
    MAIL_FROM: "PawMap Test <no-reply@pawmap.org.ph>",
    // Nothing listens here, so no test can reach a public map service.
    PHOTON_URL: "http://127.0.0.1:9",
    NOMINATIM_URL: "http://127.0.0.1:9",
    OSRM_URL: "http://127.0.0.1:9",
    ...extra,
  };

  const children = [];
  const sql = postgres(url.toString(), { max: 4, onnotice: () => {} });
  async function stop() {
    await Promise.all(children.map((c) => new Promise((done) => (c.exitCode !== null ? done() : (c.once("exit", done), c.kill())))));
    await sql.end({ timeout: 5 });
    smtp.close();
    await owner.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await owner.end({ timeout: 5 });
    fs.rmSync(folder, { recursive: true, force: true });
  }

  const log = [];
  const launch = (file, label) => {
    const child = spawn(process.execPath, ["--import", "tsx", file], { cwd: BACKEND, env });
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (d) => log.push(`[${label}] ${d}`));
    children.push(child);
  };

  try {
    await run("src/database/migrate.ts", env);
    await run("tests/support/reference.ts", env);
    // One square of land (region, province, city, barangay) around Manila to report animals on.
    await sql.unsafe(`
      INSERT INTO regions (code, name, geom) VALUES ('1300000000', 'Test Region', ST_Multi(ST_MakeEnvelope(120.5, 14, 121.5, 15, 4326)));
      INSERT INTO provinces (code, region_code, name, geom) SELECT '1380000000', code, 'Test Province', geom FROM regions;
      INSERT INTO cities (code, province_code, region_code, name, kind, geom) SELECT '1380600000', code, region_code, 'Test City', 'city', geom FROM provinces;
      INSERT INTO barangays (code, city_code, name, geom) SELECT '1380600001', code, 'Test Barangay', geom FROM cities;`);
    // The worker would otherwise start with a backup of the test database.
    for (const [key, value] of Object.entries({ "backups.daily": false, ...settings })) {
      await sql`INSERT INTO system_settings (key, value) VALUES (${key}, ${sql.json(value)})`;
    }
    launch("src/server.ts", "api");
    if (worker) launch("src/worker.ts", "worker");
    await waitFor(() => fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok, () => false), "the API to start", 30_000);
  } catch (err) {
    await stop();
    throw new Error(`${err.message}\n${log.join("")}`);
  }

  /** One visitor: keeps cookies like a browser, and can come from any address. */
  function browser({ ip = "203.0.113.10", agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36" } = {}) {
    const jar = new Map();
    async function call(method, route, body, headers = {}) {
      const json = body && !(body instanceof FormData);
      const res = await fetch(`http://127.0.0.1:${port}/api${route}`, {
        method,
        redirect: "manual",
        headers: {
          "x-forwarded-for": ip,
          "user-agent": agent,
          ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {}),
          ...(json ? { "content-type": "application/json" } : {}),
          ...headers,
        },
        body: json ? JSON.stringify(body) : body,
      });
      for (const cookie of res.headers.getSetCookie()) {
        const [pair, ...attributes] = cookie.split(";");
        const [key, value] = [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)];
        const expires = attributes.find((a) => /^\s*expires=/i.test(a));
        if (!value || (expires && new Date(expires.split("=")[1]) < new Date())) jar.delete(key);
        else jar.set(key, value);
      }
      const data = (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null;
      return { status: res.status, data, res };
    }
    return {
      jar,
      get: (route, headers) => call("GET", route, undefined, headers),
      post: (route, body = {}, headers) => call("POST", route, body, headers),
      put: (route, body = {}) => call("PUT", route, body),
      patch: (route, body = {}) => call("PATCH", route, body),
      delete: (route, body) => call("DELETE", route, body),
      signIn: (email, password) => call("POST", "/auth/login", { email, password }),
    };
  }

  const PASSWORD = "Correct-horse-7";
  let people = 0;
  /** Adds an account straight to the database. Every account has the same password. */
  async function person(role = "client", values = {}) {
    const row = {
      email: `${role.replace("_", "-")}${++people}@pawmap.org.ph`,
      full_name: `Test ${role.replace("_", " ")} ${people}`,
      password_hash: hashPassword(PASSWORD),
      role,
      ...values,
    };
    const [user] = await sql`INSERT INTO users ${sql(row)} RETURNING id, email::text, full_name, role`;
    if (role === "rescuer") await sql`INSERT INTO rescuer_profiles (user_id) VALUES (${user.id})`;
    return { ...user, password: PASSWORD };
  }

  /** A browser signed in as a new account of this kind. */
  async function signedIn(role, values, visitor) {
    const user = await person(role, values);
    const b = browser(visitor);
    const { status, data } = await b.signIn(user.email, user.password);
    if (status !== 200 || !data.ok) throw new Error(`sign-in failed: ${JSON.stringify(data)}`);
    return { ...b, user };
  }

  return { sql, port, mail: smtp.mail, mailPort: smtp.port, storage: env.STORAGE_DIR, browser, person, signedIn, log, stop, PASSWORD };
}
