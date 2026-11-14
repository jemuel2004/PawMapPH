import fs from "node:fs";
import path from "node:path";
import { sql } from "@/config/database";
import { runObservationImport } from "@/lib/imports/pipeline";
import { storage } from "@/lib/storage";
import { sourceId } from "./reference";

/** Imports data/raw/gbif-ph-animals.csv through the same pipeline admins use. */
export async function importGbif(adminId: string) {
  const file = path.join(process.cwd(), "data", "raw", "gbif-ph-animals.csv");
  if (!fs.existsSync(file)) {
    console.log("  (skipped: run `npm run data:gbif` to download the GBIF dataset first)");
    return null;
  }
  const src = await sourceId("gbif-ph-animals");
  const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM observations WHERE source_id = ${src}`;
  if (n > 0) {
    console.log(`  (skipped: ${n.toLocaleString()} GBIF records already imported)`);
    return null;
  }
  const key = `imports/setup/gbif-ph-animals-${Date.now()}.csv`;
  const size = await storage.putStream(key, fs.createReadStream(file));
  const meta = path.join(process.cwd(), "data", "raw", "gbif-ph-animals.meta.json");
  const retrievedAt = fs.existsSync(meta) ? JSON.parse(fs.readFileSync(meta, "utf8")).retrievedAt : null;
  const [job] = await sql<{ id: number }[]>`
    INSERT INTO import_jobs (source_id, file_name, file_key, file_size, file_format, mode, created_by, notes)
    VALUES (${src}, 'gbif-ph-animals.csv', ${key}, ${size}, 'csv', 'upsert', ${adminId},
            'Initial load of GBIF occurrence records during system setup.')
    RETURNING id`;
  let last = 0;
  const started = Date.now();
  const result = await runObservationImport(job.id, async (fraction, message) => {
    if (Date.now() - last > 4000) {
      console.log(`  ${String(Math.round(fraction * 100)).padStart(3)}%  ${message ?? ""}`);
      last = Date.now();
    }
  });
  if (retrievedAt) await sql`UPDATE data_sources SET retrieved_at = ${retrievedAt} WHERE id = ${src}`;
  console.log(`  Import finished in ${Math.round((Date.now() - started) / 1000)}s`, result);
  return result;
}
