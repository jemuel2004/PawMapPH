/**
 * Photo licenses and links, shared by the GBIF loader and the species photo lookup
 * (lib/enrich.ts), so every species photo follows the same rules.
 */

/** "http://creativecommons.org/licenses/by-nc/4.0/" → "CC BY-NC 4.0"; CC0 → "CC0 1.0". */
export function normalizeLicense(url: unknown): string | null {
  if (typeof url !== "string" || !url) return null;
  const u = url.toLowerCase();
  if (u.includes("publicdomain/zero")) return "CC0 1.0";
  if (u.includes("publicdomain/mark")) return "Public domain";
  const m = u.match(/licenses\/([a-z-]+)\/(\d\.\d)/);
  if (m) return `CC ${m[1].toUpperCase()} ${m[2]}`;
  return url;
}

/**
 * Licenses that let PawMap show a photo with credit: CC0, public domain, CC BY, BY-SA,
 * BY-NC and BY-NC-SA. "No derivatives" (ND) and all-rights-reserved photos are refused.
 */
export function isReusableLicense(license: unknown): boolean {
  if (typeof license !== "string") return false;
  const l = license.toLowerCase();
  if (/\bnd\b|-nd\b|\/nd\//.test(l)) return false;
  return (
    /creativecommons\.org\/(licenses\/by(-nc)?(-sa)?\/|publicdomain\/(zero|mark))/.test(l) ||
    /^(cc0|public domain|pd\b|cc by(-nc)?(-sa)? \d)/.test(l)
  );
}

/** iNaturalist originals are huge; the "medium" rendition is ~500px. Other links are kept as they are. */
export function mediumPhotoUrl(url: string) {
  return url.replace(
    /^(https?:\/\/(?:inaturalist-open-data\.s3\.amazonaws\.com|static\.inaturalist\.org)\/photos\/\d+)\/original\.(jpe?g|png)/i,
    "$1/medium.$2",
  );
}
