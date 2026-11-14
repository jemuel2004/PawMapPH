-- PawMap PH core schema
-- PostGIS is installed by a superuser beforehand (see backend/src/database/local-db.mjs);
-- IF NOT EXISTS keeps this migration runnable by the database owner.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------------
-- Geographic references (PSGC hierarchy with boundary polygons)
-- ---------------------------------------------------------------------------
CREATE TABLE regions (
  code         text PRIMARY KEY,               -- 10-digit PSGC code
  name         text NOT NULL,
  short_name   text,
  island_group text,
  geom         geometry(MultiPolygon, 4326),
  centroid     geometry(Point, 4326),
  area_km2     numeric(12, 2)
);
CREATE INDEX regions_geom_gix ON regions USING gist (geom);

CREATE TABLE provinces (
  code        text PRIMARY KEY,
  region_code text NOT NULL REFERENCES regions (code),
  name        text NOT NULL,
  kind        text NOT NULL DEFAULT 'province' CHECK (kind IN ('province', 'district')),
  geom        geometry(MultiPolygon, 4326),
  centroid    geometry(Point, 4326),
  area_km2    numeric(12, 2)
);
CREATE INDEX provinces_region_idx ON provinces (region_code);
CREATE INDEX provinces_geom_gix ON provinces USING gist (geom);

CREATE TABLE cities (
  code          text PRIMARY KEY,
  province_code text NOT NULL REFERENCES provinces (code),
  region_code   text NOT NULL REFERENCES regions (code),
  name          text NOT NULL,
  kind          text NOT NULL DEFAULT 'municipality'
                CHECK (kind IN ('city', 'municipality', 'submunicipality')),
  geom          geometry(MultiPolygon, 4326),
  centroid      geometry(Point, 4326),
  area_km2      numeric(12, 2)
);
CREATE INDEX cities_province_idx ON cities (province_code);
CREATE INDEX cities_geom_gix ON cities USING gist (geom);
CREATE INDEX cities_name_trgm ON cities USING gin (name gin_trgm_ops);

CREATE TABLE barangays (
  code      text PRIMARY KEY,
  city_code text NOT NULL REFERENCES cities (code),
  name      text NOT NULL,
  geom      geometry(MultiPolygon, 4326),
  centroid  geometry(Point, 4326)
);
CREATE INDEX barangays_city_idx ON barangays (city_code);
CREATE INDEX barangays_geom_gix ON barangays USING gist (geom);

-- ---------------------------------------------------------------------------
-- Users, sessions, access
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                citext NOT NULL UNIQUE,
  password_hash        text NOT NULL,
  full_name            text NOT NULL,
  phone                text,
  role                 text NOT NULL DEFAULT 'client'
                       CHECK (role IN ('admin', 'client', 'rescuer', 'shelter_manager')),
  status               text NOT NULL DEFAULT 'active'
                       CHECK (status IN ('active', 'suspended', 'deactivated')),
  shelter_id           uuid,
  city_code            text REFERENCES cities (code),
  can_view_sensitive   boolean NOT NULL DEFAULT false,
  must_change_password boolean NOT NULL DEFAULT false,
  notify_email         boolean NOT NULL DEFAULT false,
  last_login_at        timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX users_role_idx ON users (role);
