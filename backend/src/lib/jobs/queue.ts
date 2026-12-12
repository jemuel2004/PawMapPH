import { sql, takeTurns, type Db, type Tx } from "@/config/database";

export type JobType = "import" | "duplicate_scan" | "backup" | "refresh_stats" | "enrich_species" | "species_photos";

/** Queues background work for the worker process (npm run worker). */
export async function enqueueJob(
  type: JobType,
  payload: Record<string, unknown>,
  createdBy: string | null,
  db: Db = sql,
) {
  const [job] = await db<{ id: number }[]>`
    INSERT INTO jobs (type, payload, created_by) VALUES (${type}, ${db.json(payload as never)}, ${createdBy})
    RETURNING id`;
  await db`SELECT pg_notify('pawmap_jobs', ${String(job.id)})`;
  return job.id;
}

/**
 * Runs `start` unless this kind of job is already waiting or running, in which case it answers
 * null. Two people pressing the same button at once start one job, not two.
 */
export function oneAtATime<T>(type: JobType, start: (tx: Tx) => Promise<T>): Promise<T | null> {
  return sql.begin(async (tx) => {
    await takeTurns(tx, `job:${type}`);
    const [running] = await tx`SELECT 1 FROM jobs WHERE type = ${type} AND status IN ('queued', 'running')`;
    return running ? null : start(tx);
  }) as Promise<T | null>;
}
