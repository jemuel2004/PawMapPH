import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { sql, type Db } from "@/config/database";

export const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR ?? path.join(process.cwd(), "backups"));

/** pg_dump / pg_restore location: PG_BIN_DIR, the project-local server, or PATH. */
function pgBin(tool: "pg_dump" | "pg_restore") {
  const exe = process.platform === "win32" ? `${tool}.exe` : tool;
  const candidates = [
    process.env.PG_BIN_DIR,
    // The project-local server lives at the monorepo root (npm scripts run from backend/).
    path.join(process.cwd(), "..", ".local", "pgsql", "bin"),
  ].filter(Boolean) as string[];
  for (const dir of candidates) {
    const full = path.join(dir, exe);
    if (fs.existsSync(full)) return full;
  }
  return exe;
}

function run(cmd: string, args: string[], env: NodeJS.ProcessEnv) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(cmd, args, { env, windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

/**
 * The restore plan for a dump, minus extensions and PostGIS's spatial_ref_sys
 * data. Both belong to the superuser; every PawMap database already has the
 * extensions (see src/database/local-db.mjs), so restores run as the app role.
 */
async function restoreList(file: string, env: NodeJS.ProcessEnv) {
  const { code, stdout, stderr } = await run(pgBin("pg_restore"), ["--list", file], env);
  if (code !== 0) throw new Error(`The backup file can't be read: ${stderr.slice(0, 500)}`);
  const list = path.join(BACKUP_DIR, `.restore-${process.pid}-${Date.now()}.list`);
  const lines = stdout.split(/\r?\n/).filter((l) => !/TABLE DATA public spatial_ref_sys| EXTENSION /.test(l));
  fs.writeFileSync(list, lines.join("\n"));
  return list;
}

function connectionEnv(url: string) {
  const u = new URL(url);
  return {
    ...process.env,
    PGHOST: u.hostname,
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: u.pathname.slice(1),
  };
}

export function backupFileName(date = new Date()) {
  const stamp = date.toISOString().replace(/[:T]/g, "-").replace(/\..+$/, "");
  return `pawmap-${stamp}.dump`;
}

/** Writes a compressed custom-format dump of the whole database. */
export async function runBackup(backupId: number) {
  const [b] = await sql<{ file_name: string }[]>`SELECT file_name FROM backups WHERE id = ${backupId}`;
  if (!b) throw new Error(`Backup ${backupId} not found`);
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const file = path.join(BACKUP_DIR, b.file_name);
  const env = connectionEnv(process.env.DATABASE_URL!);
  const { code, stderr } = await run(pgBin("pg_dump"), ["--format=custom", "--no-owner", "--compress=6", `--file=${file}`], env);
  if (code !== 0) {
    await sql`UPDATE backups SET status = 'failed', error_message = ${stderr.slice(0, 2000)}, finished_at = now() WHERE id = ${backupId}`;
    throw new Error(`pg_dump failed: ${stderr.slice(0, 500)}`);
  }
  const size = fs.statSync(file).size;
  await sql`
    UPDATE backups SET status = 'completed', file_path = ${file}, byte_size = ${size}, finished_at = now()
    WHERE id = ${backupId}`;
  return { file, size };
}

const CHECK_TABLES = [
  "users", "observations", "species", "rescue_reports", "lost_found_reports", "shelters",
  "vet_services", "shelter_animals", "adoption_applications", "audit_logs",
] as const;

/**
 * Proves a backup can be restored: restores it into a scratch database and
 * compares row counts with the live database. The scratch database is
 * created from `pawmap_template` (which has PostGIS) and dropped afterwards.
 */
export async function verifyBackup(backupId: number) {
  const [b] = await sql<{ file_path: string; status: string }[]>`SELECT file_path, status FROM backups WHERE id = ${backupId}`;
  if (!b || b.status !== "completed") throw new Error("Only completed backups can be verified");
  if (!fs.existsSync(b.file_path)) throw new Error("The backup file is missing from disk");

  const scratch = "pawmap_restore_check";
  const live = new URL(process.env.DATABASE_URL!);
  const scratchUrl = new URL(live.toString());
  scratchUrl.pathname = `/${scratch}`;

  await sql.unsafe(`DROP DATABASE IF EXISTS ${scratch}`);
  try {
    await sql.unsafe(`CREATE DATABASE ${scratch} TEMPLATE pawmap_template`);
  } catch (err) {
    // PostgreSQL can't copy a template while anyone is connected to it, and a database
    // browser left open on it is the usual culprit. Without the template the scratch
    // database would lack PostGIS and the restore would fail with a confusing error.
    if (/being accessed by other users/.test((err as Error).message)) {
      throw new Error(
        "pawmap_template is open in another program (often pgAdmin or DBeaver). Disconnect from that database and try again.",
      );
    }
    await sql.unsafe(`CREATE DATABASE ${scratch}`);
  }

  const started = Date.now();
  try {
    const env = connectionEnv(scratchUrl.toString());
    const list = await restoreList(b.file_path, env);
    try {
      const { code, stderr } = await run(pgBin("pg_restore"), ["--no-owner", "--no-comments", "--exit-on-error", `--use-list=${list}`, `--dbname=${scratch}`, b.file_path], env);
      if (code !== 0) throw new Error(`pg_restore failed: ${stderr.slice(0, 800)}`);
    } finally {
      fs.rmSync(list, { force: true });
    }

    const restored = postgres(scratchUrl.toString(), { max: 1, onnotice: () => {} });
    const comparison: { table: string; live: number; restored: number; match: boolean }[] = [];
    try {
      for (const table of CHECK_TABLES) {
        const [l] = await sql.unsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${table}`);
        const [r] = await restored.unsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${table}`);
        comparison.push({ table, live: l.n, restored: r.n, match: l.n === r.n });
      }
    } finally {
      await restored.end({ timeout: 5 });
    }
    const result = {
      ok: true,
      seconds: Math.round((Date.now() - started) / 1000),
      tables: comparison,
      note: "Counts can differ when records changed after the backup was taken.",
    };
    await sql`UPDATE backups SET verified_at = now(), verify_result = ${sql.json(result)} WHERE id = ${backupId}`;
    return result;
  } catch (err) {
    const result = { ok: false, error: err instanceof Error ? err.message : String(err) };
    await sql`UPDATE backups SET verified_at = now(), verify_result = ${sql.json(result)} WHERE id = ${backupId}`;
    throw err;
  } finally {
    await sql.unsafe(`DROP DATABASE IF EXISTS ${scratch}`).catch(() => {});
  }
}

/** Records a backup and queues the worker job that writes it. */
export type BackupKind = "manual" | "scheduled" | "command_line" | "pre_restore";

export async function queueBackup(createdBy: string | null, kind: BackupKind = "manual", db: Db = sql) {
  const { enqueueJob } = await import("@/lib/jobs/queue");
  const name = backupFileName();
  const [b] = await db<{ id: number }[]>`
    INSERT INTO backups (file_name, file_path, created_by, kind) VALUES (${name}, ${path.join(BACKUP_DIR, name)}, ${createdBy}, ${kind})
    RETURNING id`;
  await enqueueJob("backup", { backupId: b.id }, createdBy, db);
  return b.id;
}

/** Deletes the oldest completed backups beyond `keep`, files included. */
export async function pruneBackups(keep: number) {
  const old = await sql<{ id: number; file_path: string }[]>`
    SELECT id, file_path FROM backups WHERE status = 'completed'
     ORDER BY created_at DESC OFFSET ${Math.max(1, keep)}`;
  for (const b of old) {
    if (b.file_path.startsWith(BACKUP_DIR)) fs.rmSync(b.file_path, { force: true });
    await sql`DELETE FROM backups WHERE id = ${b.id}`;
  }
  // Failed attempts leave no useful file; keep their rows for a month as a record.
  await sql`DELETE FROM backups WHERE status = 'failed' AND created_at < now() - interval '30 days'`;
  return old.length;
}

/**
 * Restores a dump over the live database (drops and recreates every object
 * in the dump). Only used from the command line: npm run db:restore.
 */
export async function restoreBackup(file: string, databaseUrl = process.env.DATABASE_URL!) {
  if (!fs.existsSync(file)) throw new Error(`Backup file not found: ${file}`);
  const env = connectionEnv(databaseUrl);
  const list = await restoreList(file, env);
  try {
    const { code, stderr } = await run(pgBin("pg_restore"), ["--clean", "--if-exists", "--no-owner", "--no-comments", "--single-transaction", "--exit-on-error", `--use-list=${list}`, `--dbname=${env.PGDATABASE}`, file], env);
    if (code !== 0) throw new Error(`pg_restore failed: ${stderr.slice(0, 2000)}`);
  } finally {
    fs.rmSync(list, { force: true });
  }
}

export const WORKER_HEARTBEAT_KEY = "worker.heartbeat";

/** Whether a worker has checked in during the last 90 seconds. */
export async function workerStatus() {
  const [row] = await sql<{ value: { id: string } | null; updated_at: Date }[]>`
    SELECT value, updated_at FROM system_settings WHERE key = ${WORKER_HEARTBEAT_KEY}`;
  const online = Boolean(row && Date.now() - new Date(row.updated_at).getTime() < 90_000);
  return { online, lastSeen: row?.updated_at ?? null, id: row?.value?.id ?? null };
}