CREATE INDEX users_name_trgm ON users USING gin ((full_name || ' ' || email::text) gin_trgm_ops);
CREATE TRIGGER users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE sessions (
  id           text PRIMARY KEY,           -- SHA-256 of the cookie token
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at   timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  ip           inet,
  user_agent   text
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE login_attempts (
  id         bigserial PRIMARY KEY,
  email      citext,
  ip         inet,
  success    boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_lookup_idx ON login_attempts (email, created_at DESC);
CREATE INDEX login_attempts_ip_idx ON login_attempts (ip, created_at DESC);

CREATE TABLE rescuer_profiles (
  user_id            uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  organization       text,
  base_address       text,
  base_latitude      double precision,
  base_longitude     double precision,
  base_geom          geometry(Point, 4326) GENERATED ALWAYS AS (
                       CASE WHEN base_latitude IS NULL OR base_longitude IS NULL THEN NULL
                       ELSE ST_SetSRID(ST_MakePoint(base_longitude, base_latitude), 4326) END
                     ) STORED,
  coverage_radius_km integer NOT NULL DEFAULT 15 CHECK (coverage_radius_km BETWEEN 1 AND 200),
  availability       text NOT NULL DEFAULT 'available'
                     CHECK (availability IN ('available', 'busy', 'off_duty')),
  skills             text[] NOT NULL DEFAULT '{}',
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rescuer_profiles_geom_gix ON rescuer_profiles USING gist (base_geom);
CREATE TRIGGER rescuer_profiles_updated BEFORE UPDATE ON rescuer_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- Taxonomy and categories
-- ---------------------------------------------------------------------------
CREATE TABLE animal_categories (
  id           smallserial PRIMARY KEY,
  slug         text NOT NULL UNIQUE,
  name         text NOT NULL,
  description  text,
  kind         text NOT NULL DEFAULT 'wildlife' CHECK (kind IN ('wildlife', 'domestic')),
  taxon_groups text[] NOT NULL DEFAULT '{}',   -- taxonomic classes mapped to this category
  sort_order   integer NOT NULL DEFAULT 0,
  is_active    boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER animal_categories_updated BEFORE UPDATE ON animal_categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE species (
  id                  serial PRIMARY KEY,
  gbif_key            bigint UNIQUE,
  scientific_name     text NOT NULL,
  slug                text NOT NULL UNIQUE,
  common_name         text,
  local_names         text,
  category_id         smallint REFERENCES animal_categories (id) ON DELETE SET NULL,
  kingdom             text,
  phylum              text,
  class_name          text,
  order_name          text,
  family              text,
  genus               text,
  iucn_status         text CHECK (iucn_status IN ('NE', 'DD', 'LC', 'NT', 'VU', 'EN', 'CR', 'EW', 'EX')),
  is_endemic          boolean,
  is_sensitive        boolean NOT NULL DEFAULT false,
  description         text,
  habitat             text,
  description_source  text,
  description_license text,
  image_url           text,
  image_credit        text,
  image_license       text,
  image_source        text,
  observation_count   integer NOT NULL DEFAULT 0,
  first_observed      date,
  last_observed       date,
  enriched_at         timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX species_category_idx ON species (category_id);
CREATE INDEX species_iucn_idx ON species (iucn_status);
CREATE INDEX species_count_idx ON species (observation_count DESC);
CREATE INDEX species_lower_name_idx ON species (lower(scientific_name));
CREATE INDEX species_search_trgm ON species USING gin (
  (coalesce(common_name, '') || ' ' || scientific_name || ' ' || coalesce(local_names, '')) gin_trgm_ops
);
CREATE TRIGGER species_updated BEFORE UPDATE ON species FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- Data sources, background jobs, imports
-- ---------------------------------------------------------------------------
CREATE TABLE data_sources (
  id                  serial PRIMARY KEY,
  name                text NOT NULL,
  slug                text NOT NULL UNIQUE,
  source_type         text NOT NULL
                      CHECK (source_type IN ('gbif', 'inaturalist', 'openstreetmap', 'government',
                                             'partner', 'internal', 'other')),
  publisher           text,
  description         text,
  url                 text,
  license             text,
  license_url         text,
  citation            text,
  record_url_template text,
  retrieved_at        timestamptz,
  is_active           boolean NOT NULL DEFAULT true,
  created_by          uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER data_sources_updated BEFORE UPDATE ON data_sources
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE jobs (
  id          serial PRIMARY KEY,
  type        text NOT NULL,
  payload     jsonb NOT NULL DEFAULT '{}',
  status      text NOT NULL DEFAULT 'queued'
              CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  progress    real,
  message     text,
  result      jsonb,
  attempts    integer NOT NULL DEFAULT 0,
  run_after   timestamptz NOT NULL DEFAULT now(),
  locked_by   text,
  created_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  started_at  timestamptz,
  finished_at timestamptz
);
CREATE INDEX jobs_pick_idx ON jobs (run_after) WHERE status = 'queued';
CREATE INDEX jobs_type_idx ON jobs (type, created_at DESC);

CREATE TABLE import_jobs (
  id               serial PRIMARY KEY,
  job_id           integer REFERENCES jobs (id) ON DELETE SET NULL,
  source_id        integer NOT NULL REFERENCES data_sources (id),
  target           text NOT NULL DEFAULT 'observations' CHECK (target IN ('observations')),
  file_name        text NOT NULL,
  file_key         text NOT NULL,
  file_size        bigint,
  file_format      text NOT NULL CHECK (file_format IN ('csv', 'geojson')),
  mode             text NOT NULL DEFAULT 'upsert' CHECK (mode IN ('insert', 'upsert')),
  dry_run          boolean NOT NULL DEFAULT false,
  status           text NOT NULL DEFAULT 'queued'
                   CHECK (status IN ('queued', 'running', 'completed', 'completed_with_errors',
                                     'failed', 'cancelled')),
  total_rows       integer,
  processed_rows   integer NOT NULL DEFAULT 0,
  inserted_rows    integer NOT NULL DEFAULT 0,
  updated_rows     integer NOT NULL DEFAULT 0,
  skipped_rows     integer NOT NULL DEFAULT 0,
  error_rows       integer NOT NULL DEFAULT 0,
  duplicate_rows   integer NOT NULL DEFAULT 0,
  column_mapping   jsonb,
  notes            text,
  error_message    text,
  cancel_requested boolean NOT NULL DEFAULT false,
  created_by       uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  started_at       timestamptz,
  finished_at      timestamptz
);
CREATE INDEX import_jobs_source_idx ON import_jobs (source_id, created_at DESC);

CREATE TABLE import_errors (
  id            bigserial PRIMARY KEY,
  import_job_id integer NOT NULL REFERENCES import_jobs (id) ON DELETE CASCADE,
  row_number    integer NOT NULL,
  field         text,
  code          text NOT NULL,
  message       text NOT NULL,
  raw           jsonb
);
CREATE INDEX import_errors_job_idx ON import_errors (import_job_id, row_number);

-- ---------------------------------------------------------------------------
-- Animal geographic records (observations)
-- ---------------------------------------------------------------------------
CREATE TABLE observations (
  id                       bigserial PRIMARY KEY,
  species_id               integer REFERENCES species (id) ON DELETE SET NULL,
  scientific_name          text NOT NULL,
  common_name              text,
  category_id              smallint REFERENCES animal_categories (id) ON DELETE SET NULL,
  observed_on              date,
  latitude                 double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude                double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  geom                     geometry(Point, 4326) GENERATED ALWAYS AS (
                             ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)) STORED,
  geom_3857                geometry(Point, 3857) GENERATED ALWAYS AS (
                             ST_Transform(ST_SetSRID(ST_MakePoint(longitude, latitude), 4326), 3857)) STORED,
  coordinate_uncertainty_m real,
  individual_count         integer,
  basis_of_record          text,
  locality                 text,
  region_code              text REFERENCES regions (code),
  province_code            text REFERENCES provinces (code),
  city_code                text REFERENCES cities (code),
  barangay_code            text REFERENCES barangays (code),
  recorded_by              text,
  source_id                integer NOT NULL REFERENCES data_sources (id),
  source_record_id         text,
  source_url               text,
  original_url             text,
  license                  text,
  dataset_name             text,
  import_job_id            integer REFERENCES import_jobs (id) ON DELETE SET NULL,
  verification_status      text NOT NULL DEFAULT 'unverified'
                           CHECK (verification_status IN ('unverified', 'verified', 'flagged', 'rejected')),
  verification_note        text,
  verified_by              uuid REFERENCES users (id) ON DELETE SET NULL,
  verified_at              timestamptz,
  is_sensitive             boolean NOT NULL DEFAULT false,
  status                   text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  duplicate_of             bigint REFERENCES observations (id) ON DELETE SET NULL,
  notes                    text,
  created_by               uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_id, source_record_id)
);
CREATE INDEX observations_geom_gix ON observations USING gist (geom);
CREATE INDEX observations_geom3857_gix ON observations USING gist (geom_3857);
CREATE INDEX observations_geog_gix ON observations USING gist ((geom::geography));
CREATE INDEX observations_species_idx ON observations (species_id);
CREATE INDEX observations_category_idx ON observations (category_id);
CREATE INDEX observations_observed_idx ON observations (observed_on);
CREATE INDEX observations_region_idx ON observations (region_code);
CREATE INDEX observations_province_idx ON observations (province_code);
CREATE INDEX observations_city_idx ON observations (city_code);
CREATE INDEX observations_barangay_idx ON observations (barangay_code);
CREATE INDEX observations_verification_idx ON observations (verification_status);
CREATE INDEX observations_import_idx ON observations (import_job_id);
CREATE INDEX observations_created_idx ON observations (created_at DESC);
CREATE INDEX observations_name_trgm ON observations USING gin (scientific_name gin_trgm_ops);
CREATE INDEX observations_locality_trgm ON observations USING gin (locality gin_trgm_ops);
CREATE TRIGGER observations_updated BEFORE UPDATE ON observations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- Shelters and veterinary / welfare services
-- ---------------------------------------------------------------------------
CREATE TABLE shelters (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                text NOT NULL UNIQUE,
  name                text NOT NULL,
  org_type            text NOT NULL DEFAULT 'shelter'
                      CHECK (org_type IN ('shelter', 'rescue_group', 'sanctuary', 'pound', 'wildlife_center')),
  description         text,
  address             text,
  latitude            double precision,
  longitude           double precision,
  geom                geometry(Point, 4326) GENERATED ALWAYS AS (
                        CASE WHEN latitude IS NULL OR longitude IS NULL THEN NULL
                        ELSE ST_SetSRID(ST_MakePoint(longitude, latitude), 4326) END) STORED,
  region_code         text REFERENCES regions (code),
  province_code       text REFERENCES provinces (code),
  city_code           text REFERENCES cities (code),
  barangay_code       text REFERENCES barangays (code),
  phone               text,
  email               text,
  website             text,
  facebook_url        text,
  operating_hours     text,
  services            text[] NOT NULL DEFAULT '{}',
  animals_accepted    text[] NOT NULL DEFAULT '{}',
  capacity_total      integer CHECK (capacity_total IS NULL OR capacity_total >= 0),
  capacity_available  integer CHECK (capacity_available IS NULL OR capacity_available >= 0),
  capacity_updated_at timestamptz,
  accepts_intake      boolean NOT NULL DEFAULT true,
  verification_status text NOT NULL DEFAULT 'pending'
                      CHECK (verification_status IN ('pending', 'verified', 'rejected', 'suspended')),
  verification_note   text,
  verified_by         uuid REFERENCES users (id) ON DELETE SET NULL,
  verified_at         timestamptz,
  source_id           integer REFERENCES data_sources (id),
  source_record_id    text,
  source_url          text,
  last_confirmed_at   timestamptz,
  created_by          uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_id, source_record_id)
);
CREATE INDEX shelters_geom_gix ON shelters USING gist (geom);
CREATE INDEX shelters_geog_gix ON shelters USING gist ((geom::geography));
CREATE INDEX shelters_province_idx ON shelters (province_code);
CREATE INDEX shelters_status_idx ON shelters (verification_status);
CREATE INDEX shelters_name_trgm ON shelters USING gin (name gin_trgm_ops);
CREATE TRIGGER shelters_updated BEFORE UPDATE ON shelters FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE users ADD CONSTRAINT users_shelter_fk
  FOREIGN KEY (shelter_id) REFERENCES shelters (id) ON DELETE SET NULL;

CREATE TABLE vet_services (
  id                  serial PRIMARY KEY,
  slug                text NOT NULL UNIQUE,
  name                text NOT NULL,
  service_type        text NOT NULL DEFAULT 'vet_clinic'
                      CHECK (service_type IN ('vet_clinic', 'animal_hospital', 'government_vet',
                                              'spay_neuter', 'animal_welfare', 'wildlife_rescue')),
  description         text,
  address             text,
  latitude            double precision NOT NULL,
  longitude           double precision NOT NULL,
  geom                geometry(Point, 4326) GENERATED ALWAYS AS (
                        ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)) STORED,
  region_code         text REFERENCES regions (code),
  province_code       text REFERENCES provinces (code),
  city_code           text REFERENCES cities (code),
  barangay_code       text REFERENCES barangays (code),
  phone               text,
  email               text,
  website             text,
  facebook_url        text,
  operating_hours     text,
  is_24_hours         boolean NOT NULL DEFAULT false,
  emergency_services  boolean NOT NULL DEFAULT false,
  services_offered    text[] NOT NULL DEFAULT '{}',
  verification_status text NOT NULL DEFAULT 'pending'
                      CHECK (verification_status IN ('pending', 'verified', 'rejected', 'suspended')),
  verification_note   text,
  verified_by         uuid REFERENCES users (id) ON DELETE SET NULL,
  verified_at         timestamptz,
  is_active           boolean NOT NULL DEFAULT true,
  source_id           integer REFERENCES data_sources (id),
  source_record_id    text,
  source_url          text,
  last_confirmed_at   timestamptz,
  created_by          uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_id, source_record_id)
);
CREATE INDEX vet_services_geom_gix ON vet_services USING gist (geom);
CREATE INDEX vet_services_geog_gix ON vet_services USING gist ((geom::geography));
CREATE INDEX vet_services_province_idx ON vet_services (province_code);
CREATE INDEX vet_services_city_idx ON vet_services (city_code);
CREATE INDEX vet_services_status_idx ON vet_services (verification_status);
CREATE INDEX vet_services_name_trgm ON vet_services USING gin (name gin_trgm_ops);
CREATE TRIGGER vet_services_updated BEFORE UPDATE ON vet_services
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- Rescue reports
-- ---------------------------------------------------------------------------
CREATE SEQUENCE rescue_ref_seq;
CREATE TABLE rescue_reports (
  id                  serial PRIMARY KEY,
  reference_code      text NOT NULL UNIQUE
                      DEFAULT ('RR-' || to_char(now(), 'YY') || '-' || lpad(nextval('rescue_ref_seq')::text, 5, '0')),
  reporter_id         uuid NOT NULL REFERENCES users (id),
  animal_type         text NOT NULL
                      CHECK (animal_type IN ('dog', 'cat', 'bird', 'wildlife', 'livestock', 'other')),
  species_id          integer REFERENCES species (id) ON DELETE SET NULL,
  situation           text NOT NULL
                      CHECK (situation IN ('stray', 'injured', 'abandoned', 'endangered', 'trapped',
                                           'abused', 'other')),
  urgency             text NOT NULL DEFAULT 'medium' CHECK (urgency IN ('low', 'medium', 'high', 'critical')),
  animal_count        smallint NOT NULL DEFAULT 1 CHECK (animal_count BETWEEN 1 AND 500),
  description         text NOT NULL,
  latitude            double precision NOT NULL,
  longitude           double precision NOT NULL,
  geom                geometry(Point, 4326) GENERATED ALWAYS AS (
                        ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)) STORED,
  address             text,
  landmark            text,
  region_code         text REFERENCES regions (code),
  province_code       text REFERENCES provinces (code),
  city_code           text REFERENCES cities (code),
  barangay_code       text REFERENCES barangays (code),
  contact_name        text,
  contact_phone       text,
  status              text NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'approved', 'rejected', 'assigned', 'accepted',
                                        'in_progress', 'resolved', 'unable_to_locate', 'cancelled')),
  status_reason       text,
  assigned_rescuer_id uuid REFERENCES users (id) ON DELETE SET NULL,
  assigned_by         uuid REFERENCES users (id) ON DELETE SET NULL,
  assigned_at         timestamptz,
  accepted_at         timestamptz,
  started_at          timestamptz,
  resolved_at         timestamptz,
  outcome             text CHECK (outcome IN ('rescued', 'treated_on_site', 'referred_to_vet',
                                              'taken_to_shelter', 'reunited_with_owner',
                                              'released_to_wild', 'turned_over_to_authorities',
                                              'deceased', 'other')),
  outcome_notes       text,
  outcome_shelter_id  uuid REFERENCES shelters (id) ON DELETE SET NULL,
  outcome_service_id  integer REFERENCES vet_services (id) ON DELETE SET NULL,
  reviewed_by         uuid REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at         timestamptz,
  duplicate_of        integer REFERENCES rescue_reports (id) ON DELETE SET NULL,
  show_on_map         boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rescue_reports_geom_gix ON rescue_reports USING gist (geom);
