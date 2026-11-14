-- Reverse geocoding against the PSGC boundary polygons.
-- Points just offshore (coastal and marine records) fall back to the nearest
-- city or municipality within 3 km, then the nearest province within 25 km.
CREATE OR REPLACE FUNCTION locate_admin_area(lng double precision, lat double precision)
RETURNS TABLE (region_code text, province_code text, city_code text, barangay_code text)
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  WITH pt AS (SELECT ST_SetSRID(ST_MakePoint(lng, lat), 4326) AS g),
  city AS (
    SELECT c.code, c.province_code, c.region_code
    FROM cities c, pt
    WHERE ST_Intersects(c.geom, pt.g)
    LIMIT 1
  ),
  near_city AS (
    SELECT c.code, c.province_code, c.region_code
    FROM cities c, pt
    WHERE NOT EXISTS (SELECT 1 FROM city)
      AND ST_DWithin(c.geom::geography, pt.g::geography, 3000)
    ORDER BY c.geom <-> pt.g
    LIMIT 1
  ),
  chosen AS (SELECT * FROM city UNION ALL SELECT * FROM near_city LIMIT 1),
  near_province AS (
    SELECT p.code, p.region_code
    FROM provinces p, pt
    WHERE NOT EXISTS (SELECT 1 FROM chosen)
      AND ST_DWithin(p.geom::geography, pt.g::geography, 25000)
    ORDER BY p.geom <-> pt.g
    LIMIT 1
  )
  SELECT
    coalesce((SELECT region_code FROM chosen), (SELECT region_code FROM near_province)),
    coalesce((SELECT province_code FROM chosen), (SELECT code FROM near_province)),
    (SELECT code FROM chosen),
    (SELECT b.code FROM barangays b, pt
      WHERE b.city_code = (SELECT code FROM chosen) AND ST_Intersects(b.geom, pt.g)
      LIMIT 1)
$$;

-- Bulk assignment for imported rows, set-based so 100k points finish in seconds.
CREATE OR REPLACE FUNCTION assign_observation_areas(job integer)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  updated integer;
BEGIN
  UPDATE observations o
     SET city_code = c.code, province_code = c.province_code, region_code = c.region_code
    FROM cities c
   WHERE (job IS NULL OR o.import_job_id = job)
     AND o.city_code IS NULL
     AND ST_Intersects(c.geom, o.geom);

  UPDATE observations o
     SET barangay_code = b.code
    FROM barangays b
   WHERE (job IS NULL OR o.import_job_id = job)
     AND o.barangay_code IS NULL
     AND o.city_code = b.city_code
     AND ST_Intersects(b.geom, o.geom);

  -- Coastal and offshore points: nearest area within range.
  UPDATE observations o
     SET city_code = n.code, province_code = n.province_code, region_code = n.region_code
    FROM (
      SELECT o2.id, c.code, c.province_code, c.region_code
        FROM observations o2
        CROSS JOIN LATERAL (
          SELECT c.code, c.province_code, c.region_code, c.geom
            FROM cities c
           ORDER BY c.geom <-> o2.geom
           LIMIT 1
        ) c
       WHERE (job IS NULL OR o2.import_job_id = job)
         AND o2.city_code IS NULL
         AND ST_DWithin(c.geom::geography, o2.geom::geography, 3000)
    ) n
   WHERE o.id = n.id;

  UPDATE observations o
     SET province_code = n.code, region_code = n.region_code
    FROM (
      SELECT o2.id, p.code, p.region_code
        FROM observations o2
        CROSS JOIN LATERAL (
          SELECT p.code, p.region_code, p.geom FROM provinces p ORDER BY p.geom <-> o2.geom LIMIT 1
        ) p
       WHERE (job IS NULL OR o2.import_job_id = job)
         AND o2.province_code IS NULL
         AND ST_DWithin(p.geom::geography, o2.geom::geography, 25000)
    ) n
   WHERE o.id = n.id;

  SELECT count(*) INTO updated FROM observations
   WHERE (job IS NULL OR import_job_id = job) AND province_code IS NOT NULL;
  RETURN updated;
END $$;

-- Refreshes denormalised per-species counters after imports and edits.
CREATE OR REPLACE FUNCTION refresh_species_stats()
RETURNS void LANGUAGE sql AS $$
  UPDATE species s
     SET observation_count = coalesce(c.n, 0),
         first_observed = c.first_obs,
         last_observed = c.last_obs
    FROM species s2
    LEFT JOIN (
      SELECT species_id, count(*)::int AS n, min(observed_on) AS first_obs, max(observed_on) AS last_obs
        FROM observations
       WHERE status = 'active'
       GROUP BY species_id
    ) c ON c.species_id = s2.id
   WHERE s.id = s2.id
     AND (s.observation_count IS DISTINCT FROM coalesce(c.n, 0)
          OR s.first_observed IS DISTINCT FROM c.first_obs
          OR s.last_observed IS DISTINCT FROM c.last_obs);
$$;
