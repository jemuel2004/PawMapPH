import { sql, type Db } from "@/config/database";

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
