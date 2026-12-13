/**
 * Background worker: imports, duplicate scans, backups, statistics refresh,
 * species enrichment and outgoing email. Jobs are claimed with FOR UPDATE SKIP
 * LOCKED, and the worker wakes immediately on NOTIFY pawmap_jobs (or polls every
 * 5 seconds). Email is sent beside the jobs, so a long import doesn't hold it up.
 *
 *   npm run worker      (npm run dev starts it alongside Next.js)
 */
import os from "node:os";
import { pruneChallenges } from "@/lib/auth/challenge";
import { pruneAttempts } from "@/lib/auth/throttle";
import { pruneBackups, queueBackup, WORKER_HEARTBEAT_KEY } from "@/lib/backup";
import { sql } from "@/config/database";
import { pruneOutbox, startOutbox } from "@/lib/email/outbox";
import { runJob, type JobRecord } from "@/lib/jobs/handlers";
import { getSettings } from "@/lib/settings";
import { storage } from "@/lib/storage";

const WORKER_ID = `${os.hostname()}:${process.pid}`;
let stopping = false;
let wake: (() => void) | null = null;
let stopOutbox = () => {};

async function claim() {
  const [job] = await sql<JobRecord[]>`
    UPDATE jobs SET status = 'running', started_at = now(), attempts = attempts + 1,
                    locked_by = ${WORKER_ID}, progress = 0, message = 'Starting…'
     WHERE id = (
       SELECT id FROM jobs
        WHERE status = 'queued' AND run_after <= now()
        ORDER BY id
        FOR UPDATE SKIP LOCKED
        LIMIT 1)
    RETURNING id, type, payload, created_by`;
  return job;
}

async function maintenance() {
  await sql`DELETE FROM sessions WHERE expires_at < now()`;
  await pruneAttempts();
  await pruneChallenges();
  await pruneOutbox();
  const orphans = await sql<{ id: string; storage_key: string }[]>`
    SELECT id, storage_key FROM attachments WHERE entity_id IS NULL AND created_at < now() - interval '1 day'`;
  for (const o of orphans) {
    await storage.delete(o.storage_key).catch(() => {});
    await sql`DELETE FROM attachments WHERE id = ${o.id}`;
  }
  if (orphans.length) console.log(`[worker] removed ${orphans.length} abandoned upload(s)`);
  // Images whose record was never saved (the API stopped half way): they'd only take up database space.
  await sql`
    DELETE FROM stored_files f
     WHERE f.created_at < now() - interval '1 day' AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.storage_key = f.key)`;

  const settings = await getSettings();
  if (settings["backups.daily"]) {
    const [recent] = await sql`
      SELECT 1 FROM backups WHERE status IN ('running', 'completed') AND created_at > now() - interval '23 hours' LIMIT 1`;
    if (!recent) {
      const id = await queueBackup(null, "scheduled");
      console.log(`[worker] queued daily backup #${id}`);
    }
  }
  const pruned = await pruneBackups(settings["backups.keep"]);
  if (pruned) console.log(`[worker] removed ${pruned} old backup(s)`);
}

async function heartbeat() {
  await sql`
    INSERT INTO system_settings (key, value, updated_at) VALUES (${WORKER_HEARTBEAT_KEY}, ${sql.json({ id: WORKER_ID })}, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
}

/**
 * Waits for the database to accept connections. The worker often starts at the
 * same moment as the database (npm run dev, a server reboot, Docker), so a
 * refused connection at startup is retried for up to two minutes instead of
 * stopping the worker.
 */
async function waitForDatabase() {
  const deadline = Date.now() + 120_000;
  for (let attempt = 1; ; attempt++) {
    try {
      await sql`SELECT 1`;
      if (attempt > 1) console.log("[worker] database is up");
      return;
    } catch (err) {
      const code = (err as { code?: string }).code;
      const retryable = code === "ECONNREFUSED" || code === "ECONNRESET" || code === "57P03"; // 57P03: the database is starting up
      if (!retryable || Date.now() > deadline) throw err;
      if (attempt === 1) console.log("[worker] waiting for the database to start…");
      await new Promise((r) => setTimeout(r, Math.min(1000 * attempt, 5000)));
    }
  }
}

async function main() {
  await waitForDatabase();
  // A previous worker that died mid-job leaves rows in "running"; surface that honestly.
  const interrupted = await sql`
    UPDATE jobs SET status = 'failed', finished_at = now(),
           message = 'Interrupted because the worker stopped before this job finished. Start it again.'
     WHERE status = 'running' RETURNING id`;
  await sql`
    UPDATE import_jobs SET status = 'failed', finished_at = now(),
           error_message = 'Interrupted because the worker stopped. Run the import again; re-importing is safe.'
     WHERE status = 'running'`;
  await sql`
    UPDATE backups SET status = 'failed', finished_at = now(), error_message = 'Interrupted because the worker stopped.'
     WHERE status = 'running'
       AND id IN (SELECT (payload->>'backupId')::int FROM jobs WHERE type = 'backup' AND id = ANY(${interrupted.map((j) => j.id)}) AND NOT payload ? 'verify')`;
  if (interrupted.count) console.log(`[worker] marked ${interrupted.count} interrupted job(s) as failed`);

  await sql.listen("pawmap_jobs", () => wake?.());
  stopOutbox = await startOutbox();
  console.log(`[worker] ready (${WORKER_ID})`);

  let lastMaintenance = 0;
  let lastBeat = 0;
  while (!stopping) {
    if (Date.now() - lastBeat > 30_000) {
      await heartbeat().catch(() => {});
      lastBeat = Date.now();
    }
    if (Date.now() - lastMaintenance > 60 * 60_000) {
      await maintenance().catch((e) => console.error("[worker] maintenance failed", e));
      lastMaintenance = Date.now();
    }
    const job = await claim().catch((e) => {
      console.error("[worker] could not claim a job:", e.message);
      return undefined;
    });
    if (!job) {
      await new Promise<void>((resolve) => {
        wake = resolve;
        setTimeout(resolve, 5000);
      });
      wake = null;
      continue;
    }
    console.log(`[worker] job ${job.id} (${job.type}) started`);
    const ok = await runJob(job);
    console.log(`[worker] job ${job.id} ${ok ? "finished" : "failed"}`);
  }
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    stopping = true;
    stopOutbox();
    wake?.();
    await sql.end({ timeout: 5 }).catch(() => {});
    process.exit(0);
  });
}

main().catch((err) => {
  console.error("[worker] fatal:", err);
  process.exit(1);
});
