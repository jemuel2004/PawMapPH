import { sql } from "@/config/database";
import { detectRescueDuplicates } from "@/lib/duplicates";
import { RESCUE_OUTCOME_LABELS, RESCUE_STATUS_LABELS } from "@pawmap/shared/constants";
import type { People } from "./people";
import { pointIn, type CityKey, type Place } from "./places";
import { addHours, daysAgo, isoDate, type Random } from "./random";

// ---------------------------------------------------------------------------
// Rescue reports
// ---------------------------------------------------------------------------

type Template = { type: string; situation: string; urgency: string; text: string; species?: string; count?: number };

const RESCUE_TEMPLATES: Template[] = [
  { type: "dog", situation: "injured", urgency: "high", text: "Asong gala na may sugat sa likod na paa, hindi makatayo nang maayos. Nasa gilid ng kalsada malapit sa sari-sari store." },
  { type: "dog", situation: "injured", urgency: "critical", text: "Dog hit by a motorcycle about 30 minutes ago. Bleeding from the head but still breathing. Tricycle drivers moved it to the sidewalk." },
  { type: "dog", situation: "stray", urgency: "low", text: "Payat na aso, mga tatlong araw nang paikot-ikot sa covered court. Mabait pero mukhang gutom at may galis." },
  { type: "dog", situation: "abandoned", urgency: "medium", text: "Someone left a puppy in a box beside the barangay hall early this morning. It keeps crying and looks about six weeks old." },
  { type: "dog", situation: "abused", urgency: "high", text: "Neighbor keeps their dog chained under the sun with no water. Very thin, with wounds around the neck from the chain." },
  { type: "dog", situation: "trapped", urgency: "high", text: "May aso na nahulog sa kanal at hindi makaakyat. Tumataas ang tubig dahil sa ulan kanina." },
  { type: "dog", situation: "stray", urgency: "medium", count: 6, text: "Mother dog with five puppies living under a parked jeepney. The drivers want them gone; the puppies look about a month old." },
  { type: "dog", situation: "injured", urgency: "medium", text: "Old dog with a big lump on its belly, limping. It sleeps outside the bakery and the staff feed it." },
  { type: "cat", situation: "injured", urgency: "high", text: "Pusa na may malaking sugat sa leeg, mukhang kinagat ng aso. Nagtatago sa ilalim ng kotse sa parking." },
  { type: "cat", situation: "abandoned", urgency: "medium", count: 4, text: "Four kittens dumped in a sack near the wet market, eyes barely open. A vendor is giving them water for now." },
  { type: "cat", situation: "trapped", urgency: "medium", text: "Cat stuck on top of an electric post since last night and crying nonstop. Power lines nearby, so we can't reach it ourselves." },
  { type: "cat", situation: "stray", urgency: "low", count: 8, text: "Colony of about eight cats in our subdivision park. Several have runny eyes. Residents are asking about spay and neuter." },
  { type: "cat", situation: "injured", urgency: "medium", text: "Limping orange cat, right hind leg might be broken. It comes to our gate every evening for food." },
  { type: "bird", situation: "injured", urgency: "medium", text: "Found a bird that can't fly, looks like an owl, sitting on the ground near the school. One wing is drooping." },
  { type: "bird", situation: "trapped", urgency: "medium", text: "Ibon na naipit sa lambat ng tindahan. Natanggal na namin pero mukhang nanghihina." },
  { type: "wildlife", situation: "endangered", urgency: "high", species: "Chelonia mydas", text: "Sea turtle (pawikan) stranded on the shore with fishing line around one flipper. Fisherfolk are keeping it shaded and wet." },
  { type: "wildlife", situation: "endangered", urgency: "critical", species: "Paradoxurus", text: "A civet (musang) is being sold in a small cage by the roadside. It looks dehydrated. Please coordinate with DENR." },
  { type: "wildlife", situation: "injured", urgency: "high", species: "Malayopython reticulatus", text: "Large python found in a backyard chicken coop. Residents want to kill it; we asked them to wait for a rescuer." },
  { type: "wildlife", situation: "endangered", urgency: "high", species: "Carlito syrichta", text: "Tarsier kept as a pet at a resort and shown to tourists during the day. It looks stressed and weak." },
  { type: "wildlife", situation: "trapped", urgency: "medium", species: "Varanus", text: "Monitor lizard (bayawak) stuck inside a drainage pipe behind the market since this morning." },
  { type: "wildlife", situation: "injured", urgency: "high", species: "Pteropus", text: "Fruit bat tangled in barbed wire near the mango orchard, still alive. We are not touching it because of rabies risk." },
  { type: "wildlife", situation: "endangered", urgency: "medium", species: "Cacatua haematuropygia", text: "White parrot with red feathers under the tail kept in a cage at a pet shop. Possibly a Philippine cockatoo." },
  { type: "livestock", situation: "abandoned", urgency: "medium", text: "Goat left tied to a post in a vacant lot for two days with no owner around, no water or shade." },
  { type: "livestock", situation: "injured", urgency: "high", text: "Carabao with a deep wound on its leg. The owner can't afford a vet and flies are all over the wound." },
  { type: "other", situation: "stray", urgency: "low", text: "Rabbit hopping around the plaza, clearly someone's pet. Very tame, but there are many stray dogs here." },
];

const REPORT_CITIES: Partial<Record<CityKey, number>> = {
  quezonCity: 9, manila: 6, makati: 3, pasig: 4, marikina: 4, taguig: 3, caloocan: 4, paranaque: 2, antipolo: 3,
  calamba: 2, losBanos: 1, batangas: 2, sanFernandoPampanga: 2, angeles: 2, olongapo: 1, baguio: 3, naga: 1,
  legazpi: 1, puertoPrincesa: 2, cebu: 6, mandaue: 2, lapulapu: 2, iloilo: 3, bacolod: 2, dumaguete: 1,
  tagbilaran: 1, tacloban: 1, davao: 5, cagayanDeOro: 2, zamboanga: 1, generalSantos: 1, butuan: 1,
};

