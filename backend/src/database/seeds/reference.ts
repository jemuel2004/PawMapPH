import { sql } from "@/config/database";

export const CATEGORIES = [
  { slug: "mammals", name: "Mammals", kind: "wildlife", groups: ["Mammalia"],
    description: "Fruit bats, tarsiers, civets, deer, dugongs and other animals that nurse their young." },
  { slug: "birds", name: "Birds", kind: "wildlife", groups: ["Aves"],
    description: "Resident and migratory birds, from the Philippine eagle to shorebirds on the flyway." },
  { slug: "reptiles", name: "Reptiles", kind: "wildlife",
    groups: ["Reptilia", "Squamata", "Testudines", "Crocodylia", "Sauria", "Serpentes"],
    description: "Lizards, snakes, sea turtles and crocodiles." },
  { slug: "amphibians", name: "Amphibians", kind: "wildlife", groups: ["Amphibia", "Anura", "Caudata", "Gymnophiona"],
    description: "Frogs, toads and caecilians, many found only in the Philippines." },
  { slug: "fishes", name: "Fishes", kind: "wildlife",
    groups: ["Actinopterygii", "Actinopteri", "Teleostei", "Elasmobranchii", "Chondrichthyes", "Holocephali", "Sarcopterygii", "Myxini", "Petromyzonti", "Cladistii"],
    description: "Freshwater and marine fishes, sharks and rays." },
  { slug: "insects", name: "Insects", kind: "wildlife", groups: ["Insecta"],
    description: "Butterflies, beetles, dragonflies and other insects." },
  { slug: "arachnids", name: "Spiders and arachnids", kind: "wildlife", groups: ["Arachnida"],
    description: "Spiders, scorpions, ticks and mites." },
  { slug: "mollusks", name: "Mollusks", kind: "wildlife",
    groups: ["Gastropoda", "Bivalvia", "Cephalopoda", "Polyplacophora", "Scaphopoda", "Mollusca"],
    description: "Land and sea snails, clams, octopuses and squid." },
  { slug: "crustaceans", name: "Crustaceans", kind: "wildlife",
    groups: ["Malacostraca", "Maxillopoda", "Hexanauplia", "Thecostraca", "Copepoda", "Branchiopoda", "Ostracoda"],
    description: "Crabs, shrimps, lobsters and barnacles." },
  { slug: "corals-and-jellyfish", name: "Corals and jellyfish", kind: "wildlife",
    groups: ["Anthozoa", "Hydrozoa", "Scyphozoa", "Cubozoa", "Cnidaria"],
    description: "Reef-building corals, sea anemones and jellyfish." },
  { slug: "echinoderms", name: "Sea stars and urchins", kind: "wildlife",
    groups: ["Echinoidea", "Asteroidea", "Holothuroidea", "Ophiuroidea", "Crinoidea", "Echinodermata"],
    description: "Sea stars, sea urchins, sea cucumbers and brittle stars." },
  { slug: "domestic", name: "Domestic animals", kind: "domestic", groups: [],
    description: "Dogs, cats and other companion or farm animals." },
  { slug: "other-animals", name: "Other animals", kind: "wildlife", groups: [],
    description: "Worms, sponges and other groups not listed above." },
] as const;

export const NOTIFICATION_EVENTS = [
  { key: "rescue.submitted", name: "New rescue report", audience: "Administrators",
    description: "Sent to administrators when someone submits a rescue report.",
    title: "New rescue report {{ref}}", body: "{{animal}} reported in {{place}}. Urgency: {{urgency}}." },
  { key: "rescue.status_changed", name: "Rescue report update", audience: "Person who reported",
    description: "Sent to the reporter whenever their report changes status.",
    title: "Report {{ref}}: {{status}}", body: "{{note}}" },
  { key: "rescue.assigned", name: "Case assigned to rescuer", audience: "Assigned rescuer",
    description: "Sent to a rescuer when an administrator assigns them a case.",
    title: "New case assigned: {{ref}}", body: "{{animal}} in {{place}}. Urgency: {{urgency}}." },
  { key: "rescue.rescuer_update", name: "Rescuer case update", audience: "Administrators",
    description: "Sent to administrators when a rescuer accepts, starts or closes a case.",
    title: "{{ref}} is now {{status}}", body: "Updated by {{rescuer}}." },
  { key: "lostfound.status", name: "Lost and found report update", audience: "Person who posted",
    description: "Sent when a lost or found report is approved, rejected or closed.",
    title: "Your {{kind}} report {{ref}} is {{status}}", body: "{{note}}" },
  { key: "lostfound.contact", name: "Response to a lost and found report", audience: "Person who posted",
    description: "Sent when another user responds to a lost or found report.",
    title: "New response to {{ref}}", body: "{{sender}}: {{message}}" },
  { key: "adoption.application_received", name: "New adoption application", audience: "Shelter managers",
    description: "Sent to the shelter's managers when someone applies to adopt.",
    title: "New application for {{animal}}", body: "{{applicant}} applied to adopt {{animal}} ({{ref}})." },
  { key: "adoption.application_status", name: "Adoption application update", audience: "Applicant",
    description: "Sent to the applicant whenever their application changes status.",
    title: "Your application for {{animal}}: {{status}}", body: "{{note}}" },
  { key: "shelter.verification", name: "Shelter verification", audience: "Shelter managers",
    description: "Sent when an administrator verifies, rejects or suspends a shelter.",
    title: "{{shelter}} is now {{status}}", body: "{{note}}" },
  { key: "feedback.updated", name: "Feedback response", audience: "Person who sent feedback",
    description: "Sent when an administrator responds to a correction or feedback report.",
    title: "Update on your report {{ref}}", body: "{{response}}" },
  { key: "import.finished", name: "Dataset import finished", audience: "Administrator who started it",
    description: "Sent when a dataset import or validation run finishes.",
    title: "Import {{outcome}}: {{file}}", body: "{{inserted}} records added, {{errors}} rows rejected." },
  { key: "account.role_changed", name: "Account role changed", audience: "Account owner",
    description: "Sent when an administrator changes someone's role.",
    title: "Your account is now: {{role}}", body: "Your menu now shows the {{role}} tools." },
  { key: "announcement", name: "Announcement", audience: "Selected audience",
    description: "Sent when an administrator publishes an announcement with notifications turned on.",
    title: "{{title}}", body: "{{body}}" },
] as const;

