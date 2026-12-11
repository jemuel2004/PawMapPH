/**
 * Free OpenStreetMap-based services behind the map: Photon (address and place
 * search), Nominatim (street address for a point) and OSRM (routes by car, bike
 * or on foot). Every call is cached, paced to the provider's fair-use policy,
 * times out quickly and reports failure, so callers fall back to PawMap's own
 * data instead of failing. For heavy production use, point these at
 * self-hosted instances (see docs/DEPLOYMENT_GUIDE.md).
 */
import { env } from "@/config/environment";
import { HttpError } from "@/utils/http-error";

// `||`, not `??`: Docker Compose passes unset variables through as empty strings.
const PHOTON_URL = process.env.PHOTON_URL || "https://photon.komoot.io";
const NOMINATIM_URL = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org";
const OSRM_URL = process.env.OSRM_URL || "https://routing.openstreetmap.de";

/** Small least-recently-used cache with expiry. */
class TtlCache<T> {
  private map = new Map<string, { at: number; value: T }>();
  constructor(private max: number, private ttlMs: number) {}
  get(key: string): T | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (Date.now() - hit.at > this.ttlMs) {
      this.map.delete(key);
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.value;
  }
  set(key: string, value: T) {
    this.map.set(key, { at: Date.now(), value });
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value!);
  }
}

/** Spaces calls to one provider at least `gapMs` apart; declines when the queue is too long. */
function pacer(gapMs: number, maxWaitMs: number) {
  let next = 0;
  return async () => {
    const now = Date.now();
    const at = Math.max(now, next);
    if (at - now > maxWaitMs) return false;
    next = at + gapMs;
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
    return true;
  };
}

/**
 * The providers ask which application is calling. The public site address answers
 * that; an email goes out only when MAP_CONTACT is set on purpose, never the
 * contact address from Settings, which may be someone's own.
 */
const IDENTITY = [env.APP_URL.startsWith("https://") && env.APP_URL, process.env.MAP_CONTACT].filter(Boolean).join("; ");
const HEADERS = { "User-Agent": `PawMapPH/0.2${IDENTITY && ` (${IDENTITY})`}`, Accept: "application/json", "Accept-Language": "en" };

async function getJson<T>(url: string, timeoutMs: number): Promise<T> {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return (await res.json()) as T;
}

// --- Place search (Photon) -------------------------------------------------------

export type PlaceHit = { kind: "place"; code: string; name: string; parent: string; lng: number; lat: number; type: string };

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | number | undefined>;
};

const PH_BBOX = "116.9,4.4,126.8,21.3";
const placeCache = new TtlCache<PlaceHit[]>(500, 60 * 60_000);
const photonPace = pacer(250, 1500);

