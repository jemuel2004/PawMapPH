/**
 * Adds a credited photo to every species without one (lib/enrich.ts fillSpeciesPhotos):
 * GBIF field photos, museum specimen photos for invertebrates, then Wikipedia.
 * The admin "Find species photos" job runs the same search in the background worker.
 *
 *   npm run data:photos -w backend
 */
import { sql } from "@/config/database";
import { fillSpeciesPhotos } from "@/lib/enrich";

let lastTenth = -1;
fillSpeciesPhotos(async (fraction, message) => {
  const tenth = Math.floor(fraction * 10);
  if (tenth !== lastTenth) {
    lastTenth = tenth;
    console.log(`  ${Math.round(fraction * 100)}% ${message ?? ""}`);
  }
})
  .then((r) => console.log(`Checked ${r.checked} species, found ${r.found} photos.`))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => sql.end({ timeout: 5 }));
