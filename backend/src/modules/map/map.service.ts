import { can } from "@pawmap/shared/permissions";
import { sql } from "@/config/database";
import type { SessionUser } from "@/lib/auth";
import { cellSize, getCachedTile, renderObservationTile, setCachedTile } from "@/lib/map-tiles";
import { observationWhere, readObservationFilters } from "@/lib/record-filters";
import { getSettings, sensitiveGridDeg } from "@/lib/settings";

/**
 * One vector tile of wildlife records, clustered by zoom. Sensitive species are
 * snapped to the privacy grid unless the viewer may see exact coordinates.
 */
export async function observationTile(z: number, x: number, y: number, params: URLSearchParams, user: SessionUser | null) {
  const filters = readObservationFilters(params);
  const precise = params.get("precise") === "1" && Boolean(user?.canViewSensitive);
  const gridDeg = sensitiveGridDeg(await getSettings());

  const key = `${z}/${x}/${y}|${JSON.stringify(filters)}|${precise ? 1 : 0}|${gridDeg}|${cellSize(z)}`;
  let tile = params.has("fresh") ? null : getCachedTile(key);
  if (!tile) {
    tile = await renderObservationTile(z, x, y, filters, { precise, sensitiveGridDeg: gridDeg });
    setCachedTile(key, tile);
  }
  return { tile, precise };
}