CREATE INDEX rescue_reports_geog_gix ON rescue_reports USING gist ((geom::geography));
CREATE INDEX rescue_reports_status_idx ON rescue_reports (status, created_at DESC);
CREATE INDEX rescue_reports_reporter_idx ON rescue_reports (reporter_id, created_at DESC);
CREATE INDEX rescue_reports_rescuer_idx ON rescue_reports (assigned_rescuer_id, status);
CREATE INDEX rescue_reports_province_idx ON rescue_reports (province_code);
CREATE TRIGGER rescue_reports_updated BEFORE UPDATE ON rescue_reports
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE rescue_updates (
  id          serial PRIMARY KEY,
  report_id   integer NOT NULL REFERENCES rescue_reports (id) ON DELETE CASCADE,
  author_id   uuid REFERENCES users (id) ON DELETE SET NULL,
  kind        text NOT NULL CHECK (kind IN ('created', 'status', 'note', 'assignment', 'outcome')),
  status_from text,
  status_to   text,
  body        text,
  is_internal boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rescue_updates_report_idx ON rescue_updates (report_id, created_at);

-- ---------------------------------------------------------------------------
-- Lost and found
-- ---------------------------------------------------------------------------
CREATE SEQUENCE lost_found_ref_seq;
CREATE TABLE lost_found_reports (
  id                   serial PRIMARY KEY,
  reference_code       text NOT NULL UNIQUE
                       DEFAULT ('LF-' || to_char(now(), 'YY') || '-' || lpad(nextval('lost_found_ref_seq')::text, 5, '0')),
  kind                 text NOT NULL CHECK (kind IN ('lost', 'found')),
  reporter_id          uuid NOT NULL REFERENCES users (id),
  pet_name             text,
  animal_type          text NOT NULL CHECK (animal_type IN ('dog', 'cat', 'bird', 'rabbit', 'other')),
  breed                text,
  color                text NOT NULL,
  sex                  text NOT NULL DEFAULT 'unknown' CHECK (sex IN ('male', 'female', 'unknown')),
  size                 text CHECK (size IN ('small', 'medium', 'large')),
  age_group            text CHECK (age_group IN ('young', 'adult', 'senior', 'unknown')),
  distinguishing_marks text,
  has_collar           boolean,
  microchipped         boolean,
  description          text,
  event_date           date NOT NULL,
  latitude             double precision NOT NULL,
  longitude            double precision NOT NULL,
  geom                 geometry(Point, 4326) GENERATED ALWAYS AS (
                         ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)) STORED,
  address              text,
  landmark             text,
  region_code          text REFERENCES regions (code),
  province_code        text REFERENCES provinces (code),
  city_code            text REFERENCES cities (code),
  barangay_code        text REFERENCES barangays (code),
  contact_phone        text,
  show_phone           boolean NOT NULL DEFAULT false,
  current_location     text CHECK (current_location IN ('with_finder', 'at_shelter', 'at_vet', 'released', 'unknown')),
  status               text NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending', 'active', 'reunited', 'closed', 'rejected')),
  status_reason        text,
  resolved_at          timestamptz,
  reviewed_by          uuid REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lost_found_geom_gix ON lost_found_reports USING gist (geom);
CREATE INDEX lost_found_geog_gix ON lost_found_reports USING gist ((geom::geography));
CREATE INDEX lost_found_status_idx ON lost_found_reports (status, kind, event_date DESC);
CREATE INDEX lost_found_reporter_idx ON lost_found_reports (reporter_id);
CREATE INDEX lost_found_text_trgm ON lost_found_reports USING gin (
  (coalesce(breed, '') || ' ' || color || ' ' || coalesce(distinguishing_marks, '')) gin_trgm_ops
);
CREATE TRIGGER lost_found_updated BEFORE UPDATE ON lost_found_reports
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE lost_found_contacts (
  id             serial PRIMARY KEY,
  to_report_id   integer NOT NULL REFERENCES lost_found_reports (id) ON DELETE CASCADE,
  from_report_id integer REFERENCES lost_found_reports (id) ON DELETE SET NULL,
  sender_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  message        text NOT NULL,
  contact_info   text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lost_found_contacts_to_idx ON lost_found_contacts (to_report_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Shelter animals and adoption
-- ---------------------------------------------------------------------------
CREATE TABLE shelter_animals (
  id               serial PRIMARY KEY,
  shelter_id       uuid NOT NULL REFERENCES shelters (id) ON DELETE CASCADE,
  code             text,
  name             text NOT NULL,
  animal_type      text NOT NULL CHECK (animal_type IN ('dog', 'cat', 'rabbit', 'bird', 'other')),
  breed            text,
  sex              text NOT NULL DEFAULT 'unknown' CHECK (sex IN ('male', 'female', 'unknown')),
  age_group        text NOT NULL DEFAULT 'adult' CHECK (age_group IN ('baby', 'young', 'adult', 'senior')),
  estimated_birth  date,
  size             text CHECK (size IN ('small', 'medium', 'large')),
  color            text,
  weight_kg        numeric(5, 2),
  intake_date      date NOT NULL DEFAULT current_date,
  intake_type      text NOT NULL
                   CHECK (intake_type IN ('stray', 'owner_surrender', 'rescue', 'transfer',
                                          'born_in_care', 'returned')),
  intake_notes     text,
  rescue_report_id integer REFERENCES rescue_reports (id) ON DELETE SET NULL,
  condition        text NOT NULL DEFAULT 'healthy'
                   CHECK (condition IN ('healthy', 'minor_issues', 'under_treatment', 'critical',
                                        'recovering', 'special_needs')),
  medical_notes    text,
  vaccinated       boolean NOT NULL DEFAULT false,
  neutered         boolean NOT NULL DEFAULT false,
  dewormed         boolean NOT NULL DEFAULT false,
  microchip_id     text,
  temperament      text,
  good_with_kids   boolean,
  good_with_dogs   boolean,
  good_with_cats   boolean,
  status           text NOT NULL DEFAULT 'in_care'
                   CHECK (status IN ('in_care', 'available', 'reserved', 'adopted', 'transferred',
                                     'returned_to_owner', 'deceased')),
  outcome_date     date,
  created_by       uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shelter_animals_shelter_idx ON shelter_animals (shelter_id, status);
CREATE TRIGGER shelter_animals_updated BEFORE UPDATE ON shelter_animals
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE adoption_listings (
  id           serial PRIMARY KEY,
  animal_id    integer NOT NULL REFERENCES shelter_animals (id) ON DELETE CASCADE,
  shelter_id   uuid NOT NULL REFERENCES shelters (id) ON DELETE CASCADE,
  headline     text NOT NULL,
  story        text NOT NULL,
  adoption_fee numeric(10, 2) NOT NULL DEFAULT 0 CHECK (adoption_fee >= 0),
  requirements text,
  status       text NOT NULL DEFAULT 'published'
               CHECK (status IN ('draft', 'published', 'paused', 'closed')),
  featured     boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  closed_at    timestamptz,
  created_by   uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX adoption_listings_one_open ON adoption_listings (animal_id)
  WHERE status IN ('draft', 'published', 'paused');
CREATE INDEX adoption_listings_status_idx ON adoption_listings (status, published_at DESC);
CREATE TRIGGER adoption_listings_updated BEFORE UPDATE ON adoption_listings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE SEQUENCE adoption_ref_seq;
CREATE TABLE adoption_applications (
  id              serial PRIMARY KEY,
  reference_code  text NOT NULL UNIQUE
                  DEFAULT ('AA-' || to_char(now(), 'YY') || '-' || lpad(nextval('adoption_ref_seq')::text, 5, '0')),
  listing_id      integer NOT NULL REFERENCES adoption_listings (id) ON DELETE CASCADE,
  animal_id       integer NOT NULL REFERENCES shelter_animals (id) ON DELETE CASCADE,
  shelter_id      uuid NOT NULL REFERENCES shelters (id) ON DELETE CASCADE,
  applicant_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  phone           text NOT NULL,
  address         text NOT NULL,
  city_code       text REFERENCES cities (code),
  home_type       text NOT NULL CHECK (home_type IN ('house', 'apartment', 'condo', 'townhouse', 'other')),
  home_ownership  text NOT NULL CHECK (home_ownership IN ('own', 'rent', 'living_with_family')),
  has_yard        boolean NOT NULL DEFAULT false,
  household_size  integer NOT NULL DEFAULT 1 CHECK (household_size BETWEEN 1 AND 30),
  has_children    boolean NOT NULL DEFAULT false,
  other_pets      text,
  pet_experience  text,
  hours_alone     integer CHECK (hours_alone BETWEEN 0 AND 24),
  reason          text NOT NULL,
  status          text NOT NULL DEFAULT 'submitted'
                  CHECK (status IN ('submitted', 'under_review', 'interview', 'approved', 'rejected',
                                    'withdrawn', 'completed')),
  status_note     text,
  internal_notes  text,
  reviewed_by     uuid REFERENCES users (id) ON DELETE SET NULL,
  decided_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX adoption_applications_one_active ON adoption_applications (listing_id, applicant_id)
  WHERE status NOT IN ('withdrawn', 'rejected');
CREATE INDEX adoption_applications_shelter_idx ON adoption_applications (shelter_id, status, created_at DESC);
CREATE INDEX adoption_applications_applicant_idx ON adoption_applications (applicant_id, created_at DESC);
CREATE TRIGGER adoption_applications_updated BEFORE UPDATE ON adoption_applications
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE adoptions (
  id             serial PRIMARY KEY,
  application_id integer UNIQUE REFERENCES adoption_applications (id) ON DELETE SET NULL,
  animal_id      integer NOT NULL REFERENCES shelter_animals (id) ON DELETE CASCADE,
  shelter_id     uuid NOT NULL REFERENCES shelters (id) ON DELETE CASCADE,
  adopter_id     uuid REFERENCES users (id) ON DELETE SET NULL,
  adopter_name   text NOT NULL,
  adopter_phone  text,
  adopted_on     date NOT NULL DEFAULT current_date,
  fee_paid       numeric(10, 2),
  notes          text,
  recorded_by    uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX adoptions_shelter_idx ON adoptions (shelter_id, adopted_on DESC);

CREATE TABLE adoption_followups (
  id            serial PRIMARY KEY,
  adoption_id   integer NOT NULL REFERENCES adoptions (id) ON DELETE CASCADE,
  followup_date date NOT NULL DEFAULT current_date,
  method        text NOT NULL CHECK (method IN ('home_visit', 'phone_call', 'message', 'photo_update')),
  wellbeing     text NOT NULL CHECK (wellbeing IN ('thriving', 'adjusting', 'concerns', 'returned')),
  notes         text,
  recorded_by   uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX adoption_followups_adoption_idx ON adoption_followups (adoption_id, followup_date DESC);

-- ---------------------------------------------------------------------------
-- Files (object storage metadata)
-- ---------------------------------------------------------------------------
CREATE TABLE attachments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type  text NOT NULL
               CHECK (entity_type IN ('rescue_report', 'rescue_update', 'lost_found', 'shelter_animal',
                                      'shelter', 'vet_service', 'feedback')),
  entity_id    text,
  storage_key  text NOT NULL UNIQUE,
  file_name    text,
  content_type text NOT NULL,
  byte_size    integer NOT NULL,
  width        integer,
  height       integer,
  visibility   text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'restricted')),
  uploaded_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  sort_order   integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attachments_entity_idx ON attachments (entity_type, entity_id, sort_order);
CREATE INDEX attachments_orphan_idx ON attachments (created_at) WHERE entity_id IS NULL;

-- ---------------------------------------------------------------------------
-- Notifications and announcements
-- ---------------------------------------------------------------------------
CREATE TABLE notification_events (
  key            text PRIMARY KEY,
  name           text NOT NULL,
  description    text,
  audience       text NOT NULL,
  enabled        boolean NOT NULL DEFAULT true,
  title_template text NOT NULL,
  body_template  text NOT NULL,
  updated_by     uuid REFERENCES users (id) ON DELETE SET NULL,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  event_key  text NOT NULL,
  title      text NOT NULL,
  body       text,
  link       text,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;

CREATE TABLE announcements (
  id           serial PRIMARY KEY,
  title        text NOT NULL,
  body         text NOT NULL,
  audience     text NOT NULL DEFAULT 'everyone'
               CHECK (audience IN ('everyone', 'client', 'rescuer', 'shelter_manager', 'admin')),
  level        text NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'warning', 'critical')),
  starts_at    timestamptz NOT NULL DEFAULT now(),
  ends_at      timestamptz,
  is_published boolean NOT NULL DEFAULT true,
  created_by   uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER announcements_updated BEFORE UPDATE ON announcements
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE announcement_dismissals (
  announcement_id integer NOT NULL REFERENCES announcements (id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  dismissed_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (announcement_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Feedback, duplicates, audit, settings, backups
-- ---------------------------------------------------------------------------
CREATE SEQUENCE feedback_ref_seq;
CREATE TABLE feedback_reports (
  id                   serial PRIMARY KEY,
  reference_code       text NOT NULL UNIQUE
                       DEFAULT ('FB-' || to_char(now(), 'YY') || '-' || lpad(nextval('feedback_ref_seq')::text, 5, '0')),
  user_id              uuid REFERENCES users (id) ON DELETE SET NULL,
  target_type          text NOT NULL
                       CHECK (target_type IN ('species', 'shelter', 'vet_service', 'observation', 'general')),
  target_id            text,
  target_label         text,
  issue_type           text NOT NULL
                       CHECK (issue_type IN ('incorrect_information', 'outdated_listing', 'permanently_closed',
                                             'wrong_location', 'duplicate', 'inappropriate_content', 'other')),
  message              text NOT NULL,
  suggested_correction text,
  status               text NOT NULL DEFAULT 'open'
                       CHECK (status IN ('open', 'in_review', 'resolved', 'dismissed')),
  admin_response       text,
  handled_by           uuid REFERENCES users (id) ON DELETE SET NULL,
  handled_at           timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_status_idx ON feedback_reports (status, created_at DESC);
CREATE INDEX feedback_target_idx ON feedback_reports (target_type, target_id);
CREATE TRIGGER feedback_updated BEFORE UPDATE ON feedback_reports
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE duplicate_candidates (
  id              serial PRIMARY KEY,
  entity_type     text NOT NULL CHECK (entity_type IN ('observation', 'rescue_report')),
  record_a        bigint NOT NULL,
  record_b        bigint NOT NULL,
  distance_m      real,
  days_apart      real,
  score           real NOT NULL,
  reasons         text[] NOT NULL DEFAULT '{}',
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'merged', 'dismissed')),
  resolved_by     uuid REFERENCES users (id) ON DELETE SET NULL,
  resolved_at     timestamptz,
  resolution_note text,
  detected_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (record_a < record_b),
  UNIQUE (entity_type, record_a, record_b)
);
CREATE INDEX duplicate_candidates_status_idx ON duplicate_candidates (entity_type, status, score DESC);

CREATE TABLE audit_logs (
  id          bigserial PRIMARY KEY,
  actor_id    uuid REFERENCES users (id) ON DELETE SET NULL,
  actor_label text,
  actor_role  text,
  action      text NOT NULL,
  entity_type text,
  entity_id   text,
  summary     text NOT NULL,
  details     jsonb,
  ip          inet,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON audit_logs (created_at DESC);
CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_id, created_at DESC);
CREATE INDEX audit_logs_entity_idx ON audit_logs (entity_type, entity_id);
CREATE INDEX audit_logs_action_idx ON audit_logs (action);

CREATE TABLE system_settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_by uuid REFERENCES users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE backups (
  id            serial PRIMARY KEY,
  file_name     text NOT NULL,
  file_path     text NOT NULL,
  byte_size     bigint,
  status        text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed')),
  error_message text,
  verified_at   timestamptz,
  verify_result jsonb,
  created_by    uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz
);
