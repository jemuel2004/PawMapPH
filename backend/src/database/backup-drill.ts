/**
 * Recovery drill: restores the latest completed backup into a scratch database
 * twice, the second time over existing data, exactly as `npm run db:restore`
 * would on the live database. Checks that PostGIS, the geographic functions
 * and the data come back. The live database is never touched.
 *
 *   npm run db:restore-drill
 */
import postgres from "postgres";
import { restoreBackup } from "@/lib/backup";
import { sql } from "@/config/database";

const SCRATCH = "pawmap_restore_drill";

async function main() {
  const [b] = await sql<{ file_path: string; file_name: string }[]>`
    SELECT file_path, file_name FROM backups WHERE status = 'completed' ORDER BY id DESC LIMIT 1`;
  if (!b) throw new Error("No completed backup to drill with. Run: npm run db:backup");
  console.log(`Drilling with ${b.file_name}`);
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = `/${SCRATCH}`;
  await sql.unsafe(`DROP DATABASE IF EXISTS ${SCRATCH}`);
  await sql.unsafe(`CREATE DATABASE ${SCRATCH} TEMPLATE pawmap_template`);
  try {
    for (const pass of [1, 2]) {
      const started = Date.now();
      await restoreBackup(b.file_path, url.toString());
      const db = postgres(url.toString(), { max: 1, onnotice: () => {} });
      try {
        const [c] = await db<{ obs: number; users: number; postgis: string }[]>`
          SELECT (SELECT count(*)::int FROM observations) AS obs, (SELECT count(*)::int FROM users) AS users, postgis_version() AS postgis`;
        const [geo] = await db<{ barangay: string | null }[]>`SELECT (locate_admin_area(121.03, 14.65)).barangay_code AS barangay`;
        if (!geo.barangay) throw new Error("Reverse geocoding returned nothing after the restore");
        console.log(
          `Restore ${pass}${pass === 2 ? " (over existing data)" : ""}: ${((Date.now() - started) / 1000).toFixed(1)} s · ` +
            `${c.obs.toLocaleString()} records, ${c.users} accounts, PostGIS ${c.postgis.split(" ")[0]}, reverse geocoding OK`,
        );
      } finally {
        await db.end();
      }
    }
    console.log("Recovery drill passed.");
  } finally {
    await sql.unsafe(`DROP DATABASE IF EXISTS ${SCRATCH}`);
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => sql.end({ timeout: 5 }));
