/**
 * Adds or removes made-up sample data on a database that already holds real data:
 * rescuers, shelters with animals and adoptions, rescue cases, lost-and-found posts,
 * client accounts, feedback and announcements. Real accounts and imported data are left alone.
 *
 *   npm run data:sample -w backend            add the sample data
 *   npm run data:sample -w backend -- remove  remove it again
 *
 * Sample accounts use addresses on the reserved domains pawmap.test and example.com, which no
 * real person can have, and sample shelters carry the "pawmap-demo" data source. Removal goes by
 * those two marks. Administrators are never treated as sample data, except the sample one
 * (data@pawmap.test): admin@pawmap.test may be the site's real administrator (the full demo seed
 * creates it, and teams keep it with their own password), and administrators can change their
 * own email to any address.
 */
import { randomBytes } from "node:crypto";
import { sql } from "@/config/database";
import { hashPassword } from "@/lib/auth/password";
import { seedFeedbackAndAnnouncements, seedLostFound, seedRescues, seedShelterAnimals } from "./seeds/operations";
import { DEMO_PASSWORD, seedPeople, type SeededUser } from "./seeds/people";
import { createRandom } from "./seeds/random";
import { seedReference } from "./seeds/reference";

const SAMPLE_ADMIN = "data@pawmap.test";
const isSample = sql`((u.email ILIKE '%@pawmap.test' OR u.email ILIKE '%@example.com') AND (u.role <> 'admin' OR lower(u.email) = ${SAMPLE_ADMIN}))`;

async function sampleUserIds() {
  const rows = await sql<{ id: string }[]>`SELECT u.id FROM users u WHERE ${isSample}`;
  return rows.map((r) => r.id);
}

async function add() {
  const [{ regions }] = await sql<{ regions: number }[]>`SELECT count(*)::int AS regions FROM regions`;
  if (regions === 0) throw new Error("No geographic data. Run `npm run data:geo -w backend` first.");
  if ((await sampleUserIds()).length > 0) {
    console.log("Sample data is already in the database. Remove it first: npm run data:sample -w backend -- remove");
    return;
  }
  await seedReference();
  const rand = createRandom();

  // Sample admin actions (verifying the sample shelters, answering feedback) are credited to a
  // sample administrator, not to the real one. It gets a random password: nobody signs in with it.
  const [admin] = await sql<{ id: string }[]>`
    INSERT INTO users (email, password_hash, full_name, role, created_at)
    VALUES (${SAMPLE_ADMIN}, ${await hashPassword(randomBytes(24).toString("base64url"))}, 'Joel Bautista (sample)', 'admin',
            now() - interval '300 days')
    RETURNING id`;
  const sampleAdmin: SeededUser = { id: admin.id, name: "Joel Bautista (sample)", email: SAMPLE_ADMIN };

  const people = await seedPeople(rand, { admins: [sampleAdmin, sampleAdmin] });
  console.log(`• ${people.rescuers.length} rescuers, ${people.managers.length} shelter managers, ${people.clients.length} clients, ${people.shelters.length + 1} shelters`);
  await seedShelterAnimals(rand, people);
  console.log("• shelter animals, adoption listings, applications and adoptions");
  await seedRescues(rand, people);
  console.log("• rescue reports with case timelines");
  await seedLostFound(rand, people);
  console.log("• lost-and-found posts");
  await seedFeedbackAndAnnouncements(rand, people);
  console.log("• feedback, announcements and audit history");
  console.log(`
Sample data added. Sample accounts (password for all: ${DEMO_PASSWORD}):
  Rescuer           rescuer@pawmap.test
  Shelter manager   shelter@pawmap.test
  Client            client@pawmap.test
Remove it before the site goes online: npm run data:sample -w backend -- remove`);
}

async function remove() {
  const ids = await sampleUserIds();
  const removed = await sql.begin(async (tx) => {
    const n = async (q: PromiseLike<{ count: number }>) => (await q).count;
    const shelterIds = (await tx<{ id: string }[]>`
      SELECT s.id FROM shelters s JOIN data_sources d ON d.id = s.source_id WHERE d.slug = 'pawmap-demo'`).map((r) => r.id);
    return {
      // Rescue updates, lost-and-found messages, shelter animals, listings, applications, adoptions
      // and follow-ups go with the rows they belong to.
      rescues: await n(tx`DELETE FROM rescue_reports WHERE reporter_id = ANY(${ids}::uuid[])`),
      lostFound: await n(tx`DELETE FROM lost_found_reports WHERE reporter_id = ANY(${ids}::uuid[])`),
      shelters: await n(tx`DELETE FROM shelters WHERE id = ANY(${shelterIds}::uuid[])`),
      feedback: await n(tx`DELETE FROM feedback_reports WHERE user_id = ANY(${ids}::uuid[])`),
      announcements: await n(tx`DELETE FROM announcements WHERE created_by = ANY(${ids}::uuid[])`),
      audit: await n(tx`DELETE FROM audit_logs WHERE actor_id = ANY(${ids}::uuid[])`),
      // Notifications, sessions and rescuer profiles go with the accounts.
      accounts: await n(tx`DELETE FROM users WHERE id = ANY(${ids}::uuid[])`),
    };
  });
  console.log("Removed sample data:", Object.entries(removed).map(([k, v]) => `${v} ${k}`).join(", "));
}

(process.argv[2] === "remove" ? remove() : add())
  .catch((err) => {
    console.error("\nFailed:", err);
    process.exitCode = 1;
  })
  .finally(() => sql.end({ timeout: 5 }));
