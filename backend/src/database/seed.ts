/**
 * Seeds reference data, open datasets and demonstration data.
 *
 *   npm run db:seed
 *
 * Safe to re-run: reference data is upserted, OSM/GBIF loads skip what is
 * already present, and demo accounts/cases are only created on an empty
 * database.
 */
import { sql } from "@/config/database";
import { importGbif } from "./seeds/gbif";
import { seedDirectory } from "./seeds/directory";
import { seedFeedbackAndAnnouncements, seedLostFound, seedRescues, seedShelterAnimals } from "./seeds/operations";
import { DEMO_PASSWORD, seedPeople } from "./seeds/people";
import { createRandom } from "./seeds/random";
import { seedReference } from "./seeds/reference";

async function step<T>(label: string, fn: () => Promise<T>) {
  const started = Date.now();
  process.stdout.write(`• ${label}… `);
  const result = await fn();
  console.log(`done (${((Date.now() - started) / 1000).toFixed(1)}s)${typeof result === "number" ? ` — ${result.toLocaleString()}` : ""}`);
  return result;
}

async function main() {
  const rand = createRandom();
  const [{ regions }] = await sql<{ regions: number }[]>`SELECT count(*)::int AS regions FROM regions`;
  if (regions === 0) throw new Error("No geographic data. Run `npm run data:geo` before seeding.");

  await step("Reference data (categories, notification events, data sources)", seedReference);
  const [{ users }] = await sql<{ users: number }[]>`SELECT count(*)::int AS users FROM users`;

  if (users > 0) {
    console.log("• Accounts already exist, so demo accounts and cases are left untouched.");
    await step("OpenStreetMap listings", async () => (await seedDirectory()).vets);
    const [admin] = await sql<{ id: string }[]>`SELECT id FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1`;
    console.log("• GBIF dataset");
    await importGbif(admin.id);
    return;
  }

  const people = await step("Demo accounts, rescuers and shelters", () => seedPeople(rand));
  await step("OpenStreetMap veterinary clinics and shelters", async () => (await seedDirectory()).vets);
  console.log("• GBIF animal occurrence dataset (100k+ records, takes a few minutes)");
  await importGbif(people.admins[0].id);
  await step("Shelter animals, adoption listings and applications", () => seedShelterAnimals(rand, people));
  await step("Rescue reports with case timelines", () => seedRescues(rand, people));
  await step("Lost and found reports", () => seedLostFound(rand, people));
  await step("Feedback, announcements and audit history", () => seedFeedbackAndAnnouncements(rand, people));

  console.log(`
Demo accounts (password for all: ${DEMO_PASSWORD})
  Administrator     admin@pawmap.test
  Rescuer           rescuer@pawmap.test
  Shelter manager   shelter@pawmap.test
  Client            client@pawmap.test
`);
}

main()
  .catch((err) => {
    console.error("\nSeeding failed:", err);
    process.exitCode = 1;
  })
  .finally(() => sql.end({ timeout: 5 }));
