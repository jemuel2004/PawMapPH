/**
 * Adds common names, local names, habitat and short descriptions to the most
 * observed species (GBIF species API + Wikipedia summaries, CC BY-SA 4.0).
 *
 *   npm run data:enrich              # top 400 not yet enriched
 *   npm run data:enrich -- --limit 1000
 */
import { sql } from "@/config/database";
import { enrichSpecies } from "@/lib/enrich";

const i = process.argv.indexOf("--limit");
const limit = i > 0 ? Number(process.argv[i + 1]) : 400;

enrichSpecies(limit, async (fraction, message) => {
  if (Math.round(fraction * 100) % 10 === 0) console.log(`  ${Math.round(fraction * 100)}% ${message ?? ""}`);
})
  .then((r) => console.log(`Checked ${r.checked} species, updated ${r.updated}.`))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => sql.end({ timeout: 5 }));