const OUTCOME_NOTES: Record<string, string[]> = {
  rescued: ["Animal secured and brought to the volunteer foster home for observation.", "Rescued with the help of barangay tanods. Now in temporary foster care."],
  treated_on_site: ["Cleaned and dressed the wound on site, gave antibiotics. A neighbor agreed to feed and monitor the dog.", "Treated for mange and dehydration on site; the community will keep feeding it."],
  referred_to_vet: ["Brought to the nearest clinic for X-ray. Fractured femur, scheduled for surgery.", "Vet confirmed tick fever; admitted for treatment."],
  taken_to_shelter: ["Transported to the partner shelter after first aid. Intake completed.", "Admitted to the shelter for recovery and eventual adoption."],
  reunited_with_owner: ["Owner recognized the dog from the post and picked it up the same afternoon.", "Microchip scan matched an owner in the next barangay. Reunited."],
  released_to_wild: ["Checked by the CENRO veterinarian and released at the forest edge at dusk.", "Untangled, assessed as healthy, and released back to the sea with the coast guard present."],
  turned_over_to_authorities: ["Turned over to DENR-CENRO with a signed turnover form.", "Endorsed to the provincial wildlife rescue center through DENR."],
  deceased: ["The animal did not survive transport despite first aid.", "Injuries were too severe; humanely euthanized by the attending veterinarian."],
  other: ["Owner surrendered the animal to the barangay's animal control unit."],
};

type ReportStatus = keyof typeof RESCUE_STATUS_LABELS;

