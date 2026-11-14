import { sql } from "@/config/database";
import { isReusableLicense, mediumPhotoUrl, normalizeLicense } from "@/lib/photo-licenses";

const UA = "PawMapPH/1.0 (capstone research project; animal rescue GIS for the Philippines)";

async function getJson<T>(url: string): Promise<T | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as T;
    } catch {
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  return null;
}

type Vernacular = { vernacularName: string; language?: string };

function firstSentences(text: string, max = 3) {
  const parts = text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text];
  return parts.slice(0, max).join("").trim();
}


type SpeciesRow = {
  id: number;
  gbif_key: string | null;
  scientific_name: string;
  category: string | null;
  common_name: string | null;
  image_url: string | null;
  description: string | null;
  habitat: string | null;
};

// --- Photos ------------------------------------------------------------------

type PhotoTarget = Pick<SpeciesRow, "id" | "gbif_key" | "scientific_name" | "category">;
type PhotoFields = { image_url: string; image_credit: string | null; image_license: string | null; image_source: string | null };

// Museum specimens of these are mostly skins, skulls or jars, so they only get field or Wikipedia photos.
const VERTEBRATES = new Set(["mammals", "birds", "reptiles", "amphibians", "fishes"]);

type GbifMedia = { type?: string; identifier?: string; license?: string; creator?: string; rightsHolder?: string };
type GbifOccurrence = { key: number; species?: string; scientificName?: string; references?: string; recordedBy?: string; media?: GbifMedia[] };

/** A photo of the taxon from GBIF records matching `filter`, iNaturalist's first (quick ~500px renditions). */
async function gbifPhoto(s: PhotoTarget, filter: string): Promise<PhotoFields | null> {
  const data = await getJson<{ results: GbifOccurrence[] }>(
    `https://api.gbif.org/v1/occurrence/search?taxonKey=${s.gbif_key}&mediaType=StillImage&limit=20${filter}`,
  );
  const found: { o: GbifOccurrence; m: GbifMedia & { identifier: string } }[] = [];
  for (const o of data?.results ?? []) {
    for (const m of o.media ?? []) {
      // https only: plain-http images are blocked on an https site.
      if (m.type === "StillImage" && m.identifier?.startsWith("https://") && isReusableLicense(m.license)) {
        found.push({ o, m: { ...m, identifier: m.identifier } });
      }
    }
  }
  const hit = found.find((f) => f.m.identifier.includes("inaturalist")) ?? found[0];
  if (!hit) return null;
  // A group (genus, family…) is shown by one of its species; the credit says which.
  const pictured = hit.o.species ?? hit.o.scientificName?.split(" ").slice(0, 2).join(" ");
  const note = pictured && !s.scientific_name.toLowerCase().startsWith(pictured.toLowerCase()) ? `(pictured: ${pictured})` : null;
  const creator = hit.m.creator ?? hit.m.rightsHolder ?? hit.o.recordedBy ?? null;
  return {
    image_url: mediumPhotoUrl(hit.m.identifier),
    image_credit: [creator, note].filter(Boolean).join(" ") || null,
    image_license: normalizeLicense(hit.m.license),
    image_source: hit.o.references?.startsWith("http") ? hit.o.references : `https://www.gbif.org/occurrence/${hit.o.key}`,
  };
}

/** GBIF field photos (the Philippines first, then anywhere), then, for invertebrates, any record's photo. */
async function gbifPhotoFor(s: PhotoTarget) {
  if (!s.gbif_key) return null;
  return (
    (await gbifPhoto(s, "&basisOfRecord=HUMAN_OBSERVATION&country=PH")) ??
    (await gbifPhoto(s, "&basisOfRecord=HUMAN_OBSERVATION")) ??
    (VERTEBRATES.has(s.category ?? "") ? null : await gbifPhoto(s, ""))
  );
}

type Rename = { from: string; to: string };
type WikiPage = { title: string; pageimage?: string; thumbnail?: { source: string } };
type CommonsFile = { title: string; missing?: string; imageinfo?: { extmetadata?: Record<string, { value?: string }> }[] };

/**
 * Lead images of the English Wikipedia articles named after these taxa (up to 50 per call),
 * with author and license from Wikimedia Commons. Range maps and drawings are skipped, and
 * so are files kept only on Wikipedia, which aren't freely licensed.
 */
