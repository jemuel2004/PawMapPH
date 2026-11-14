/**
 * Clears all operational and demo data but keeps the geographic reference
 * tables (regions, provinces, cities, barangays), so `npm run db:seed` can
 * rebuild a fresh demo without re-downloading boundaries.
 *
 *   npm run db:reset -w backend -- --yes
 */
import { sql } from "@/config/database";

const KEEP = new Set(["regions", "provinces", "cities", "barangays", "spatial_ref_sys", "schema_migrations"]);

async function main() {
  if (!process.argv.includes("--yes")) {
    console.log("This deletes every account, record, report and import. Re-run with --yes to confirm.");
    return;
  }
  const tables = await sql<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`;
  const targets = tables.map((t) => t.tablename).filter((t) => !KEEP.has(t));
  await sql.unsafe(`TRUNCATE ${targets.map((t) => `"${t}"`).join(", ")} RESTART IDENTITY CASCADE`);
  for (const seq of ["rescue_ref_seq", "lost_found_ref_seq", "adoption_ref_seq", "feedback_ref_seq"]) {
    await sql.unsafe(`ALTER SEQUENCE ${seq} RESTART WITH 1`);
  }
  console.log(`Cleared ${targets.length} tables. Geographic reference data was kept.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => sql.end({ timeout: 5 }));