export async function seedRescues(rand: Random, people: People) {
  const admin = people.admins[0];
  const speciesIds = new Map<string, number | null>();
  for (const t of RESCUE_TEMPLATES) {
    if (!t.species || speciesIds.has(t.species)) continue;
    const [row] = await sql<{ id: number }[]>`
      SELECT id FROM species WHERE scientific_name ILIKE ${t.species + "%"} ORDER BY observation_count DESC LIMIT 1`;
    speciesIds.set(t.species, row?.id ?? null);
  }

  const reporters = [...people.clients.slice(0, 22), people.managers[0], people.rescuers[1]];
  const cityWeights = REPORT_CITIES as Record<CityKey, number>;
  const created: { id: number; status: ReportStatus; createdAt: Date }[] = [];

  // The first cases go to the main demo rescuer (rescuer@pawmap.test) so the
  // rescuer dashboard has a new, an accepted and an in-progress case to show.
  const demoOpen: ReportStatus[] = ["assigned", "accepted", "in_progress"];
  for (let i = 0; i < 70; i++) {
    const demoCase = i < demoOpen.length;
    const t = rand.pick(RESCUE_TEMPLATES);
    const city: CityKey = demoCase ? people.rescuers[0].city : rand.weighted(cityWeights);
    const place: Place = await pointIn(city, rand);
    let status = demoCase ? demoOpen[i] : rand.weighted<ReportStatus>({
      pending: 6, approved: 4, assigned: 4, accepted: 3, in_progress: 5, resolved: 52,
      unable_to_locate: 8, rejected: 6, cancelled: 3,
    } as Record<ReportStatus, number>);
    const open = ["pending", "approved", "assigned", "accepted", "in_progress"].includes(status);
    const ageDays = open ? rand.next() * (status === "pending" ? 2 : 6) : 3 + Math.pow(rand.next(), 1.4) * 175;
    const createdAt = daysAgo(ageDays);
    const reporter = rand.pick(reporters);

    // Nearest rescuer by base location, as an administrator would pick.
    const [rescuer] = demoCase
      ? [{ user_id: people.rescuers[0].id, full_name: people.rescuers[0].name }]
      : await sql<{ user_id: string; full_name: string }[]>`
          SELECT rp.user_id, u.full_name FROM rescuer_profiles rp JOIN users u ON u.id = rp.user_id
           ORDER BY rp.base_geom <-> ST_SetSRID(ST_MakePoint(${place.lng}, ${place.lat}), 4326) LIMIT 1`;
    if (status === "unable_to_locate" && t.type === "wildlife") status = "resolved";

    const reviewedAt = addHours(createdAt, 0.3 + rand.next() * 5);
    const assignedAt = addHours(reviewedAt, 0.2 + rand.next() * 2);
    const acceptedAt = addHours(assignedAt, 0.1 + rand.next() * 1.5);
    const startedAt = addHours(acceptedAt, 0.2 + rand.next() * 3);
    const resolvedAt = addHours(startedAt, 0.5 + rand.next() * 7);
    const reached = (s: ReportStatus[]) => s.includes(status);
    const wasAssigned = reached(["assigned", "accepted", "in_progress", "resolved", "unable_to_locate"]);

    let outcome: string | null = null;
    let outcomeShelter: string | null = null;
    let outcomeService: number | null = null;
    if (status === "resolved") {
      outcome = t.type === "wildlife"
        ? rand.weighted({ turned_over_to_authorities: 40, released_to_wild: 35, referred_to_vet: 15, deceased: 10 })
        : rand.weighted({ taken_to_shelter: 30, referred_to_vet: 25, treated_on_site: 15, reunited_with_owner: 12, rescued: 12, deceased: 6 });
      if (outcome === "taken_to_shelter") {
        const [s] = await sql<{ id: string }[]>`
          SELECT id FROM shelters WHERE verification_status = 'verified' AND geom IS NOT NULL
           ORDER BY geom <-> ST_SetSRID(ST_MakePoint(${place.lng}, ${place.lat}), 4326) LIMIT 1`;
        outcomeShelter = s?.id ?? null;
      }
      if (outcome === "referred_to_vet") {
        const [v] = await sql<{ id: number }[]>`
          SELECT id FROM vet_services ORDER BY geom <-> ST_SetSRID(ST_MakePoint(${place.lng}, ${place.lat}), 4326) LIMIT 1`;
        outcomeService = v?.id ?? null;
      }
    }

    const statusReason =
      status === "rejected" ? rand.pick([
        "Location could not be confirmed. Please resubmit with a nearby landmark.",
        "This is a pet with an owner present and no sign of distress. Referred the reporter to the barangay animal control office.",
        "Photos and description do not show an animal in need of rescue.",
      ]) : status === "cancelled" ? "The reporter says the owner already took the animal home." : null;

    const [report] = await sql<{ id: number; reference_code: string }[]>`
      INSERT INTO rescue_reports (reporter_id, animal_type, species_id, situation, urgency, animal_count, description,
        latitude, longitude, address, landmark, region_code, province_code, city_code, barangay_code, contact_name,
        contact_phone, status, status_reason, assigned_rescuer_id, assigned_by, assigned_at, accepted_at, started_at,
        resolved_at, outcome, outcome_notes, outcome_shelter_id, outcome_service_id, reviewed_by, reviewed_at,
        created_at, updated_at)
      VALUES (${reporter.id}, ${t.type}, ${t.species ? speciesIds.get(t.species) ?? null : null}, ${t.situation}, ${t.urgency},
        ${t.count ?? 1}, ${t.text}, ${place.lat}, ${place.lng}, ${`Brgy. ${place.barangay_name}, ${place.city_name}`},
        ${rand.pick(["Near the barangay hall", "In front of the elementary school", "Beside the 7-Eleven", "Behind the public market", "Along the national highway", "Near the chapel", "At the basketball court", "By the river bank"])},
        ${place.region_code}, ${place.province_code}, ${place.city_code}, ${place.barangay_code}, ${reporter.name},
        ${`09${rand.int(15, 99)}${String(rand.int(0, 9_999_999)).padStart(7, "0")}`},
        ${status}, ${statusReason}, ${wasAssigned ? rescuer.user_id : null}, ${wasAssigned ? admin.id : null},
        ${wasAssigned ? assignedAt : null}, ${reached(["accepted", "in_progress", "resolved", "unable_to_locate"]) ? acceptedAt : null},
        ${reached(["in_progress", "resolved", "unable_to_locate"]) ? startedAt : null},
        ${reached(["resolved", "unable_to_locate"]) ? resolvedAt : null}, ${outcome},
        ${outcome ? rand.pick(OUTCOME_NOTES[outcome]) : status === "unable_to_locate" ? "Searched the area for two hours with barangay tanods; the animal was not found." : null},
        ${outcomeShelter}, ${outcomeService}, ${status === "pending" ? null : admin.id}, ${status === "pending" ? null : reviewedAt},
        ${createdAt}, ${createdAt})
      RETURNING id, reference_code`;

    // Timeline entries mirror what each role would have recorded.
    const updates: { author: string; kind: string; from: string | null; to: string | null; body: string | null; at: Date; internal?: boolean }[] = [
      { author: reporter.id, kind: "created", from: null, to: "pending", body: "Report submitted.", at: createdAt },
    ];
    if (status === "rejected") updates.push({ author: admin.id, kind: "status", from: "pending", to: "rejected", body: statusReason, at: reviewedAt });
    if (status === "cancelled") updates.push({ author: reporter.id, kind: "status", from: "pending", to: "cancelled", body: statusReason, at: reviewedAt });
    if (!["pending", "rejected", "cancelled"].includes(status)) {
      updates.push({ author: admin.id, kind: "status", from: "pending", to: "approved", body: rand.pick(["Confirmed with the reporter by phone.", "Location and photos verified.", null as unknown as string]), at: reviewedAt });
    }
    if (wasAssigned) updates.push({ author: admin.id, kind: "assignment", from: "approved", to: "assigned", body: `Assigned to ${rescuer.full_name}.`, at: assignedAt });
    if (reached(["accepted", "in_progress", "resolved", "unable_to_locate"])) updates.push({ author: rescuer.user_id, kind: "status", from: "assigned", to: "accepted", body: null, at: acceptedAt });
    if (reached(["in_progress", "resolved", "unable_to_locate"])) {
      updates.push({ author: rescuer.user_id, kind: "status", from: "accepted", to: "in_progress", body: rand.pick(["On the way, about 20 minutes out.", "Coordinating with the barangay for a vehicle.", "Arrived at the location, looking for the animal."]), at: startedAt });
      if (rand.chance(0.5)) updates.push({ author: rescuer.user_id, kind: "note", from: null, to: null, body: rand.pick(["Animal found hiding under a parked car. Approaching slowly.", "Reporter met us at the landmark and pointed out the spot.", "Bought supplies on the way: gauze, betadine, and a carrier."]), at: addHours(startedAt, 0.3), internal: rand.chance(0.3) });
    }
    if (status === "resolved") updates.push({ author: rescuer.user_id, kind: "outcome", from: "in_progress", to: "resolved", body: `Outcome: ${RESCUE_OUTCOME_LABELS[outcome as keyof typeof RESCUE_OUTCOME_LABELS]}.`, at: resolvedAt });
    if (status === "unable_to_locate") updates.push({ author: rescuer.user_id, kind: "status", from: "in_progress", to: "unable_to_locate", body: "Searched the area; the animal was not found.", at: resolvedAt });

    for (const u of updates) {
      await sql`
        INSERT INTO rescue_updates (report_id, author_id, kind, status_from, status_to, body, is_internal, created_at)
        VALUES (${report.id}, ${u.author}, ${u.kind}, ${u.from}, ${u.to}, ${u.body ?? null}, ${u.internal ?? false}, ${u.at})`;
    }
    const last = updates[updates.length - 1];
    await sql`UPDATE rescue_reports SET updated_at = ${last.at} WHERE id = ${report.id}`;

    // Reporter notifications for status changes (older ones already read).
    for (const u of updates.filter((u) => u.kind !== "created" && u.kind !== "note" && u.to)) {
      const label = RESCUE_STATUS_LABELS[u.to as ReportStatus];
      await sql`
        INSERT INTO notifications (user_id, event_key, title, body, link, read_at, created_at)
        VALUES (${reporter.id}, 'rescue.status_changed', ${`Report ${report.reference_code}: ${label}`}, ${u.body ?? ""},
                ${`/account/reports/${report.id}`}, ${Date.now() - u.at.getTime() > 3 * 86_400_000 ? u.at : null}, ${u.at})`;
    }
    if (wasAssigned) {
      await sql`
        INSERT INTO notifications (user_id, event_key, title, body, link, read_at, created_at)
        VALUES (${rescuer.user_id}, 'rescue.assigned', ${`New case assigned: ${report.reference_code}`},
                ${`${t.type === "wildlife" ? "Wildlife" : t.type[0].toUpperCase() + t.type.slice(1)} in ${place.city_name}. Urgency: ${t.urgency}.`},
                ${`/rescuer/cases/${report.id}`}, ${status === "assigned" ? null : acceptedAt}, ${assignedAt})`;
    }
    created.push({ id: report.id, status, createdAt });
  }

  // Two people reporting the same dog: a realistic duplicate for the review queue.
  const [orig] = await sql<{ id: number; reporter_id: string; latitude: number; longitude: number; created_at: Date; city_code: string; province_code: string; region_code: string; barangay_code: string }[]>`
    SELECT id, reporter_id, latitude, longitude, created_at, city_code, province_code, region_code, barangay_code
      FROM rescue_reports WHERE status = 'pending' AND animal_type = 'dog' ORDER BY created_at DESC LIMIT 1`;
  if (orig) {
    const other = people.clients.find((c) => c.id !== orig.reporter_id)!;
    await sql`
      INSERT INTO rescue_reports (reporter_id, animal_type, situation, urgency, description, latitude, longitude, address,
        region_code, province_code, city_code, barangay_code, contact_name, status, created_at, updated_at)
      VALUES (${other.id}, 'dog', 'injured', 'high', 'Injured brown dog lying beside the road, can''t walk properly. Some kids are giving it water.',
        ${orig.latitude + 0.0007}, ${orig.longitude - 0.0005}, 'Same street, near the corner store', ${orig.region_code},
        ${orig.province_code}, ${orig.city_code}, ${orig.barangay_code}, ${other.name}, 'pending',
        ${addHours(orig.created_at, 1.2)}, ${addHours(orig.created_at, 1.2)})`;
  }
  await detectRescueDuplicates({ radiusM: 300, hours: 48 });
  return created.length + 1;
}

