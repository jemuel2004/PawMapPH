#!/usr/bin/env node
/**
 * Project-local PostgreSQL + PostGIS for development (Windows).
 *
 * Builds a self-contained server under .local/ from an installed PostgreSQL 18
 * plus the official OSGeo PostGIS bundle, so no admin rights are needed and any
 * system-wide PostgreSQL service is left untouched.
 *
 *   npm run db:setup -w backend    copy binaries, add PostGIS, init cluster, create db
 *   npm run db:start -w backend    start the server in the background, no window (no-op when already running)
 *   node src/database/local-db.mjs ensure   start only if the local cluster exists (used by predev)
 *   npm run db:stop -w backend     stop the server
 *   npm run db:status -w backend   print server status
 *   npm run db:psql -w backend     open psql as the app user
 *
 * Environment overrides:
 *   PG_INSTALL_DIR      PostgreSQL 18 install to copy from (default C:\Program Files\PostgreSQL\18)
 *   POSTGIS_BUNDLE_DIR  an already extracted postgis-bundle folder (skips the download)
 *   LOCAL_PG_PORT       port for the local server (default 5433)
 */
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// This file lives in backend/src/database; the cluster stays at the repository root.
const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = path.resolve(BACKEND, "..");
const LOCAL = path.join(ROOT, ".local");
const PGHOME = path.join(LOCAL, "pgsql");
const PGDATA = path.join(LOCAL, "pgdata");
const LOGFILE = path.join(LOCAL, "postgres.log");
const SECRETS = path.join(LOCAL, "credentials.json");
const PORT = Number(process.env.LOCAL_PG_PORT || 5433);
const PG_SOURCE = process.env.PG_INSTALL_DIR || "C:\\Program Files\\PostgreSQL\\18";
const POSTGIS_URL =
  "https://download.osgeo.org/postgis/windows/pg18/postgis-bundle-pg18-3.6.2x64.zip";

const bin = (name) => path.join(PGHOME, "bin", `${name}.exe`);

function serverEnv() {
  const projDir = path.join(PGHOME, "share", "contrib", "postgis-3.6", "proj");
  return {
    ...process.env,
    PATH: `${path.join(PGHOME, "bin")}${path.delimiter}${process.env.PATH}`,
    PROJ_LIB: projDir,
    PROJ_DATA: projDir,
    GDAL_DATA: path.join(PGHOME, "gdal-data"),
  };
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { stdio: "inherit", env: serverEnv(), ...opts });
  if (res.status !== 0 && !opts.allowFail) {
    throw new Error(`${path.basename(cmd)} ${args.join(" ")} exited with ${res.status}`);
  }
  return res;
}

function readSecrets() {
  return fs.existsSync(SECRETS) ? JSON.parse(fs.readFileSync(SECRETS, "utf8")) : null;
}