async function wikipediaPhotos(names: string[]): Promise<Map<string, PhotoFields>> {
  const out = new Map<string, PhotoFields>();
  if (!names.length) return out;
  const data = await getJson<{ query?: { normalized?: Rename[]; redirects?: Rename[]; pages?: Record<string, WikiPage> } }>(
    `https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=thumbnail|name&pithumbsize=500&titles=${names.map(encodeURIComponent).join("|")}`,
  );
  const q = data?.query;
  if (!q?.pages) return out;
  const renamed = (list?: Rename[]) => new Map((list ?? []).map((r) => [r.from, r.to]));
  const normalized = renamed(q.normalized);
  const redirects = renamed(q.redirects);
  const pages = new Map(Object.values(q.pages).map((p) => [p.title, p]));
  const fileKey = (f: string) => f.replace(/^File:/, "").replace(/_/g, " ");

  const leads = new Map<string, { file: string; thumb: string }>();
  for (const name of names) {
    const title = normalized.get(name) ?? name;
    const page = pages.get(redirects.get(title) ?? title);
    if (!page?.pageimage || !page.thumbnail?.source) continue;
    if (/\.(svg|gif)$|map|range|distribution|locator|diagram|drawing|illustration|skeleton|skull|plate\b|\bfig\b/i.test(page.pageimage)) continue;
    leads.set(name, { file: page.pageimage, thumb: page.thumbnail.source });
  }
  if (!leads.size) return out;

  const files = [...new Set([...leads.values()].map((l) => fileKey(l.file)))];
  const info = await getJson<{ query?: { pages?: Record<string, CommonsFile> } }>(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=extmetadata&iiextmetadatafilter=LicenseShortName|Artist&titles=${files.map((f) => encodeURIComponent(`File:${f}`)).join("|")}`,
  );
  const licensed = new Map<string, { license: string; artist: string | null }>();
  for (const p of Object.values(info?.query?.pages ?? {})) {
    const meta = p.imageinfo?.[0]?.extmetadata;
    const license = meta?.LicenseShortName?.value?.trim();
    if (p.missing !== undefined || !license || !isReusableLicense(license)) continue;
    const artist = meta?.Artist?.value?.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 120) || null;
    licensed.set(fileKey(p.title), { license, artist });
  }
  for (const [name, lead] of leads) {
    const file = fileKey(lead.file);
    const meta = licensed.get(file);
    if (!meta) continue;
    out.set(name, {
      image_url: lead.thumb,
      image_credit: meta.artist,
      image_license: meta.license,
      image_source: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, "_"))}`,
    });
  }
  return out;
}

// Wikipedia articles are named after real names, not BOLD barcode clusters ("BOLD:AAA1234").
const wikiName = (s: PhotoTarget) => /^[A-Z][a-z]+( [a-z-]+){0,2}$/.test(s.scientific_name);

/** One species' photo, from the same sources as fillSpeciesPhotos (admin "refresh"). */
async function findSpeciesPhoto(s: PhotoTarget): Promise<PhotoFields | null> {
  return (await gbifPhotoFor(s)) ?? (wikiName(s) ? (await wikipediaPhotos([s.scientific_name])).get(s.scientific_name) ?? null : null);
}

/**
 * Finds a real photo for every species that has none, most-recorded first: GBIF field
 * photos (mostly iNaturalist; the Philippines first), museum specimen photos for
 * invertebrates, then Wikipedia's lead image. Only reusable licenses are taken, and every
 * photo keeps its photographer, license and source, like the photos that came with the
 * GBIF records. A species with nothing found is asked about again after 90 days.
 */
export async function fillSpeciesPhotos(progress?: (fraction: number, message?: string) => Promise<void>) {
  const targets = await sql<PhotoTarget[]>`
    SELECT s.id, s.gbif_key::text, s.scientific_name, c.slug AS category
      FROM species s LEFT JOIN animal_categories c ON c.id = s.category_id
     WHERE s.image_url IS NULL AND (s.photo_checked_at IS NULL OR s.photo_checked_at < now() - interval '90 days')
     ORDER BY s.observation_count DESC, s.id`;
  let found = 0;
  for (let i = 0; i < targets.length; i += 50) {
    const chunk = targets.slice(i, i + 50);
    const photos = new Map<number, PhotoFields>();
    const queue = chunk.slice();
    // A few lookups at a time, to stay polite to the GBIF API.
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        const photo = await gbifPhotoFor(s);
        if (photo) photos.set(s.id, photo);
      }
    }));
    const misses = chunk.filter((s) => !photos.has(s.id) && wikiName(s));
    const wiki = await wikipediaPhotos(misses.map((s) => s.scientific_name));
    for (const s of misses) {
      const photo = wiki.get(s.scientific_name);
      if (photo) photos.set(s.id, photo);
    }
    for (const [id, photo] of photos) {
      // Never over a photo someone added meanwhile.
      await sql`UPDATE species SET ${sql(photo)} WHERE id = ${id} AND image_url IS NULL`;
    }
    await sql`UPDATE species SET photo_checked_at = now() WHERE id = ANY(${chunk.map((s) => s.id)}::int[])`;
    found += photos.size;
    const checked = Math.min(i + 50, targets.length);
    await progress?.(checked / targets.length, `Checked ${checked.toLocaleString()} of ${targets.length.toLocaleString()} species, found ${found.toLocaleString()} photos`);
  }
  return { checked: targets.length, found };
}

// --- Names, descriptions and habitat ----------------------------------------------

/**
 * Looks up names, a short description, habitat and a photo for one species.
 * Sources: Wikipedia REST API (summary text, CC BY-SA 4.0, attributed on the
 * species page), the GBIF species API (vernacular names, habitat flags) and the
 * photo sources above. Only fills fields that are empty, so manual edits are
 * never overwritten.
 */
