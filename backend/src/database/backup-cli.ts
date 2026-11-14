/**
 * Database backup and recovery from the command line.
 *
 *   npm run db:backup                      write a new backup now
 *   npm run db:backup -- --list            list backups
 *   npm run db:verify-backup               restore the latest backup into a scratch database and compare counts
 *   npm run db:verify-backup -- 12         verify backup #12
 *   npm run db:restore -- <id|file> --yes  replace the live database with a backup
 *
 * A restore first writes a safety backup of the current database, so it can
 * be undone with another restore. The worker does not need to be running.
 */
import fs from "node:fs";
import path from "node:path";
import { BACKUP_DIR, backupFileName, restoreBackup, runBackup, verifyBackup, type BackupKind } from "@/lib/backup";
import { sql } from "@/config/database";
import { formatBytes } from "@pawmap/shared/format";

type Row = { id: number; file_name: string; file_path: string; byte_size: number | null; status: string; created_at: Date; verified_at: Date | null; verify_result: { ok?: boolean } | null };

async function create(kind: BackupKind = "command_line") {
  const name = backupFileName();
  const [b] = await sql<{ id: number }[]>`
    INSERT INTO backups (file_name, file_path, kind) VALUES (${name}, ${path.join(BACKUP_DIR, name)}, ${kind}) RETURNING id`;
  const started = Date.now();
  const { file, size } = await runBackup(b.id);
  console.log(`Backup #${b.id} written to ${file} — ${formatBytes(size)} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  return { id: b.id, file };
}

async function list() {
  const rows = await sql<Row[]>`SELECT * FROM backups ORDER BY created_at DESC LIMIT 30`;
  if (!rows.length) return console.log("No backups yet. Run: npm run db:backup");
  for (const r of rows) {
    const verified = r.verified_at ? (r.verify_result?.ok ? "verified" : "verification failed") : "not verified";
    const onDisk = fs.existsSync(r.file_path) ? "" : " (file missing)";
    console.log(`#${String(r.id).padEnd(4)} ${r.created_at.toISOString().slice(0, 16).replace("T", " ")}  ${r.status.padEnd(9)} ${formatBytes(r.byte_size ?? 0).padStart(9)}  ${verified}  ${r.file_name}${onDisk}`);
  }
}

async function findBackup(arg: string | undefined) {
  if (!arg || arg === "latest") {
    const [r] = await sql<Row[]>`SELECT * FROM backups WHERE status = 'completed' ORDER BY created_at DESC LIMIT 1`;
    if (!r) throw new Error("There are no completed backups. Run: npm run db:backup");
    return r;
  }
  if (/^\d+$/.test(arg)) {
    const [r] = await sql<Row[]>`SELECT * FROM backups WHERE id = ${Number(arg)}`;
    if (!r) throw new Error(`Backup #${arg} not found`);
    return r;
  }
  return null;
}

async function verify(arg: string | undefined) {
  const b = await findBackup(arg);
  if (!b) throw new Error("Pass a backup number or nothing for the latest");
  console.log(`Verifying backup #${b.id} (${b.file_name}) by restoring it into a scratch database…`);
  const result = await verifyBackup(b.id);
  for (const t of result.tables) console.log(`  ${t.match ? "ok  " : "DIFF"} ${t.table.padEnd(24)} live ${String(t.live).padStart(8)}  restored ${String(t.restored).padStart(8)}`);
  console.log(`Restore succeeded in ${result.seconds} s. ${result.note}`);
}

async function restore(arg: string | undefined, yes: boolean) {
  if (!arg) throw new Error("Pass a backup number or a .dump file path");
  const b = await findBackup(arg);
  const file = b ? b.file_path : path.resolve(arg);
  if (!fs.existsSync(file)) throw new Error(`Backup file not found: ${file}`);
  if (!yes) {
    console.log(`This replaces the entire live database with ${path.basename(file)}.`);
    console.log("A safety backup of the current data is written first. Run again with --yes to continue.");
    process.exitCode = 1;
    return;
  }
  const safety = await create("pre_restore");
  console.log(`Restoring ${file}…`);
  const started = Date.now();
  await restoreBackup(file);
  // The restored backups table predates the safety copy; record it again so it shows in the admin.
  await sql`
    INSERT INTO backups (file_name, file_path, byte_size, status, finished_at, kind)
    SELECT ${path.basename(safety.file)}, ${safety.file}, ${fs.statSync(safety.file).size}, 'completed', now(), 'pre_restore'
     WHERE NOT EXISTS (SELECT 1 FROM backups WHERE file_path = ${safety.file})`;
  console.log(`Restored in ${((Date.now() - started) / 1000).toFixed(1)} s. To undo: npm run db:restore -- "${safety.file}" --yes`);
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const args = rest.filter((a) => !a.startsWith("--"));
  const flags = new Set(rest.filter((a) => a.startsWith("--")));
  if (cmd === "create") await (flags.has("--list") ? list() : create());
  else if (cmd === "list") await list();
  else if (cmd === "verify") await verify(args[0]);
  else if (cmd === "restore") await restore(args[0], flags.has("--yes"));
  else console.log("Usage: backup-cli <create|list|verify [id]|restore <id|file> --yes>  (npm run db:backup / db:verify-backup / db:restore -w backend)");
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => sql.end({ timeout: 5 }));