/** Streets, landmarks and establishments in the Philippines matching `q`. Empty on failure. */
export async function searchPlaces(q: string): Promise<PlaceHit[]> {
  const key = q.toLowerCase();
  const cached = placeCache.get(key);
  if (cached) return cached;
  if (!(await photonPace())) return [];
  try {
    const data = await getJson<{ features?: PhotonFeature[] }>(
      `${PHOTON_URL}/api/?q=${encodeURIComponent(q)}&limit=8&lang=en&bbox=${PH_BBOX}`,
      4000,
    );
    const seen = new Set<string>();
    const hits: PlaceHit[] = [];
    for (const f of data.features ?? []) {
      const p = f.properties;
      if (p.countrycode !== "PH") continue;
      const street = [p.housenumber, p.street].filter(Boolean).join(" ");
      const name = String(p.name ?? street ?? "");
      if (!name) continue;
      const parent = [...new Set([p.name ? street : "", p.district ?? p.locality, p.city ?? p.county, p.state].filter(Boolean).map(String))]
        .filter((part) => part !== name)
        .join(", ");
      const id = `${p.osm_type}${p.osm_id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      // One place is often mapped twice (an outline and a point): keep the first.
      const [lng, lat] = f.geometry.coordinates;
      if (hits.some((h) => h.name === name && Math.abs(h.lng - lng) < 0.002 && Math.abs(h.lat - lat) < 0.002)) continue;
      hits.push({
        kind: "place",
        code: id,
        name,
        parent,
        lng: f.geometry.coordinates[0],
        lat: f.geometry.coordinates[1],
        type: String(p.osm_value ?? p.type ?? "place").replace(/_/g, " "),
      });
    }
    placeCache.set(key, hits);
    return hits;
  } catch {
    return [];
  }
}

// --- Street address for a point (Nominatim) ---------------------------------------

export type StreetAddress = { street: string | null; landmark: string | null; display: string | null };

const addressCache = new TtlCache<StreetAddress>(2000, 24 * 60 * 60_000);
const nominatimPace = pacer(1100, 2500); // their policy: at most one request per second

/** House number, street and nearby landmark for a point, or null when unavailable. */
export async function streetAddress(lat: number, lng: number): Promise<StreetAddress | null> {
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = addressCache.get(key);
  if (cached) return cached;
  if (!(await nominatimPace())) return null;
  try {
    const d = await getJson<{ name?: string; display_name?: string; address?: Record<string, string> }>(
      `${NOMINATIM_URL}/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=en`,
      5000,
    );
    const a = d.address ?? {};
    const street = [a.house_number, a.road ?? a.pedestrian ?? a.footway].filter(Boolean).join(" ") || null;
    const landmark = d.name && d.name !== a.road ? d.name : null;
    const result = { street, landmark, display: d.display_name ?? null };
    addressCache.set(key, result);
    return result;
  } catch {
    return null;
  }
}

// --- Routes (OSRM) -------------------------------------------------------------------

export const TRAVEL_MODES = ["driving", "walking", "cycling"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

// FOSSGIS runs one OSRM server per profile (the profile segment in the URL is ignored).
const OSRM_PROFILE: Record<TravelMode, string> = { driving: "routed-car", walking: "routed-foot", cycling: "routed-bike" };

export type Route = { distance: number; duration: number; summary: string; geometry: { type: "LineString"; coordinates: [number, number][] } };

const routeCache = new TtlCache<Route[]>(300, 10 * 60_000);
const osrmPace = pacer(1100, 3000); // FOSSGIS policy: at most one request per second

/** Up to three alternative routes, fastest first. Distances in metres, durations in seconds (no traffic). */
export async function findRoutes(from: [number, number], to: [number, number], mode: TravelMode): Promise<Route[]> {
  const coords = `${from[0].toFixed(6)},${from[1].toFixed(6)};${to[0].toFixed(6)},${to[1].toFixed(6)}`;
  const key = `${mode}|${coords}`;
  const cached = routeCache.get(key);
  if (cached) return cached;
  if (!(await osrmPace())) throw new HttpError(503, "The routing service is busy. Try again in a moment.", "routing_busy");
  let data: { code: string; routes?: { distance: number; duration: number; geometry: Route["geometry"]; legs?: { summary?: string }[] }[] };
  try {
    data = await getJson(`${OSRM_URL}/${OSRM_PROFILE[mode]}/route/v1/driving/${coords}?overview=full&geometries=geojson&alternatives=3&steps=true`, 10_000);
  } catch {
    throw new HttpError(503, "The routing service can't be reached right now.", "routing_unavailable");
  }
  if (data.code === "NoRoute" || !data.routes?.length) throw new HttpError(404, "No route was found between these places.", "no_route");
  if (data.code !== "Ok") throw new HttpError(502, "The routing service couldn't plan this route.", "routing_failed");
  const routes = data.routes.map((r) => ({
    distance: Math.round(r.distance),
    duration: Math.round(r.duration),
    summary: r.legs?.[0]?.summary ?? "",
    geometry: r.geometry,
  }));
  routeCache.set(key, routes);
  return routes;
}