async function lookupSpecies(s: SpeciesRow) {
  const changes: Record<string, string | null> = {};

  // Wikipedia's article title is usually the most familiar English name
  // (e.g. "Cane toad"), so it wins over GBIF's unordered vernacular list.
  if (!s.description || !s.common_name) {
    const title = encodeURIComponent(s.scientific_name.replace(/ /g, "_"));
    const summary = await getJson<{
      type: string; title: string; extract?: string;
      thumbnail?: { source: string }; content_urls?: { desktop?: { page?: string } };
    }>(`https://en.wikipedia.org/api/rest_v1/page/summary/${title}?redirect=true`);
    if (summary && summary.type === "standard" && summary.extract && summary.extract.length > 60) {
      if (!s.description) {
        changes.description = firstSentences(summary.extract, 4);
        changes.description_source = summary.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${title}`;
        changes.description_license = "CC BY-SA 4.0";
      }
      if (!s.common_name && summary.title && summary.title.toLowerCase() !== s.scientific_name.toLowerCase()) {
        changes.common_name = summary.title.charAt(0).toUpperCase() + summary.title.slice(1);
      }
    }
  }

  // Looked for even when the text is complete, with the photographer and license recorded.
  if (!s.image_url) {
    const photo = await findSpeciesPhoto(s);
    if (photo) Object.assign(changes, photo);
    changes.photo_checked_at = new Date().toISOString();
  }

  if (s.gbif_key) {
    const names = await getJson<{ results: Vernacular[] }>(`https://api.gbif.org/v1/species/${s.gbif_key}/vernacularNames?limit=100`);
    const eng = names?.results.find((v) => v.language === "eng")?.vernacularName;
    const local = [...new Set((names?.results ?? [])
      .filter((v) => ["tgl", "fil", "ceb", "hil", "ilo"].includes(v.language ?? ""))
      .map((v) => v.vernacularName.trim()))].slice(0, 4);
    if (!s.common_name && !changes.common_name && eng) changes.common_name = eng.replace(/\b\w/g, (c, i) => (i === 0 ? c.toUpperCase() : c));
    if (local.length) changes.local_names = local.join(", ");

    if (!s.habitat) {
      const profiles = await getJson<{ results: { marine?: boolean; freshwater?: boolean; terrestrial?: boolean }[] }>(
        `https://api.gbif.org/v1/species/${s.gbif_key}/speciesProfiles?limit=50`,
      );
      const kinds = new Set<string>();
      for (const p of profiles?.results ?? []) {
        if (p.terrestrial) kinds.add("Terrestrial");
        if (p.freshwater) kinds.add("Freshwater");
        if (p.marine) kinds.add("Marine");
      }
      if (kinds.size) changes.habitat = [...kinds].join(", ");
    }
  }
  return changes;
}

async function saveLookup(id: number, changes: Record<string, string | null>) {
  if (Object.keys(changes).length) {
    await sql`UPDATE species SET ${sql(changes)}, enriched_at = now() WHERE id = ${id}`;
  } else {
    await sql`UPDATE species SET enriched_at = now() WHERE id = ${id}`;
  }
}

/** Enriches the most-observed species that have not been looked up yet. */
export async function enrichSpecies(limit: number, progress?: (fraction: number, message?: string) => Promise<void>) {
  const species = await sql<SpeciesRow[]>`
    SELECT s.id, s.gbif_key::text, s.scientific_name, c.slug AS category, s.common_name, s.image_url, s.description, s.habitat
      FROM species s LEFT JOIN animal_categories c ON c.id = s.category_id
     WHERE s.enriched_at IS NULL AND s.scientific_name ~ '^[A-Z][a-z]+ [a-z-]+'
     ORDER BY s.observation_count DESC
     LIMIT ${limit}`;
  let done = 0;
  let updated = 0;
  const queue = species.slice();
  const workers = Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const s = queue.shift()!;
      const changes = await lookupSpecies(s);
      if (Object.keys(changes).length) updated++;
      await saveLookup(s.id, changes);
      done++;
      if (progress && done % 10 === 0) await progress(done / species.length, `Enriched ${done} of ${species.length} species`);
    }
  });
  await Promise.all(workers);
  return { checked: species.length, updated };
}

/** Re-runs the lookup for one species (admin "refresh" button). Returns the fields filled. */
export async function enrichSpeciesById(id: number) {
  const [s] = await sql<SpeciesRow[]>`
    SELECT s.id, s.gbif_key::text, s.scientific_name, c.slug AS category, s.common_name, s.image_url, s.description, s.habitat
      FROM species s LEFT JOIN animal_categories c ON c.id = s.category_id
     WHERE s.id = ${id}`;
  if (!s) return null;
  const changes = await lookupSpecies(s);
  await saveLookup(s.id, changes);
  // What was filled, as a person would name it: the four image columns are one "photo", and
  // bookkeeping (when the photo search ran, where a description came from) isn't listed.
  const filled = Object.keys(changes).filter((k) => !/^(image_|description_|photo_checked_at$)/.test(k));
  if (changes.image_url) filled.push("photo");
  return filled;
}