/** How many records match the current map filters. */
export async function observationCount(params: URLSearchParams) {
  const filters = readObservationFilters(params);
  const [row] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM observations o WHERE o.status = 'active' ${observationWhere(filters, false)}`;
  return row.n;
}

type Row = { lng: number; lat: number; props: Record<string, unknown> };
export const LAYERS = ["rescues", "lostfound", "shelters", "services"] as const;
export type Layer = (typeof LAYERS)[number];

const toFeatureCollection = (rows: Row[]) => ({
  type: "FeatureCollection" as const,
  features: rows.map((r) => ({ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [r.lng, r.lat] }, properties: r.props })),
});

// What the map shows for each kind of place (shared by the layers and "nearest").
const rescueProps = (precise: boolean) => sql`
  jsonb_build_object(
    'id', CASE WHEN ${precise} THEN r.id END,
    'ref', r.reference_code, 'animal', r.animal_type, 'situation', r.situation,
    'urgency', r.urgency, 'status', r.status, 'created', r.created_at,
    'place', concat_ws(', ', c.name, p.name), 'outcome', r.outcome
  )`;
const shelterProps = () => sql`
  jsonb_build_object(
    'slug', s.slug, 'name', s.name, 'type', s.org_type, 'verified', s.verification_status = 'verified',
    'available', s.capacity_available, 'intake', s.accepts_intake, 'place', concat_ws(', ', c.name, p.name),
    'address', s.address
  )`;
const serviceProps = () => sql`
  jsonb_build_object(
    'slug', v.slug, 'name', v.name, 'type', v.service_type, 'verified', v.verification_status = 'verified',
    'open24', v.is_24_hours, 'phone', v.phone, 'place', concat_ws(', ', c.name, p.name), 'address', v.address
  )`;

/** Rescue statuses shown on the public map; people who handle rescues also see reports awaiting review. */
const PUBLIC_OPEN = ["approved", "assigned", "accepted", "in_progress"];

async function precision(user: SessionUser | null) {
  const precise = can(user, "rescues.view", "rescue_locations.view");
  const settings = await getSettings();
  // Rounding step in degrees (~111 km per degree).
  const step = Math.max(0.0005, settings["privacy.public_location_precision_m"] / 111_000);
  return { precise, step };
}

/**
 * GeoJSON for the smaller map layers. Public viewers get rescue and lost-pet
 * locations rounded to a coarse grid; people who handle rescues get exact points.
 */
export async function layer(name: Layer, params: URLSearchParams, user: SessionUser | null) {
  const { precise, step } = await precision(user);
  const province = params.get("province");
  let rows: Row[];

  if (name === "rescues") {
    const scope = params.get("scope");
    rows = await sql<Row[]>`
      SELECT
        CASE WHEN ${precise} THEN r.longitude ELSE round(r.longitude / ${step}) * ${step} END AS lng,
        CASE WHEN ${precise} THEN r.latitude ELSE round(r.latitude / ${step}) * ${step} END AS lat,
        ${rescueProps(precise)} AS props
      FROM rescue_reports r
      LEFT JOIN cities c ON c.code = r.city_code
      LEFT JOIN provinces p ON p.code = r.province_code
      WHERE r.show_on_map
        AND r.duplicate_of IS NULL
        AND (
          (${precise} AND ${scope === "open"} AND r.status IN ('pending', 'approved', 'assigned', 'accepted', 'in_progress'))
          OR (${precise} AND ${scope !== "open"} AND r.status NOT IN ('rejected', 'cancelled'))
          OR (NOT ${precise} AND (r.status IN ${sql(PUBLIC_OPEN)}
                OR (r.status = 'resolved' AND r.resolved_at > now() - interval '60 days')))
        )
        AND (${province}::text IS NULL OR r.province_code = ${province})
      ORDER BY r.created_at DESC
      LIMIT 5000`;
  } else if (name === "lostfound") {
    rows = await sql<Row[]>`
      SELECT round(l.longitude / ${step}) * ${step} AS lng, round(l.latitude / ${step}) * ${step} AS lat,
        jsonb_build_object(
          'id', l.id, 'ref', l.reference_code, 'kind', l.kind, 'animal', l.animal_type, 'name', l.pet_name,
          'breed', l.breed, 'color', l.color, 'date', l.event_date, 'place', concat_ws(', ', c.name, p.name),
          'photo', (SELECT a.id FROM attachments a WHERE a.entity_type = 'lost_found' AND a.entity_id = l.id::text
                    ORDER BY a.sort_order LIMIT 1)
        ) AS props
      FROM lost_found_reports l
      LEFT JOIN cities c ON c.code = l.city_code
      LEFT JOIN provinces p ON p.code = l.province_code
      WHERE l.status = 'active' AND (${province}::text IS NULL OR l.province_code = ${province})
      ORDER BY l.event_date DESC
      LIMIT 5000`;
  } else if (name === "shelters") {
    rows = await sql<Row[]>`
      SELECT s.longitude AS lng, s.latitude AS lat, ${shelterProps()} AS props
      FROM shelters s
      LEFT JOIN cities c ON c.code = s.city_code
      LEFT JOIN provinces p ON p.code = s.province_code
      WHERE s.geom IS NOT NULL AND s.verification_status IN ('verified', 'pending')
        AND (${province}::text IS NULL OR s.province_code = ${province})`;
  } else {
    rows = await sql<Row[]>`
      SELECT v.longitude AS lng, v.latitude AS lat, ${serviceProps()} AS props
      FROM vet_services v
      LEFT JOIN cities c ON c.code = v.city_code
      LEFT JOIN provinces p ON p.code = v.province_code
      WHERE v.is_active AND v.verification_status IN ('verified', 'pending')
        AND (${province}::text IS NULL OR v.province_code = ${province})`;
  }
  return { geojson: toFeatureCollection(rows), precise };
}

type Near = Row & { distance: number };

/**
 * The places closest to a point, nearest first, with straight-line distances
 * in metres: shelters, veterinary services and open rescue cases (rounded to
 * the public precision unless the viewer may see exact locations).
 */
export async function nearest(lat: number, lng: number, user: SessionUser | null, limit = 5) {
  const { precise, step } = await precision(user);
  const here = sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`;
  const statuses = precise ? ["pending", ...PUBLIC_OPEN] : PUBLIC_OPEN;
  const [shelters, services, rescues] = await Promise.all([
    sql<Near[]>`
      SELECT s.longitude AS lng, s.latitude AS lat, round(ST_Distance(s.geom::geography, ${here}::geography))::int AS distance,
             ${shelterProps()} AS props
        FROM shelters s
        LEFT JOIN cities c ON c.code = s.city_code
        LEFT JOIN provinces p ON p.code = s.province_code
       WHERE s.geom IS NOT NULL AND s.verification_status IN ('verified', 'pending')
       ORDER BY s.geom <-> ${here} LIMIT ${limit}`,
    sql<Near[]>`
      SELECT v.longitude AS lng, v.latitude AS lat, round(ST_Distance(v.geom::geography, ${here}::geography))::int AS distance,
             ${serviceProps()} AS props
        FROM vet_services v
        LEFT JOIN cities c ON c.code = v.city_code
        LEFT JOIN provinces p ON p.code = v.province_code
       WHERE v.is_active AND v.verification_status IN ('verified', 'pending')
       ORDER BY v.geom <-> ${here} LIMIT ${limit}`,
    // Distances are measured from the point the viewer is shown (rounded for the
    // public), so repeated queries can't triangulate a reporter's exact location.
    sql<Near[]>`
      SELECT x.lng, x.lat, x.props,
             round(ST_Distance(ST_SetSRID(ST_MakePoint(x.lng, x.lat), 4326)::geography, ${here}::geography))::int AS distance
        FROM (
          SELECT CASE WHEN ${precise} THEN r.longitude ELSE round(r.longitude / ${step}) * ${step} END AS lng,
                 CASE WHEN ${precise} THEN r.latitude ELSE round(r.latitude / ${step}) * ${step} END AS lat,
                 ${rescueProps(precise)} AS props
            FROM rescue_reports r
            LEFT JOIN cities c ON c.code = r.city_code
            LEFT JOIN provinces p ON p.code = r.province_code
           WHERE r.show_on_map AND r.duplicate_of IS NULL AND r.status IN ${sql(statuses)}
        ) x
       ORDER BY distance LIMIT ${limit}`,
  ]);
  return { shelters, services, rescues };
}
