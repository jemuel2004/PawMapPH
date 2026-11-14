/**
 * Columns the observation importer understands. Header matching ignores case
 * and punctuation, so "decimalLatitude", "Latitude" and "lat" all map to
 * latitude. Darwin Core / GBIF names are included as aliases.
 */
export const IMPORT_FIELDS = [
  { key: "scientific_name", label: "Scientific name", required: true,
    aliases: ["scientificname", "species", "speciesname", "taxon", "taxonname", "name"] },
  { key: "latitude", label: "Latitude", required: true, aliases: ["lat", "decimallatitude", "y"] },
  { key: "longitude", label: "Longitude", required: true,
    aliases: ["lng", "lon", "long", "decimallongitude", "x"] },
  { key: "source_record_id", label: "Source record ID", required: false,
    aliases: ["recordid", "id", "gbifid", "occurrenceid", "catalognumber", "key", "sourceid"] },
  { key: "observed_on", label: "Date observed", required: false,
    aliases: ["date", "eventdate", "observedat", "observationdate", "dateobserved"] },
  { key: "common_name", label: "Common name", required: false,
    aliases: ["vernacularname", "common", "englishname"] },
  { key: "category", label: "Animal category", required: false, aliases: ["animalcategory", "group"] },
  { key: "iucn_status", label: "IUCN status", required: false,
    aliases: ["iucnredlistcategory", "iucn", "conservationstatus", "redlist"] },
  { key: "coordinate_uncertainty_m", label: "Coordinate uncertainty (m)", required: false,
    aliases: ["coordinateuncertaintyinmeters", "uncertainty", "accuracy", "positionalaccuracy"] },
  { key: "individual_count", label: "Individual count", required: false,
    aliases: ["individualcount", "count", "quantity", "abundance"] },
  { key: "basis_of_record", label: "Basis of record", required: false, aliases: ["basisofrecord"] },
  { key: "locality", label: "Locality", required: false,
    aliases: ["location", "place", "verbatimlocality", "site", "placename"] },
  { key: "recorded_by", label: "Recorded by", required: false, aliases: ["recordedby", "observer", "observername"] },
  { key: "license", label: "License", required: false, aliases: ["rights", "licenseurl"] },
  { key: "dataset_name", label: "Dataset name", required: false, aliases: ["datasetname", "dataset"] },
  { key: "source_url", label: "Source URL", required: false,
    aliases: ["url", "occurrenceurl", "gbifurl", "recordurl"] },
  { key: "original_url", label: "Original record URL", required: false, aliases: ["references"] },
  { key: "taxon_key", label: "Taxon key", required: false, aliases: ["specieskey", "taxonkey", "gbifkey"] },
  { key: "taxon_rank", label: "Taxon rank", required: false, aliases: ["taxonrank", "rank"] },
  { key: "kingdom", label: "Kingdom", required: false, aliases: [] },
  { key: "phylum", label: "Phylum", required: false, aliases: [] },
  { key: "class", label: "Class", required: false, aliases: ["classname"] },
  { key: "order", label: "Order", required: false, aliases: ["ordername"] },
  { key: "family", label: "Family", required: false, aliases: [] },
  { key: "genus", label: "Genus", required: false, aliases: [] },
  { key: "media_url", label: "Photo URL", required: false, aliases: ["imageurl", "photourl", "photo"] },
  { key: "media_license", label: "Photo license", required: false, aliases: ["imagelicense", "photolicense"] },
  { key: "media_creator", label: "Photo credit", required: false,
    aliases: ["imagecreator", "photocredit", "photographer"] },
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]["key"];
export type ColumnMapping = Partial<Record<ImportFieldKey, string>>;

export const normalizeHeader = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Picks a source column for each field by exact name first, then aliases. */
export function autoMapColumns(headers: string[]): ColumnMapping {
  const byNorm = new Map(headers.map((h) => [normalizeHeader(h), h]));
  const mapping: ColumnMapping = {};
  for (const field of IMPORT_FIELDS) {
    const candidates = [normalizeHeader(field.key), ...field.aliases];
    const hit = candidates.map((c) => byNorm.get(c)).find(Boolean);
    if (hit) mapping[field.key] = hit;
  }
  return mapping;
}

export function missingRequired(mapping: ColumnMapping) {
  return IMPORT_FIELDS.filter((f) => f.required && !mapping[f.key]).map((f) => f.label);
}

export const IMPORT_ERROR_LABELS: Record<string, string> = {
  missing_field: "Missing required value",
  invalid_coordinates: "Invalid coordinates",
  out_of_bounds: "Outside the Philippines",
  invalid_date: "Invalid date",
  invalid_number: "Invalid number",
  duplicate_in_file: "Duplicate within file",
  file_error: "File problem",
};
