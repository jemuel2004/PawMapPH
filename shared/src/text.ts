/** Small text, URL and label helpers used by both the frontend and the backend. */
export function slugify(input: string) {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function pluralize(count: number, singular: string, plural = `${singular}s`) {
  return `${count.toLocaleString("en-PH")} ${count === 1 ? singular : plural}`;
}

/** Reads a label from a constants map without widening the key type at call sites. */
export function labelOf<T extends Record<string, string>>(map: T, key: string | null | undefined) {
  if (!key) return "";
  return (map as Record<string, string>)[key] ?? key.replace(/_/g, " ");
}

export function truncate(text: string | null | undefined, max: number) {
  if (!text) return "";
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Builds a URL search string, dropping empty values. */
export function buildQuery(params: Record<string, string | number | boolean | null | undefined>) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "" || v === false) continue;
    qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}

/** Google Maps directions to a point (opens the app on phones). */
export function directionsUrl(lat: number, lng: number, mode?: "driving" | "walking" | "cycling") {
  const travel = mode ? `&travelmode=${mode === "cycling" ? "bicycling" : mode}` : "";
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}${travel}`;
}

/** Google Street View at the nearest available panorama to a point. */
export function streetViewUrl(lat: number, lng: number) {
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;
}

export function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}