export async function seedReference() {
  for (const [i, c] of CATEGORIES.entries()) {
    await sql`
      INSERT INTO animal_categories (slug, name, description, kind, taxon_groups, sort_order)
      VALUES (${c.slug}, ${c.name}, ${c.description}, ${c.kind}, ${c.groups as unknown as string[]}, ${i + 1})
      ON CONFLICT (slug) DO UPDATE SET taxon_groups = EXCLUDED.taxon_groups`;
  }
  for (const e of NOTIFICATION_EVENTS) {
    await sql`
      INSERT INTO notification_events (key, name, description, audience, title_template, body_template)
      VALUES (${e.key}, ${e.name}, ${e.description}, ${e.audience}, ${e.title}, ${e.body})
      ON CONFLICT (key) DO NOTHING`;
  }

  const sources = [
    { slug: "gbif-ph-animals", name: "GBIF: Philippine animal occurrences", source_type: "gbif",
      publisher: "Global Biodiversity Information Facility",
      description: "Georeferenced animal occurrence records for the Philippines aggregated by GBIF from iNaturalist, eBird, museum collections and research datasets. Each record keeps its own dataset and license.",
      url: "https://www.gbif.org/occurrence/search?country=PH&taxon_key=1",
      license: "CC0 / CC BY 4.0 / CC BY-NC 4.0 (per record)", license_url: "https://www.gbif.org/terms",
      citation: "GBIF.org (2026). GBIF Occurrence Search: country Philippines, kingdom Animalia. Retrieved via api.gbif.org.",
      record_url_template: "https://www.gbif.org/occurrence/{id}" },
    { slug: "openstreetmap-animal-services", name: "OpenStreetMap: veterinary clinics and shelters", source_type: "openstreetmap",
      publisher: "OpenStreetMap contributors",
      description: "Places tagged amenity=veterinary and amenity=animal_shelter in the Philippines, retrieved through the Overpass API.",
      url: "https://www.openstreetmap.org", license: "ODbL 1.0", license_url: "https://opendatacommons.org/licenses/odbl/1-0/",
      citation: "© OpenStreetMap contributors", record_url_template: "https://www.openstreetmap.org/{id}" },
    { slug: "psgc-boundaries", name: "PSGC administrative boundaries", source_type: "government",
      publisher: "Philippine Statistics Authority, compiled by faeldon/philippines-json-maps",
      description: "Region, province, city/municipality and barangay boundaries keyed by 10-digit PSGC codes (2026 Q3).",
      url: "https://github.com/faeldon/philippines-json-maps", license: "MIT (compilation)",
      license_url: "https://github.com/faeldon/philippines-json-maps/blob/master/LICENSE",
      citation: "Philippine Standard Geographic Code (PSGC), Philippine Statistics Authority.", record_url_template: null },
    { slug: "pawmap-community", name: "PawMap PH community reports", source_type: "internal",
      publisher: "PawMap PH", description: "Animal records entered by administrators and field teams through PawMap PH.",
      url: null, license: "Internal use", license_url: null, citation: null, record_url_template: null },
    { slug: "pawmap-demo", name: "PawMap PH demonstration data", source_type: "internal",
      publisher: "PawMap PH",
      description: "Sample shelters, accounts and case histories created for demonstrations and testing. Not real cases.",
      url: null, license: "Internal use", license_url: null, citation: null, record_url_template: null },
  ];
  for (const s of sources) {
    await sql`
      INSERT INTO data_sources (slug, name, source_type, publisher, description, url, license, license_url, citation, record_url_template)
      VALUES (${s.slug}, ${s.name}, ${s.source_type}, ${s.publisher}, ${s.description}, ${s.url}, ${s.license},
              ${s.license_url}, ${s.citation}, ${s.record_url_template})
      ON CONFLICT (slug) DO NOTHING`;
  }
  await sql`UPDATE data_sources SET retrieved_at = now() WHERE slug = 'psgc-boundaries' AND retrieved_at IS NULL`;
}

export async function sourceId(slug: string) {
  const [row] = await sql<{ id: number }[]>`SELECT id FROM data_sources WHERE slug = ${slug}`;
  return row.id;
}
