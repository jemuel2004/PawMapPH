import { sql } from "@/config/database";
import { runBackup, verifyBackup } from "@/lib/backup";
import { detectObservationDuplicates, detectRescueDuplicates } from "@/lib/duplicates";
import { enrichSpecies, fillSpeciesPhotos } from "@/lib/enrich";
import { runObservationImport } from "@/lib/imports/pipeline";
import { getSettings } from "@/lib/settings";
import type { JobType } from "./queue";

export type JobRecord = {
  id: number;
  type: JobType;
  payload: Record<string, unknown>;
  created_by: string | null;
};

type Progress = (fraction: number, message?: string) => Promise<void>;
type Handler = (payload: Record<string, unknown>, progress: Progress) => Promise<unknown>;

const HANDLERS: Record<JobType, Handler> = {
  import: (payload, progress) => runObservationImport(Number(payload.importJobId), progress),

  duplicate_scan: async (payload, progress) => {
    const s = await getSettings();
    if (payload.entity === "rescue_report") {
      await progress(0.2, "Comparing open rescue reports…");
      const flagged = await detectRescueDuplicates({
        radiusM: s["duplicates.rescue_radius_m"], hours: s["duplicates.rescue_hours"],
      });
      return { flagged };
    }
    await progress(0.1, "Comparing animal records by species, date and distance…");
    const flagged = await detectObservationDuplicates({
      radiusM: s["duplicates.observation_radius_m"], days: s["duplicates.observation_days"],
    });
    return { flagged };
  },

  refresh_stats: async (_payload, progress) => {
    await progress(0.2, "Assigning administrative areas to unplaced records…");
    await sql`SELECT assign_observation_areas(NULL)`;
    await progress(0.7, "Recounting species observations…");
    await sql`SELECT refresh_species_stats()`;
    return { ok: true };
  },

  backup: async (payload, progress) => {
    if (payload.verify) {
      await progress(0.1, "Restoring the backup into a scratch database…");
      return verifyBackup(Number(payload.backupId));
    }
    await progress(0.1, "Writing database dump…");
    return runBackup(Number(payload.backupId));
  },

  enrich_species: (payload, progress) => enrichSpecies(Number(payload.limit ?? 300), progress),

  species_photos: (_payload, progress) => fillSpeciesPhotos(progress),
};

export async function runJob(job: JobRecord) {
  const progress: Progress = async (fraction, message) => {
    await sql`UPDATE jobs SET progress = ${fraction}, message = ${message ?? null} WHERE id = ${job.id}`;
  };
  const handler = HANDLERS[job.type];
  try {
    if (!handler) throw new Error(`Unknown job type "${job.type}"`);
    const result = await handler(job.payload, progress);
    await sql`
      UPDATE jobs SET status = 'completed', progress = 1, message = 'Finished',
             result = ${sql.json((result ?? {}) as never)}, finished_at = now()
       WHERE id = ${job.id}`;
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await sql`UPDATE jobs SET status = 'failed', message = ${message.slice(0, 2000)}, finished_at = now() WHERE id = ${job.id}`;
    console.error(`[worker] job ${job.id} (${job.type}) failed:`, message);
    return false;
  }
}
