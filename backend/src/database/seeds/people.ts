import { sql } from "@/config/database";
import { hashPassword } from "@/lib/auth/password";
import { pointIn, type CityKey } from "./places";
import type { Random } from "./random";
import { sourceId } from "./reference";

export const DEMO_PASSWORD = "PawMap#2026";

export type SeededUser = { id: string; name: string; email: string; city?: CityKey };

export type People = {
  admins: SeededUser[];
  rescuers: (SeededUser & { city: CityKey })[];
  managers: SeededUser[];
  clients: SeededUser[];
  shelters: { id: string; name: string; city: CityKey; managerId: string }[];
};

const FIRST = ["Andrea", "Miguel", "Bea", "Paolo", "Katrina", "Joshua", "Camille", "Rafael", "Patricia", "Jerome",
  "Nicole", "Carlo", "Alyssa", "Marco", "Denise", "Gabriel", "Trisha", "Kevin", "Angela", "Bryan", "Rhea", "Daniel",
  "Joanna", "Francis", "Mae", "Christian", "Hazel", "Jericho", "Kaye", "Lorenzo"];
const LAST = ["Santos", "Reyes", "Cruz", "Bautista", "Ocampo", "Garcia", "Mendoza", "Torres", "Villanueva", "Ramos",
  "Aquino", "Castillo", "Rivera", "Navarro", "Dela Cruz", "Fernandez", "Lim", "Tan", "Gonzales", "Pascual",
  "Salazar", "Domingo", "Manalo", "Soriano"];