// ---------------------------------------------------------------------------
// Shelter animals, listings, applications, adoptions
// ---------------------------------------------------------------------------

const DOG_NAMES = ["Bantay", "Choco", "Brownie", "Tagpi", "Kulot", "Bruno", "Max", "Luna", "Coco", "Mocha", "Peanut", "Lucky", "Biscuit", "Taba", "Blackie", "Sunny", "Tala", "Bituin", "Kidlat", "Bayani", "Ligaya", "Hiraya", "Pancake", "Ulan"];
const CAT_NAMES = ["Mingming", "Muning", "Puti", "Snow", "Tiger", "Oreo", "Ginger", "Pepper", "Mallows", "Dalisay", "Kisses", "Cookie", "Sinag", "Mochi", "Tisay", "Luningning"];
const STORIES = [
  (n: string, p: string) => `${n} was found sleeping under a parked jeepney during a heavy rain. ${p} is gentle, a little shy at first, and loves slow walks once ${p.toLowerCase()} trusts you.`,
  (n: string, p: string) => `Rescued from a construction site, ${n} has grown into a confident, playful companion. ${p} knows "sit" and is learning to walk on a leash.`,
  (n: string, p: string) => `${n} came to us after ${p.toLowerCase() === "they" ? "their" : p === "He" ? "his" : "her"} family moved abroad. ${p} is calm indoors, house-trained, and happiest curled up next to people.`,
  (n: string, p: string) => `${n} was surrendered by a barangay after being hit by a tricycle. After surgery and months of rest, ${p.toLowerCase()} is fully healed and full of energy.`,
  (n: string, p: string) => `Curious and talkative, ${n} follows the volunteers around the yard. ${p} gets along with other animals and would do well in a home with a patient owner.`,
  (n: string, p: string) => `${n} spent ${p === "They" ? "their" : p === "He" ? "his" : "her"} first year on the streets near the public market. ${p} is now vaccinated, neutered and ready for a quiet home.`,
];

const pronoun = (sex: string) => (sex === "male" ? "He" : sex === "female" ? "She" : "They");