function isRunning() {
  if (!fs.existsSync(PGDATA)) return false;
  const res = spawnSync(bin("pg_ctl"), ["status", "-D", PGDATA], { env: serverEnv() });
  return res.status === 0;
}

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status}) for ${url}`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}

async function preparePostgis() {
  if (fs.existsSync(path.join(PGHOME, "lib", "postgis-3.dll"))) return;

  let bundleDir = process.env.POSTGIS_BUNDLE_DIR;
  if (!bundleDir) {
    const dlDir = path.join(LOCAL, "downloads");
    fs.mkdirSync(dlDir, { recursive: true });
    const zip = path.join(dlDir, path.basename(POSTGIS_URL));
    if (!fs.existsSync(zip)) {
      console.log(`Downloading PostGIS bundle (~120 MB)…`);
      await download(POSTGIS_URL, zip);
    }
    const expected = (await (await fetch(`${POSTGIS_URL}.md5`)).text()).split(/\s+/)[0].trim();
    const actual = createHash("md5").update(fs.readFileSync(zip)).digest("hex");
    if (expected.toLowerCase() !== actual) {
      fs.rmSync(zip);
      throw new Error(`PostGIS bundle checksum mismatch (expected ${expected}, got ${actual})`);
    }
    const extractDir = path.join(dlDir, "postgis");
    fs.rmSync(extractDir, { recursive: true, force: true });
    fs.mkdirSync(extractDir, { recursive: true });
    // Windows' bundled bsdtar extracts .zip; GNU tar from Git Bash cannot.
    const tar = process.platform === "win32" ? "C:\\Windows\\System32\\tar.exe" : "tar";
    run(tar, ["-xf", zip, "-C", extractDir]);
    const inner = fs.readdirSync(extractDir).find((n) => n.startsWith("postgis-bundle"));
    bundleDir = inner ? path.join(extractDir, inner) : extractDir;
  }

  console.log(`Adding PostGIS from ${bundleDir}`);
  for (const part of ["bin", "lib", "share", "gdal-data", "utils"]) {
    const from = path.join(bundleDir, part);
    if (fs.existsSync(from)) {
      fs.cpSync(from, path.join(PGHOME, part), { recursive: true, force: true });
    }
  }
}

function upsertEnvFile(values) {
  const envPath = path.join(BACKEND, ".env.local");
  const existing = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
  const lines = existing.split(/\r?\n/).filter((l) => l.length > 0);
  for (const [key, value] of Object.entries(values)) {
    if (!lines.some((l) => l.startsWith(`${key}=`))) lines.push(`${key}=${value}`);
  }
  fs.writeFileSync(envPath, lines.join("\n") + "\n");
}

async function setup() {
  fs.mkdirSync(LOCAL, { recursive: true });

  if (!fs.existsSync(bin("postgres"))) {
    if (!fs.existsSync(path.join(PG_SOURCE, "bin", "postgres.exe"))) {
      throw new Error(
        `PostgreSQL 18 not found at ${PG_SOURCE}. Install it or set PG_INSTALL_DIR.`,
      );
    }
    console.log(`Copying PostgreSQL binaries from ${PG_SOURCE}`);
    for (const part of ["bin", "lib", "share"]) {
      fs.cpSync(path.join(PG_SOURCE, part), path.join(PGHOME, part), { recursive: true });
    }
  }

  await preparePostgis();

  let secrets = readSecrets();
  if (!secrets) {
    secrets = {
      superuser: "postgres",
      superuserPassword: randomBytes(18).toString("base64url"),
      appUser: "pawmap",
      appPassword: randomBytes(18).toString("base64url"),
      database: "pawmap",
      port: PORT,
    };
    fs.writeFileSync(SECRETS, JSON.stringify(secrets, null, 2));
  }

  if (!fs.existsSync(path.join(PGDATA, "PG_VERSION"))) {
    console.log("Initialising database cluster…");
    const pwFile = path.join(LOCAL, ".initdb-pw");
    fs.writeFileSync(pwFile, secrets.superuserPassword);
    try {
      run(bin("initdb"), [
        "-D", PGDATA,
        "-U", secrets.superuser,
        "--pwfile", pwFile,
        "--auth", "scram-sha-256",
        "-E", "UTF8",
        "--locale-provider", "builtin",
        "--builtin-locale", "C.UTF-8",
        "--locale", "C",
      ]);
    } finally {
      fs.rmSync(pwFile, { force: true });
    }
    fs.appendFileSync(
      path.join(PGDATA, "postgresql.conf"),
      [
        "",
        "# --- PawMap PH local development settings ---",
        `port = ${secrets.port}`,
        "listen_addresses = '127.0.0.1'",
        "max_connections = 60",
        "shared_buffers = 256MB",
        "work_mem = 16MB",
        "maintenance_work_mem = 256MB",
        "max_wal_size = 2GB",
        "timezone = 'Asia/Manila'",
        "log_timezone = 'Asia/Manila'",
        "log_min_duration_statement = 1000",
        "",
      ].join("\n"),
    );
  }

  await start();

  const psqlSuper = (sql, db = "postgres") =>
    run(bin("psql"), ["-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-p", String(secrets.port),
      "-U", secrets.superuser, "-d", db, "-c", sql],
      { env: { ...serverEnv(), PGPASSWORD: secrets.superuserPassword } });

  const exists = spawnSync(bin("psql"), ["-h", "127.0.0.1", "-p", String(secrets.port), "-U",
    secrets.superuser, "-d", "postgres", "-tAc",
    `SELECT 1 FROM pg_database WHERE datname = '${secrets.database}'`],
    { env: { ...serverEnv(), PGPASSWORD: secrets.superuserPassword }, encoding: "utf8" });

  if (!exists.stdout?.trim()) {
    console.log(`Creating role "${secrets.appUser}" and database "${secrets.database}"…`);
    psqlSuper(`CREATE ROLE ${secrets.appUser} LOGIN CREATEDB PASSWORD '${secrets.appPassword}'`);
    psqlSuper(`CREATE DATABASE ${secrets.database} OWNER ${secrets.appUser}`);
  }
  // PostGIS is not a trusted extension, so the superuser installs it once.
  psqlSuper(
    "CREATE EXTENSION IF NOT EXISTS postgis; CREATE EXTENSION IF NOT EXISTS pg_trgm; " +
      "CREATE EXTENSION IF NOT EXISTS citext; CREATE EXTENSION IF NOT EXISTS unaccent;",
    secrets.database,
  );
  // Template with PostGIS so backup restore tests can run as the app user.
  const hasTemplate = spawnSync(bin("psql"), ["-h", "127.0.0.1", "-p", String(secrets.port), "-U",
    secrets.superuser, "-d", "postgres", "-tAc",
    "SELECT 1 FROM pg_database WHERE datname = 'pawmap_template'"],
    { env: { ...serverEnv(), PGPASSWORD: secrets.superuserPassword }, encoding: "utf8" });
  if (!hasTemplate.stdout?.trim()) {
    psqlSuper(`CREATE DATABASE pawmap_template OWNER ${secrets.appUser}`);
  }
  psqlSuper(
    "CREATE EXTENSION IF NOT EXISTS postgis; CREATE EXTENSION IF NOT EXISTS pg_trgm; " +
      "CREATE EXTENSION IF NOT EXISTS citext; CREATE EXTENSION IF NOT EXISTS unaccent;",
    "pawmap_template",
  );

  upsertEnvFile({
    DATABASE_URL: `postgres://${secrets.appUser}:${secrets.appPassword}@127.0.0.1:${secrets.port}/${secrets.database}`,
  });
  console.log("\nLocal PostgreSQL + PostGIS is ready.");
  console.log(`  host 127.0.0.1  port ${secrets.port}  database ${secrets.database}`);
  console.log("  DATABASE_URL written to backend/.env.local");
}