async function createUser(u: { name: string; email: string; role: string; phone?: string; city?: string | null; passwordHash: string; createdAt?: Date }) {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO users (email, password_hash, full_name, phone, role, city_code, created_at)
    VALUES (${u.email}, ${u.passwordHash}, ${u.name}, ${u.phone ?? null}, ${u.role}, ${u.city ?? null}, ${u.createdAt ?? new Date()})
    RETURNING id`;
  return row.id;
}

const phone = (rand: Random) => `09${rand.int(15, 99)}${String(rand.int(0, 9_999_999)).padStart(7, "0")}`;

/**
 * Demo accounts, rescuers and shelters. `admins` replaces the two demo administrators, for
 * adding sample data to a database that already has its own administrator (sample-data.ts).
 */
export async function seedPeople(rand: Random, opts: { admins?: SeededUser[] } = {}): Promise<People> {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const demoSource = await sourceId("pawmap-demo");
  const monthsAgo = (m: number) => new Date(Date.now() - m * 30 * 86_400_000);

  const admins: SeededUser[] = opts.admins ?? [];
  if (!opts.admins) {
    for (const a of [
      { name: "Maria Andrea Santos", email: "admin@pawmap.test" },
      { name: "Joel Bautista", email: "data@pawmap.test" },
    ]) {
      admins.push({ ...a, id: await createUser({ ...a, role: "admin", phone: phone(rand), passwordHash, createdAt: monthsAgo(10) }) });
    }
  }

  const rescuerDefs: { name: string; email: string; city: CityKey; org: string; radius: number; skills: string[] }[] = [
    { name: "Paolo Reyes", email: "rescuer@pawmap.test", city: "quezonCity", org: "Metro Paws Rescue Volunteers", radius: 20, skills: ["dogs", "cats", "first aid"] },
    { name: "Jessa Navarro", email: "jessa.navarro@pawmap.test", city: "makati", org: "Metro Paws Rescue Volunteers", radius: 15, skills: ["cats", "transport"] },
    { name: "Liza Fernandez", email: "liza.fernandez@pawmap.test", city: "cebu", org: "Sugbo Animal Responders", radius: 25, skills: ["dogs", "first aid", "wildlife"] },
    { name: "Ramon Delos Santos", email: "ramon.delossantos@pawmap.test", city: "davao", org: "Davao Wildlife and Pet Rescue", radius: 40, skills: ["wildlife", "reptiles", "birds"] },
    { name: "Grace Villanueva", email: "grace.villanueva@pawmap.test", city: "iloilo", org: "Panay Animal Rescue Network", radius: 30, skills: ["dogs", "cats"] },
    { name: "Mark Anthony Lim", email: "mark.lim@pawmap.test", city: "baguio", org: "Cordillera Animal Responders", radius: 35, skills: ["dogs", "wildlife", "rope rescue"] },
  ];
  const rescuers: People["rescuers"] = [];
  for (const r of rescuerDefs) {
    const base = await pointIn(r.city, rand);
    const id = await createUser({ name: r.name, email: r.email, role: "rescuer", phone: phone(rand), city: base.city_code, passwordHash, createdAt: monthsAgo(9) });
    await sql`
      INSERT INTO rescuer_profiles (user_id, organization, base_address, base_latitude, base_longitude, coverage_radius_km, skills, availability)
      VALUES (${id}, ${r.org}, ${`Brgy. ${base.barangay_name}, ${base.city_name}`}, ${base.lat}, ${base.lng}, ${r.radius},
              ${r.skills}, ${rand.pick(["available", "available", "available", "busy"])})`;
    rescuers.push({ id, name: r.name, email: r.email, city: r.city });
  }

  const shelterDefs: { name: string; slug: string; city: CityKey; type: string; manager: { name: string; email: string };
    description: string; capacity: number; services: string[]; animals: string[]; hours: string }[] = [
    { name: "Kanlungan Animal Shelter", slug: "kanlungan-animal-shelter", city: "marikina", type: "shelter",
      manager: { name: "Carmela Ocampo", email: "shelter@pawmap.test" },
      description: "Community-run shelter for rescued street dogs and cats in eastern Metro Manila. Every animal is vaccinated, dewormed and spayed or neutered before adoption.",
      capacity: 60, services: ["adoption", "rescue", "spay_neuter", "vaccination", "foster"], animals: ["dog", "cat"],
      hours: "Tue–Sun 9:00 AM – 5:00 PM (visits by appointment)" },
    { name: "Bantay Buhay Animal Rescue", slug: "bantay-buhay-animal-rescue", city: "cebu", type: "rescue_group",
      manager: { name: "Victor Tan", email: "victor.tan@pawmap.test" },
      description: "Volunteer rescue group in Cebu City focused on injured and abandoned animals, with a small recovery shelter and a foster network.",
      capacity: 35, services: ["rescue", "adoption", "foster", "rehabilitation"], animals: ["dog", "cat", "rabbit"],
      hours: "Daily 8:00 AM – 6:00 PM" },
    { name: "Silungan Animal Haven", slug: "silungan-animal-haven", city: "davao", type: "sanctuary",
      manager: { name: "Anna Lopez", email: "anna.lopez@pawmap.test" },
      description: "Sanctuary and adoption center in Davao City. Works with the city veterinarian's office on rabies vaccination drives and humane education.",
      capacity: 80, services: ["adoption", "vaccination", "education", "spay_neuter"], animals: ["dog", "cat", "bird"],
      hours: "Mon–Sat 8:00 AM – 4:00 PM" },
  ];
  const managers: SeededUser[] = [];
  const shelters: People["shelters"] = [];
  for (const s of shelterDefs) {
    const p = await pointIn(s.city, rand);
    const managerId = await createUser({ ...s.manager, role: "shelter_manager", phone: phone(rand), city: p.city_code, passwordHash, createdAt: monthsAgo(8) });
    const [shelter] = await sql<{ id: string }[]>`
      INSERT INTO shelters (slug, name, org_type, description, address, latitude, longitude, region_code, province_code,
                            city_code, barangay_code, phone, email, operating_hours, services, animals_accepted,
                            capacity_total, capacity_available, capacity_updated_at, verification_status, verified_at,
                            verified_by, source_id, created_by, created_at, last_confirmed_at)
      VALUES (${s.slug}, ${s.name}, ${s.type}, ${s.description}, ${`Brgy. ${p.barangay_name}, ${p.city_name}`}, ${p.lat}, ${p.lng},
              ${p.region_code}, ${p.province_code}, ${p.city_code}, ${p.barangay_code}, ${phone(rand)},
              ${s.manager.email.replace("@pawmap.test", ".shelter@pawmap.test")}, ${s.hours}, ${s.services}, ${s.animals},
              ${s.capacity}, ${s.capacity}, now(), 'verified', ${monthsAgo(7)}, ${admins[0].id}, ${demoSource},
              ${managerId}, ${monthsAgo(8)}, now())
      RETURNING id`;
    await sql`UPDATE users SET shelter_id = ${shelter.id} WHERE id = ${managerId}`;
    managers.push({ id: managerId, ...s.manager });
    shelters.push({ id: shelter.id, name: s.name, city: s.city, managerId });
  }

  // A shelter that registered but is still waiting for verification.
  const pending = await pointIn("bacolod", rand);
  const pendingManager = await createUser({ name: "Rosario Gonzales", email: "rosario.gonzales@pawmap.test", role: "shelter_manager", phone: phone(rand), city: pending.city_code, passwordHash, createdAt: monthsAgo(0.3) });
  const [ps] = await sql<{ id: string }[]>`
    INSERT INTO shelters (slug, name, org_type, description, address, latitude, longitude, region_code, province_code,
                          city_code, barangay_code, phone, operating_hours, services, animals_accepted, capacity_total,
                          capacity_available, capacity_updated_at, verification_status, source_id, created_by, created_at)
    VALUES ('negros-paws-sanctuary', 'Negros Paws Sanctuary', 'sanctuary',
            'Newly registered sanctuary for senior and special-needs dogs in Bacolod City.',
            ${`Brgy. ${pending.barangay_name}, ${pending.city_name}`}, ${pending.lat}, ${pending.lng}, ${pending.region_code},
            ${pending.province_code}, ${pending.city_code}, ${pending.barangay_code}, ${phone(rand)},
            'Mon–Fri 9:00 AM – 5:00 PM', ${["adoption", "rehabilitation"]}, ${["dog"]}, 25, 9, now(), 'pending',
            ${demoSource}, ${pendingManager}, now() - interval '9 days')
    RETURNING id`;
  await sql`UPDATE users SET shelter_id = ${ps.id} WHERE id = ${pendingManager}`;
  managers.push({ id: pendingManager, name: "Rosario Gonzales", email: "rosario.gonzales@pawmap.test" });

  const clients: SeededUser[] = [];
  const clientCities: CityKey[] = ["quezonCity", "marikina", "pasig", "manila", "makati", "taguig", "caloocan", "antipolo",
    "cebu", "mandaue", "davao", "iloilo", "baguio", "bacolod", "cagayanDeOro", "calamba"];
  clients.push({
    id: await createUser({ name: "Bea Mendoza", email: "client@pawmap.test", role: "client", phone: phone(rand), passwordHash, createdAt: monthsAgo(7) }),
    name: "Bea Mendoza", email: "client@pawmap.test", city: "quezonCity",
  });
  const used = new Set<string>(["Bea Mendoza"]);
  while (clients.length < 28) {
    const name = `${rand.pick(FIRST)} ${rand.pick(LAST)}`;
    if (used.has(name)) continue;
    used.add(name);
    const email = `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`;
    const city = rand.pick(clientCities);
    const p = await pointIn(city, rand);
    const id = await createUser({ name, email, role: "client", phone: phone(rand), city: p.city_code, passwordHash, createdAt: new Date(Date.now() - rand.int(5, 300) * 86_400_000) });
    clients.push({ id, name, email, city });
  }
  // One suspended account for the user management screens.
  await sql`UPDATE users SET status = 'suspended' WHERE id = ${clients[clients.length - 1].id}`;

  return { admins, rescuers, managers, clients, shelters };
}