export async function seedShelterAnimals(rand: Random, people: People) {
  const clients = people.clients.slice(0, 26);
  let animals = 0;
  for (const shelter of people.shelters) {
    const total = rand.int(15, 19);
    let inCare = 0;
    // Names are unique within a shelter so staff (and the demo) never mix two animals up.
    const used = new Set<string>();
    const uniqueName = (list: string[]) => {
      const free = list.filter((n) => !used.has(n));
      const name = free.length ? rand.pick(free) : `${rand.pick(list)} ${used.size + 1}`;
      used.add(name);
      return name;
    };
    for (let i = 0; i < total; i++) {
      const type = rand.weighted({ dog: 55, cat: 40, rabbit: shelter.city === "cebu" ? 5 : 0, bird: shelter.city === "davao" ? 4 : 0 });
      const name = uniqueName(type === "dog" ? DOG_NAMES : type === "cat" ? CAT_NAMES : ["Bunbun", "Snowball", "Kiwi", "Mango"]);
      const sex = rand.pick(["male", "female", "female", "male", "unknown"]);
      const status = rand.weighted({ available: 46, in_care: 18, reserved: 8, adopted: 22, transferred: 3, returned_to_owner: 3 });
      const intakeDaysAgo = status === "adopted" ? rand.int(60, 320) : status === "in_care" ? rand.int(2, 40) : rand.int(20, 260);
      const intake = daysAgo(intakeDaysAgo);
      const condition = status === "in_care"
        ? rand.pick(["under_treatment", "recovering", "minor_issues", "critical", "healthy"])
        : rand.pick(["healthy", "healthy", "healthy", "special_needs", "recovering"]);
      const breed = type === "dog" ? rand.pick(["Aspin", "Aspin", "Aspin", "Aspin mix", "Shih Tzu mix", "Labrador mix", "Japanese Spitz mix"])
        : type === "cat" ? rand.pick(["Puspin", "Puspin", "Puspin", "Siamese mix", "Persian mix"]) : type === "rabbit" ? "Domestic rabbit" : "Lovebird";
      const ageGroup = rand.pick(["baby", "young", "young", "adult", "adult", "senior"]);
      const ready = ["available", "reserved", "adopted"].includes(status);
      if (status === "in_care") inCare++;
      const [a] = await sql<{ id: number }[]>`
        INSERT INTO shelter_animals (shelter_id, code, name, animal_type, breed, sex, age_group, size, color, weight_kg,
          intake_date, intake_type, intake_notes, condition, medical_notes, vaccinated, neutered, dewormed, temperament,
          good_with_kids, good_with_dogs, good_with_cats, status, outcome_date, created_by, created_at)
        VALUES (${shelter.id}, ${`${shelter.name.split(" ")[0].slice(0, 3).toUpperCase()}-${String(1000 + animals + i).slice(1)}`},
          ${name}, ${type}, ${breed}, ${sex}, ${ageGroup}, ${rand.pick(["small", "medium", "medium", "large"])},
          ${rand.pick(["Brown", "Black and white", "Orange tabby", "Cream", "Black", "Brindle", "Gray tabby", "White with brown patches", "Calico"])},
          ${type === "dog" ? rand.int(4, 22) : type === "cat" ? rand.int(2, 6) : 1.5},
          ${isoDate(intake)}, ${rand.weighted({ stray: 40, rescue: 30, owner_surrender: 15, transfer: 8, born_in_care: 4, returned: 3 })},
          ${rand.pick(["Found near the public market.", "Brought in by a rescuer after an AniMap report.", "Surrendered by the owner who is moving.", null])},
          ${condition},
          ${condition === "healthy" ? "Routine checks normal." : rand.pick(["On antibiotics for a skin infection.", "Recovering from a leg fracture; restricted activity.", "Treated for tick fever, bloodwork improving.", "Mild anemia, on supplements."])},
          ${ready || rand.chance(0.5)}, ${ready && rand.chance(0.85)}, ${true},
          ${rand.pick(["Gentle and calm", "Playful and curious", "Shy at first, affectionate later", "Energetic, needs daily walks", "Independent but friendly"])},
          ${rand.chance(0.7)}, ${type === "dog" ? rand.chance(0.7) : rand.chance(0.4)}, ${type === "cat" ? rand.chance(0.8) : rand.chance(0.4)},
          ${status}, ${["adopted", "transferred", "returned_to_owner"].includes(status) ? isoDate(daysAgo(rand.int(3, Math.max(4, intakeDaysAgo - 10)))) : null},
          ${shelter.managerId}, ${intake})
        RETURNING id`;
      animals++;

      if (!ready) continue;
      const p = pronoun(sex);
      const storyFn = rand.pick(STORIES);
      const listingStatus = status === "adopted" ? "closed" : "published";
      const publishedAt = addHours(intake, 24 * rand.int(7, 20));
      const [listing] = await sql<{ id: number }[]>`
        INSERT INTO adoption_listings (animal_id, shelter_id, headline, story, adoption_fee, requirements, status, featured,
                                       published_at, closed_at, created_by, created_at)
        VALUES (${a.id}, ${shelter.id},
          ${rand.pick([`${ageGroup === "baby" ? "Sweet" : "Gentle"} ${breed} looking for a forever home`, `${name} is ready for a family of ${p === "They" ? "their" : p === "He" ? "his" : "her"} own`, `Playful ${breed} who loves people`, `Calm companion for a quiet home`])},
          ${storyFn(name, p)}, ${rand.pick([0, 500, 500, 800, 1000])},
          ${"Valid ID, home visit, and a signed adoption agreement. Adopters in the same province are prioritized."},
          ${listingStatus}, ${status === "available" && rand.chance(0.3)}, ${publishedAt},
          ${status === "adopted" ? daysAgo(rand.int(3, 40)) : null}, ${shelter.managerId}, ${publishedAt})
        RETURNING id`;

      // Applications
      const applicants = rand.shuffle(clients).slice(0, status === "available" ? rand.int(0, 2) : rand.int(1, 3));
      for (const [k, applicant] of applicants.entries()) {
        const isWinner = k === 0 && (status === "adopted" || status === "reserved");
        const appStatus = isWinner
          ? (status === "adopted" ? "completed" : "approved")
          : status === "available"
            ? rand.weighted({ submitted: 35, under_review: 30, interview: 20, withdrawn: 7, rejected: 8 })
            : rand.weighted({ rejected: 60, withdrawn: 40 });
        const submittedAt = addHours(publishedAt, 24 * rand.int(1, 30));
        const created = submittedAt > new Date() ? daysAgo(rand.int(1, 5)) : submittedAt;
        const [app] = await sql<{ id: number; reference_code: string }[]>`
          INSERT INTO adoption_applications (listing_id, animal_id, shelter_id, applicant_id, phone, address, home_type,
            home_ownership, has_yard, household_size, has_children, other_pets, pet_experience, hours_alone, reason, status,
            status_note, reviewed_by, decided_at, created_at, updated_at)
          VALUES (${listing.id}, ${a.id}, ${shelter.id}, ${applicant.id}, ${`09${rand.int(15, 99)}${String(rand.int(0, 9_999_999)).padStart(7, "0")}`},
            ${rand.pick(["Blk 4 Lot 12, Phase 2", "123 Mabini St.", "Unit 8B, Tower 1", "45 Rizal Ave.", "Purok 3"])},
            ${rand.pick(["house", "house", "apartment", "condo", "townhouse"])}, ${rand.pick(["own", "rent", "living_with_family"])},
            ${rand.chance(0.5)}, ${rand.int(1, 6)}, ${rand.chance(0.4)},
            ${rand.pick([null, "One senior Aspin", "Two cats", "A rescued Puspin"])},
            ${rand.pick(["Grew up with dogs in the province.", "First-time adopter; attended a responsible pet ownership seminar.", "Have fostered kittens for a rescue group before."])},
            ${rand.int(2, 9)},
            ${rand.pick([`We fell in love with ${name}'s photos and we have space and time at home.`, `Looking for a companion for our senior dog, and ${name} seems calm enough.`, "I work from home and can give a rescue the attention it needs."])},
            ${appStatus},
            ${appStatus === "rejected" ? "Thank you for applying. We chose an applicant whose home better fits this animal's needs." : appStatus === "interview" ? "Please expect a call to schedule a video interview." : null},
            ${["submitted"].includes(appStatus) ? null : shelter.managerId},
            ${["approved", "rejected", "completed"].includes(appStatus) ? addHours(created, 24 * rand.int(2, 6)) : null},
            ${created}, ${created})
          RETURNING id, reference_code`;

        if (appStatus === "completed") {
          const adoptedOn = daysAgo(rand.int(5, 60));
          const [adoption] = await sql<{ id: number }[]>`
            INSERT INTO adoptions (application_id, animal_id, shelter_id, adopter_id, adopter_name, adopted_on, fee_paid, notes, recorded_by, created_at)
            VALUES (${app.id}, ${a.id}, ${shelter.id}, ${applicant.id}, ${applicant.name}, ${isoDate(adoptedOn)},
                    ${rand.pick([0, 500, 800])}, ${"Signed adoption agreement; vaccination card handed over."}, ${shelter.managerId}, ${adoptedOn})
            RETURNING id`;
          await sql`UPDATE shelter_animals SET outcome_date = ${isoDate(adoptedOn)} WHERE id = ${a.id}`;
          for (let f = 0; f < rand.int(0, 2); f++) {
            const fd = addHours(adoptedOn, 24 * (14 + f * 30));
            if (fd > new Date()) break;
            await sql`
              INSERT INTO adoption_followups (adoption_id, followup_date, method, wellbeing, notes, recorded_by, created_at)
              VALUES (${adoption.id}, ${isoDate(fd)}, ${rand.pick(["phone_call", "photo_update", "home_visit", "message"])},
                      ${rand.weighted({ thriving: 70, adjusting: 25, concerns: 5 })},
                      ${rand.pick(["Settled in well and sleeps beside the kids.", "Eating well; still nervous around visitors.", "Owner sent photos from a beach trip.", "Started obedience classes."])},
                      ${shelter.managerId}, ${fd})`;
          }
        }
        if (["submitted", "under_review"].includes(appStatus)) {
          await sql`
            INSERT INTO notifications (user_id, event_key, title, body, link, created_at)
            VALUES (${shelter.managerId}, 'adoption.application_received', ${`New application for ${name}`},
                    ${`${applicant.name} applied to adopt ${name} (${app.reference_code}).`}, ${`/shelter/applications/${app.id}`}, ${created})`;
        }
      }
    }
    const [{ n: occupied }] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM shelter_animals WHERE shelter_id = ${shelter.id} AND status IN ('in_care', 'available', 'reserved')`;
    await sql`
      UPDATE shelters SET capacity_available = GREATEST(capacity_total - ${occupied}, 0), capacity_updated_at = now()
       WHERE id = ${shelter.id}`;
    void inCare;
  }
  return animals;
}

// ---------------------------------------------------------------------------
// Lost and found
// ---------------------------------------------------------------------------

type PetDef = { kind: "lost" | "found"; type: string; name?: string; breed: string; color: string; sex: string; size: string; age: string; marks: string; collar: boolean; city: CityKey };

const PET_PAIRS: [PetDef, PetDef][] = [
  [
    { kind: "lost", type: "dog", name: "Choco", breed: "Aspin", color: "Brown with white chest", sex: "male", size: "medium", age: "adult", marks: "Red collar with a small bell; notch on the left ear", collar: true, city: "marikina" },
    { kind: "found", type: "dog", breed: "Mixed breed", color: "Brown, white patch on chest", sex: "male", size: "medium", age: "adult", marks: "Red collar, left ear has a small cut", collar: true, city: "marikina" },
  ],
  [
    { kind: "lost", type: "cat", name: "Mochi", breed: "Puspin", color: "Orange tabby", sex: "female", size: "small", age: "young", marks: "Short bent tail", collar: false, city: "quezonCity" },
    { kind: "found", type: "cat", breed: "Puspin", color: "Orange tabby", sex: "female", size: "small", age: "young", marks: "Crooked tail, very friendly", collar: false, city: "quezonCity" },
  ],
  [
    { kind: "lost", type: "dog", name: "Snow", breed: "Japanese Spitz", color: "White", sex: "female", size: "small", age: "adult", marks: "Pink harness, recently groomed", collar: true, city: "cebu" },
    { kind: "found", type: "dog", breed: "Spitz", color: "White, fluffy", sex: "female", size: "small", age: "adult", marks: "Wearing a pink harness", collar: true, city: "cebu" },
  ],
];

const SINGLE_PETS: PetDef[] = [
  { kind: "lost", type: "dog", name: "Bruno", breed: "Labrador mix", color: "Black", sex: "male", size: "large", age: "adult", marks: "Gray muzzle, limps slightly on the right front leg", collar: false, city: "pasig" },
  { kind: "lost", type: "dog", name: "Princess", breed: "Shih Tzu", color: "White and gold", sex: "female", size: "small", age: "senior", marks: "Cloudy left eye", collar: true, city: "makati" },
  { kind: "lost", type: "cat", name: "Oreo", breed: "Puspin", color: "Black and white", sex: "male", size: "medium", age: "adult", marks: "White mustache marking", collar: true, city: "manila" },
  { kind: "lost", type: "dog", name: "Kidlat", breed: "Aspin", color: "Brindle", sex: "male", size: "medium", age: "young", marks: "Lightning-shaped white mark on forehead", collar: false, city: "caloocan" },
  { kind: "lost", type: "bird", name: "Kiwi", breed: "Lovebird", color: "Green with peach face", sex: "unknown", size: "small", age: "adult", marks: "Leg band, says a few words", collar: false, city: "taguig" },
  { kind: "lost", type: "dog", name: "Peanut", breed: "Dachshund", color: "Brown", sex: "female", size: "small", age: "adult", marks: "Microchipped; blue collar with name tag", collar: true, city: "davao" },
  { kind: "lost", type: "cat", name: "Luna", breed: "Siamese mix", color: "Cream with dark points", sex: "female", size: "small", age: "adult", marks: "Blue eyes, very vocal", collar: false, city: "iloilo" },
  { kind: "lost", type: "dog", name: "Max", breed: "Golden Retriever", color: "Golden", sex: "male", size: "large", age: "adult", marks: "Green collar, scar on the nose", collar: true, city: "baguio" },
  { kind: "lost", type: "rabbit", name: "Bunbun", breed: "Holland Lop", color: "Gray", sex: "female", size: "small", age: "young", marks: "Floppy ears, one ear darker", collar: false, city: "antipolo" },
  { kind: "lost", type: "dog", name: "Tala", breed: "Aspin", color: "Black with tan legs", sex: "female", size: "medium", age: "adult", marks: "Spayed (ear tipped)", collar: false, city: "bacolod" },
  { kind: "lost", type: "cat", name: "Ginger", breed: "Puspin", color: "Orange", sex: "male", size: "medium", age: "senior", marks: "Missing upper canine tooth", collar: false, city: "cagayanDeOro" },
  { kind: "lost", type: "dog", name: "Lucky", breed: "Beagle", color: "Tricolor", sex: "male", size: "medium", age: "young", marks: "Very friendly, answers to Lucky", collar: true, city: "calamba" },
  { kind: "lost", type: "dog", name: "Coco", breed: "Pomeranian", color: "Orange", sex: "female", size: "small", age: "adult", marks: "Recently shaved", collar: false, city: "paranaque" },
  { kind: "lost", type: "cat", name: "Tiger", breed: "Puspin", color: "Gray tabby", sex: "male", size: "medium", age: "adult", marks: "Neutered, notched right ear", collar: false, city: "mandaue" },
  { kind: "lost", type: "dog", name: "Biscuit", breed: "Aspin mix", color: "Cream", sex: "male", size: "small", age: "young", marks: "Curly tail, afraid of motorcycles", collar: true, city: "quezonCity" },
  { kind: "found", type: "dog", breed: "Aspin", color: "Black", sex: "female", size: "medium", age: "adult", marks: "Lactating, seems to have puppies nearby", collar: false, city: "caloocan" },
  { kind: "found", type: "cat", breed: "Persian mix", color: "White", sex: "male", size: "medium", age: "adult", marks: "Long fur, matted, clearly someone's pet", collar: true, city: "makati" },
  { kind: "found", type: "dog", breed: "Chihuahua", color: "Fawn", sex: "male", size: "small", age: "senior", marks: "Few teeth left, wearing a sweater", collar: false, city: "pasig" },
  { kind: "found", type: "dog", breed: "Aspin", color: "Brown", sex: "male", size: "medium", age: "young", marks: "Rope around the neck, very thin", collar: false, city: "davao" },
  { kind: "found", type: "bird", breed: "Cockatiel", color: "Gray with yellow head", sex: "unknown", size: "small", age: "adult", marks: "Very tame, whistles", collar: false, city: "lapulapu" },
  { kind: "found", type: "cat", breed: "Puspin", color: "Calico", sex: "female", size: "small", age: "young", marks: "Pink collar without a tag", collar: true, city: "taguig" },
  { kind: "found", type: "dog", breed: "Shih Tzu", color: "Black and white", sex: "male", size: "small", age: "adult", marks: "Groomed, red bandana", collar: false, city: "manila" },
];

export async function seedLostFound(rand: Random, people: People) {
  const reporters = people.clients.slice(0, 26);
  let count = 0;
  const insert = async (def: PetDef, opts: { daysAgo: number; status: string; reporter: People["clients"][number]; near?: Place }) => {
    const place = opts.near
      ? { ...opts.near, lat: opts.near.lat + (rand.next() - 0.5) * 0.008, lng: opts.near.lng + (rand.next() - 0.5) * 0.008 }
      : await pointIn(def.city, rand);
    const eventDate = daysAgo(opts.daysAgo);
    const createdAt = addHours(eventDate, rand.int(2, 20));
    const [row] = await sql<{ id: number; reference_code: string }[]>`
      INSERT INTO lost_found_reports (kind, reporter_id, pet_name, animal_type, breed, color, sex, size, age_group,
        distinguishing_marks, has_collar, microchipped, description, event_date, latitude, longitude, address, landmark,
        region_code, province_code, city_code, barangay_code, contact_phone, show_phone, current_location, status,
        status_reason, resolved_at, reviewed_by, reviewed_at, created_at, updated_at)
      VALUES (${def.kind}, ${opts.reporter.id}, ${def.name ?? null}, ${def.type}, ${def.breed}, ${def.color}, ${def.sex},
        ${def.size}, ${def.age}, ${def.marks}, ${def.collar}, ${def.marks.toLowerCase().includes("microchip")},
        ${def.kind === "lost"
          ? `Last seen ${rand.pick(["near the gate when the door was left open", "during the fireworks on New Year's Eve", "chasing a cat across the street", "while out on a walk; slipped the leash"])}. Please message me if you see ${def.sex === "female" ? "her" : def.sex === "male" ? "him" : "them"}.`
          : `Found ${rand.pick(["wandering near the church", "hiding under our car", "at the jeepney terminal", "outside our gate this morning"])}. Currently safe with us, looking for the owner.`},
        ${isoDate(eventDate)}, ${place.lat}, ${place.lng}, ${`Brgy. ${place.barangay_name}, ${place.city_name}`},
        ${rand.pick(["Near the barangay hall", "Corner of the main road", "Beside the chapel", "Subdivision entrance"])},
        ${place.region_code}, ${place.province_code}, ${place.city_code}, ${place.barangay_code},
        ${`09${rand.int(15, 99)}${String(rand.int(0, 9_999_999)).padStart(7, "0")}`}, ${rand.chance(0.6)},
        ${def.kind === "found" ? rand.pick(["with_finder", "with_finder", "at_vet", "at_shelter"]) : null},
        ${opts.status}, ${opts.status === "rejected" ? "The photos did not show a pet; please repost with a clear photo." : null},
        ${["reunited", "closed"].includes(opts.status) ? addHours(createdAt, 24 * rand.int(1, 6)) : null},
        ${opts.status === "pending" ? null : people.admins[0].id}, ${opts.status === "pending" ? null : addHours(createdAt, 2)},
        ${createdAt}, ${createdAt})
      RETURNING id, reference_code`;
    count++;
    return { ...row, place };
  };

  for (const [lost, found] of PET_PAIRS) {
    const days = rand.int(2, 12);
    const owner = rand.pick(reporters);
    const lostRow = await insert(lost, { daysAgo: days, status: "active", reporter: owner });
    const finder = rand.pick(reporters.filter((r) => r.id !== owner.id));
    await insert(found, { daysAgo: Math.max(0, days - rand.int(0, 2)), status: "active", reporter: finder, near: lostRow.place });
  }
  for (const def of SINGLE_PETS) {
    const status = rand.weighted({ active: 62, reunited: 18, closed: 8, pending: 10, rejected: 2 });
    await insert(def, { daysAgo: status === "pending" ? rand.int(0, 1) : rand.int(1, 70), status, reporter: rand.pick(reporters) });
  }
  return count;
}

// ---------------------------------------------------------------------------
// Feedback, announcements, audit trail
// ---------------------------------------------------------------------------

export async function seedFeedbackAndAnnouncements(rand: Random, people: People) {
  const vets = await sql<{ id: number; name: string }[]>`SELECT id, name FROM vet_services ORDER BY random() LIMIT 4`;
  const sp = await sql<{ id: number; scientific_name: string; common_name: string | null }[]>`
    SELECT id, scientific_name, common_name FROM species WHERE observation_count > 50 ORDER BY random() LIMIT 2`;
  const items: { target: string; id: string | null; label: string | null; issue: string; message: string; suggestion?: string; status: string; response?: string }[] = [];
  if (vets[0]) items.push({ target: "vet_service", id: String(vets[0].id), label: vets[0].name, issue: "permanently_closed", message: "This clinic closed last year. The space is now a milk tea shop.", status: "open" });
  if (vets[1]) items.push({ target: "vet_service", id: String(vets[1].id), label: vets[1].name, issue: "outdated_listing", message: "The phone number no longer works. They moved to a new number listed on their Facebook page.", suggestion: "Update the phone number and add their Facebook page.", status: "in_review" });
  if (vets[2]) items.push({ target: "vet_service", id: String(vets[2].id), label: vets[2].name, issue: "wrong_location", message: "The pin is about two blocks off. The clinic is on the corner beside the gas station.", status: "resolved", response: "Thanks! We moved the pin to the correct corner." });
  if (sp[0]) items.push({ target: "species", id: String(sp[0].id), label: sp[0].common_name ?? sp[0].scientific_name, issue: "incorrect_information", message: "The local name listed is used for a different species in our province.", suggestion: "Remove the local name or note the region where it is used.", status: "open" });
  if (sp[1]) items.push({ target: "species", id: String(sp[1].id), label: sp[1].common_name ?? sp[1].scientific_name, issue: "incorrect_information", message: "The habitat section is missing. This species is common in mangroves.", status: "dismissed", response: "Thanks for the note. We only publish habitat details from cited sources; we will add it once a source is confirmed." });
  items.push({ target: "general", id: null, label: null, issue: "other", message: "It would help if the map showed which clinics are open on Sundays.", status: "open" });

  for (const f of items) {
    const reporter = rand.pick(people.clients.slice(0, 20));
    const created = daysAgo(rand.int(1, 40));
    await sql`
      INSERT INTO feedback_reports (user_id, target_type, target_id, target_label, issue_type, message, suggested_correction,
                                    status, admin_response, handled_by, handled_at, created_at, updated_at)
      VALUES (${reporter.id}, ${f.target}, ${f.id}, ${f.label}, ${f.issue}, ${f.message}, ${f.suggestion ?? null}, ${f.status},
              ${f.response ?? null}, ${f.status === "open" ? null : people.admins[0].id},
              ${f.status === "open" ? null : addHours(created, 30)}, ${created}, ${created})`;
  }

  await sql`
    INSERT INTO announcements (title, body, audience, level, starts_at, ends_at, created_by)
    VALUES
      ('Typhoon season reminder',
       'Bring pets indoors during heavy rain and never leave animals tied outside. If you see a stranded animal, report it with a clear landmark so rescuers can find it quickly.',
       'everyone', 'info', now() - interval '3 days', now() + interval '30 days', ${people.admins[0].id}),
      ('Record outcomes before closing a case',
       'Please choose an outcome and add a short note (and a photo if you can) before marking a case resolved. These records feed the monthly rescue report.',
       'rescuer', 'warning', now() - interval '1 day', NULL, ${people.admins[0].id})`;

  const audit = [
    { actor: people.admins[0], action: "shelter.verified", type: "shelter", id: people.shelters[0].id, summary: `Verified shelter ${people.shelters[0].name}`, days: 210 },
    { actor: people.admins[0], action: "shelter.verified", type: "shelter", id: people.shelters[1].id, summary: `Verified shelter ${people.shelters[1].name}`, days: 205 },
    { actor: people.admins[0], action: "shelter.verified", type: "shelter", id: people.shelters[2].id, summary: `Verified shelter ${people.shelters[2].name}`, days: 200 },
    { actor: people.admins[0], action: "user.created", type: "user", id: people.rescuers[2].id, summary: `Created rescuer account for ${people.rescuers[2].name}`, days: 260 },
    { actor: people.admins[1], action: "settings.updated", type: "settings", id: null, summary: "Changed duplicate detection radius to 50 m", days: 40 },
  ];
  for (const a of audit) {
    await sql`
      INSERT INTO audit_logs (actor_id, actor_label, actor_role, action, entity_type, entity_id, summary, created_at)
      VALUES (${a.actor.id}, ${a.actor.name}, 'admin', ${a.action}, ${a.type}, ${a.id}, ${a.summary}, ${daysAgo(a.days)})`;
  }
  return items.length;
}