async function start() {
  if (!fs.existsSync(path.join(PGDATA, "PG_VERSION"))) {
    throw new Error("Local cluster not initialised. Run: npm run db:setup");
  }
  if (isRunning()) {
    console.log("Local PostgreSQL is already running.");
    return;
  }
  console.log("Starting local PostgreSQL…");
  // pg_ctl -w returns once the server accepts connections; the server keeps running after.
  // Not `detached`: on Windows that leaves pg_ctl without a console, so the server got a new
  // one, which Windows 11 shows as a blank "cmd.exe" terminal window, and closing that window
  // killed the database. With windowsHide, pg_ctl gets a hidden console of its own that the
  // server inherits, so it outlives this script and the terminal that ran it, with no window.
  const started = spawnSync(bin("pg_ctl"), ["start", "-D", PGDATA, "-l", LOGFILE, "-w", "-t", "60"], {
    env: serverEnv(),
    stdio: "ignore",
    windowsHide: true,
  });
  if (started.error) throw started.error;
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (isRunning()) {
      const ready = spawnSync(bin("pg_isready"), ["-h", "127.0.0.1", "-p", String(PORT)]);
      if (ready.status === 0) {
        console.log(`Local PostgreSQL is running on port ${PORT}.`);
        return;
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`PostgreSQL did not start. See ${LOGFILE}`);
}

function stop() {
  if (!isRunning()) {
    console.log("Local PostgreSQL is not running.");
    return;
  }
  run(bin("pg_ctl"), ["stop", "-D", PGDATA, "-m", "fast"]);
}

const command = process.argv[2] || "status";
try {
  switch (command) {
    case "setup":
      await setup();
      break;
    case "start":
      await start();
      break;
    case "ensure":
      if (fs.existsSync(path.join(PGDATA, "PG_VERSION"))) await start();
      break;
    case "stop":
      stop();
      break;
    case "status":
      console.log(isRunning() ? `running on port ${PORT}` : "stopped");
      break;
    case "psql": {
      const s = readSecrets();
      if (!s) throw new Error("No local credentials. Run: npm run db:setup");
      run(bin("psql"), ["-h", "127.0.0.1", "-p", String(s.port), "-U", s.appUser, "-d", s.database],
        { env: { ...serverEnv(), PGPASSWORD: s.appPassword } });
      break;
    }
    default:
      console.error(`Unknown command "${command}"`);
      process.exit(1);
  }
} catch (err) {
  console.error(`\n${err.message}`);
  process.exit(1);
}
