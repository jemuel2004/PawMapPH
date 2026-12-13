# AniMap PH database schema

PostgreSQL 16+ with the **PostGIS**, **pg_trgm**, **citext** and **unaccent** extensions. Only the
backend connects to the database (`backend/src/config/database.ts`, using `postgres.js`); the web app
never does.

- Migrations: `backend/src/database/migrations/NNNN_name.sql`, applied in filename order by
  `npm run db:migrate -w backend` (or `node dist/migrate.js` in the container). Each file runs in a
  transaction and is recorded in `schema_migrations`. Add a new numbered file for every change; never
  edit one that has been applied in production.
- Seeds: `backend/src/database/seed.ts` and `backend/src/database/seeds/` (demo accounts, shelters,
  rescue cases, adoption pipeline, GBIF records and OpenStreetMap services).
- Reference data loaders: `backend/src/database/loaders/` (PSGC areas and boundaries, GBIF, OSM,
  species enrichment).

## Relationships

```mermaid
erDiagram
  regions ||--o{ provinces : contains
  provinces ||--o{ cities : contains
  cities ||--o{ barangays : contains

  users ||--o{ sessions : has
  access_roles ||--o{ users : "role of"
  users ||--o{ auth_challenges : "sign-in codes"
  users ||--o{ email_outbox : "emailed"
  users |o--o| attachments : "profile photo"
  users ||--o| rescuer_profiles : "rescuer details"
  shelters ||--o{ users : "managed by"

  animal_categories ||--o{ species : groups
  species ||--o{ observations : "recorded as"
  data_sources ||--o{ observations : provides
  data_sources ||--o{ import_jobs : "imported via"
  import_jobs ||--o{ import_errors : rejects
  import_jobs ||--o{ observations : created
  jobs ||--o| import_jobs : runs

  users ||--o{ rescue_reports : reports
  users ||--o{ rescue_reports : "assigned rescuer"
  rescue_reports ||--o{ rescue_updates : timeline
  shelters ||--o{ rescue_reports : "outcome shelter"

  users ||--o{ lost_found_reports : posts
  lost_found_reports ||--o{ lost_found_contacts : receives

  shelters ||--o{ shelter_animals : cares_for
  shelter_animals ||--o{ adoption_listings : "listed as"
  adoption_listings ||--o{ adoption_applications : receives
  users ||--o{ adoption_applications : applies
  adoption_applications ||--o| adoptions : "approved into"
  adoptions ||--o{ adoption_followups : "followed up"

  users ||--o{ notifications : receives
  notification_events ||--o{ notifications : templates
  announcements ||--o{ announcement_dismissals : dismissed
  users ||--o{ feedback_reports : sends
  users ||--o{ audit_logs : "acted in"
```

Every record that lives somewhere (observations, rescue reports, lost-and-found posts, shelters,
services) carries `region_code`, `province_code`, `city_code` and `barangay_code` foreign keys into the
PSGC hierarchy, filled from its coordinates.

## Design notes

**Geography.** Coordinates are stored as `latitude` / `longitude`; `geom` (SRID 4326) and, for
observations, `geom_3857` (Web Mercator, for vector tiles) are generated columns with GiST indexes.
Distance searches use `geom::geography` expression indexes where a query needs them. `locate_admin_area(lng, lat)` finds the
barangay → city → province → region for a point, and `assign_observation_areas(job)` does it in bulk
after an import.

**Scale.** `observations` holds 120k+ records in the demo database. Map tiles are built in SQL with
`ST_AsMVT` and clustered by zoom, lists are paginated with indexed sorts, text search uses trigram GIN
indexes, and exports stream rows instead of loading them.

**Traceability.** Imported records keep `source_id`, `source_record_id` (unique per source),
`source_url`, `license`, `dataset_name` and `import_job_id`. Rejected rows are kept in `import_errors`
with row number, field and reason. Suspected duplicates are scored into `duplicate_candidates`; merging
sets `duplicate_of` and archives the newer record instead of deleting it.

**Duplicates refused at entry** (`backend/src/lib/duplicates.ts`). Duplicate information is turned
away before it is stored, instead of being cleaned up later:

| What | Counts as a duplicate | Where it is refused |
|---|---|---|
| Animal record (sightings) | Same species, identical coordinates, same date and same named observer | Imports skip the row and list it in `import_errors` (`already_recorded`, or `repeat_in_file` for two rows of one file); the admin record form refuses it |
| Shelter or veterinary listing | Same name (ignoring case and spaces) within 200 m | Admin forms, shelter registration and profile, and the OpenStreetMap loader |
| Rescue report | Same reporter, animal type and situation, still open, within 100 m and 6 hours | Report form (points the reporter to the first report) |
| Lost-and-found post | Same author, kind and animal type (and pet name), still open, within 500 m and 3 days | Post form |

Museum specimens, samples and fossils are not compared: several lots legitimately share a place, date
and collector. Near matches (up to 100 m or 1 day apart) can be a different animal, so they are still
only flagged into `duplicate_candidates` for review. Accounts are unique by email, species by GBIF key
and imported records by source record ID.

**Privacy.** Species and records have `is_sensitive`. Unless a user has `can_view_sensitive`, sensitive
coordinates are snapped to a grid (`privacy.sensitive_grid_km`, default 10 km) in tiles, popups and
exports. Lost-and-found locations are rounded for the public and phone numbers are opt-in. Restricted
attachments (rescue photos) are served only to the people involved.

**Security.** Passwords are stored as hashes. Session tokens are random; only their SHA-256 hash is
stored in `sessions`. `login_throttles` decides sign-in pauses after wrong passwords (counted per
account and network, per account and per network), and `login_attempts` keeps the history. Codes
for the second sign-in step live in `auth_challenges`: neither the browser's token nor the code is
stored, only a SHA-256 of the token and an HMAC of the code keyed with it, so the six digits can't be
worked out from the database. Email waits in `email_outbox` until the worker sends it; `dedupe_key`
makes one event send one message (codes are sent at once and never stored there). Every change made
through the API writes an `audit_logs` row with actor, role, action, entity, summary, details, IP and
user agent.

**Roles and permissions.** `users.role` is the kind of account (`admin`, `staff`, `client`,
`rescuer`, `shelter_manager`). Everyone except administrators also has an `access_roles` row: the one
in `users.access_role_id`, or the default role of their kind when that is empty (staff must have one).
The `user_access` view resolves it. A role's `permissions` are names such as `records.edit`, described
in `shared/src/permissions.ts`; the API reads them on every request, so a change applies at once. A
foreign key on `(access_role_id, role)` keeps each role on accounts of its own kind, and a role that
someone holds can't be deleted.

**Background work.** `jobs` is the queue used by the worker process: jobs are claimed with
`FOR UPDATE SKIP LOCKED`, and new jobs wake the worker through `pg_notify('pawmap_jobs')`.
Notifications are pushed to open browser tabs through `pg_notify('pawmap_notifications')`.

**Live map.** Statement-level triggers on `rescue_reports`, `lost_found_reports`, `shelters` and
`vet_services` call `notify_map_change()`, which sends the layer name on `pg_notify('pawmap_map')` once
the transaction commits (one notification per statement, so bulk imports don't flood listeners). The
API relays it to open maps through `GET /api/map/stream`, and they reload only that layer.

**Housekeeping.** Most tables have `created_at`, and mutable ones `updated_at` maintained by the
`set_updated_at()` trigger. `system_settings` stores only settings changed from their defaults
(defaults live in `shared/src/settings.ts`). `backups` records each backup file, its verification
result and who made it.

**Profile photos and logo.** Both are `attachments` rows (`user_avatar`, `site_logo`): 512 × 512 WebP
images cropped round in the browser. `users.avatar_id` points to the account's photo; the logo's
attachment id is stored in the `site.logo` setting. Replacing either deletes the previous file.

## Reference

Generated from the migrated database's catalog (columns, keys, checks, indexes). Column notes come from
comments in the migration files. Row counts are from the seeded development database.

## Tables at a glance

| Table | Area | Rows (dev seed) |
|---|---|---|
| [`regions`](#regions) | Geographic references (PSGC hierarchy with boundary polygons) | 18 |
| [`provinces`](#provinces) | Geographic references (PSGC hierarchy with boundary polygons) | 88 |
| [`cities`](#cities) | Geographic references (PSGC hierarchy with boundary polygons) | 1,642 |
| [`barangays`](#barangays) | Geographic references (PSGC hierarchy with boundary polygons) | 42,008 |
| [`users`](#users) | Users, sessions, access | 40 |
| [`sessions`](#sessions) | Users, sessions, access | 13 |
| [`login_attempts`](#login_attempts) | Users, sessions, access | 13 |
| [`login_throttles`](#login_throttles) | Users, sessions, access | 0 |
| [`auth_challenges`](#auth_challenges) | Users, sessions, access | 0 |
| [`email_outbox`](#email_outbox) | Users, sessions, access | 0 |
| [`mail_relay_tickets`](#mail_relay_tickets) | Users, sessions, access | 0 |
| [`access_roles`](#access_roles) | Users, sessions, access | 6 |
| [`rescuer_profiles`](#rescuer_profiles) | Users, sessions, access | 6 |
| [`animal_categories`](#animal_categories) | Taxonomy and categories | 13 |
| [`species`](#species) | Taxonomy and categories | 10,322 |
| [`data_sources`](#data_sources) | Data sources, background jobs, imports | 5 |
| [`jobs`](#jobs) | Data sources, background jobs, imports | 0 |
| [`import_jobs`](#import_jobs) | Data sources, background jobs, imports | 1 |
| [`import_errors`](#import_errors) | Data sources, background jobs, imports | 114 |
| [`observations`](#observations) | Animal geographic records (observations) | 122,781 |
| [`shelters`](#shelters) | Shelters and veterinary / welfare services | 13 |
| [`vet_services`](#vet_services) | Shelters and veterinary / welfare services | 618 |
| [`rescue_reports`](#rescue_reports) | Rescue reports | 71 |
| [`rescue_updates`](#rescue_updates) | Rescue reports | 357 |
| [`lost_found_reports`](#lost_found_reports) | Lost and found | 28 |
| [`lost_found_contacts`](#lost_found_contacts) | Lost and found | 0 |
| [`shelter_animals`](#shelter_animals) | Shelter animals and adoption | 47 |
| [`adoption_listings`](#adoption_listings) | Shelter animals and adoption | 36 |
| [`adoption_applications`](#adoption_applications) | Shelter animals and adoption | 54 |
| [`adoptions`](#adoptions) | Shelter animals and adoption | 18 |
| [`adoption_followups`](#adoption_followups) | Shelter animals and adoption | 16 |
| [`attachments`](#attachments) | Files (object storage metadata) | 0 |
| [`stored_files`](#stored_files) | Files (object storage metadata) | 0 |
| [`notification_events`](#notification_events) | Notifications and announcements | 13 |
| [`notifications`](#notifications) | Notifications and announcements | 330 |
| [`announcements`](#announcements) | Notifications and announcements | 2 |
| [`announcement_dismissals`](#announcement_dismissals) | Notifications and announcements | 1 |
| [`feedback_reports`](#feedback_reports) | Feedback, duplicates, audit, settings, backups | 6 |
| [`duplicate_candidates`](#duplicate_candidates) | Feedback, duplicates, audit, settings, backups | 7,373 |
| [`audit_logs`](#audit_logs) | Feedback, duplicates, audit, settings, backups | 19 |
| [`system_settings`](#system_settings) | Feedback, duplicates, audit, settings, backups | 1 |
| [`backups`](#backups) | Feedback, duplicates, audit, settings, backups | 1 |
| [`schema_migrations`](#schema_migrations) | Other | 12 |

## Geographic references (PSGC hierarchy with boundary polygons)

### regions

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `code` | text | no |  | 10-digit PSGC code |
| `name` | text | no |  |  |
| `short_name` | text | yes |  |  |
| `island_group` | text | yes |  |  |
| `geom` | geometry(MultiPolygon,4326) | yes |  |  |
| `centroid` | geometry(Point,4326) | yes |  |  |
| `area_km2` | numeric(12,2) | yes |  |  |

- **Primary key:** (code)
- **Index** `regions_geom_gix`: USING gist (geom)

### provinces

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `code` | text | no |  |  |
| `region_code` | text | no |  |  |
| `name` | text | no |  |  |
| `kind` | text | no | 'province' |  |
| `geom` | geometry(MultiPolygon,4326) | yes |  |  |
| `centroid` | geometry(Point,4326) | yes |  |  |
| `area_km2` | numeric(12,2) | yes |  |  |

- **Primary key:** (code)
- **Check:** `kind in ('province', 'district')`
- **References:** (region_code) REFERENCES regions(code)
- **Index** `provinces_geom_gix`: USING gist (geom)
- **Index** `provinces_region_idx`: (region_code)

### cities

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `code` | text | no |  |  |
| `province_code` | text | no |  |  |
| `region_code` | text | no |  |  |
| `name` | text | no |  |  |
| `kind` | text | no | 'municipality' |  |
| `geom` | geometry(MultiPolygon,4326) | yes |  |  |
| `centroid` | geometry(Point,4326) | yes |  |  |
| `area_km2` | numeric(12,2) | yes |  |  |

- **Primary key:** (code)
- **Check:** `kind in ('city', 'municipality', 'submunicipality')`
- **References:** (province_code) REFERENCES provinces(code)
- **References:** (region_code) REFERENCES regions(code)
- **Index** `cities_geom_gix`: USING gist (geom)
- **Index** `cities_name_trgm`: USING gin (name gin_trgm_ops)
- **Index** `cities_province_idx`: (province_code)

### barangays

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `code` | text | no |  |  |
| `city_code` | text | no |  |  |
| `name` | text | no |  |  |
| `geom` | geometry(MultiPolygon,4326) | yes |  |  |
| `centroid` | geometry(Point,4326) | yes |  |  |

- **Primary key:** (code)
- **References:** (city_code) REFERENCES cities(code)
- **Index** `barangays_city_idx`: (city_code)
- **Index** `barangays_geom_gix`: USING gist (geom)

## Users, sessions, access

### users

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() |  |
| `email` | citext | no |  |  |
| `password_hash` | text | no |  |  |
| `full_name` | text | no |  |  |
| `phone` | text | yes |  |  |
| `role` | text | no | 'client' |  |
| `status` | text | no | 'active' |  |
| `shelter_id` | uuid | yes |  |  |
| `city_code` | text | yes |  |  |
| `can_view_sensitive` | boolean | no | false |  |
| `must_change_password` | boolean | no | false |  |
| `notify_email` | boolean | no | false |  |
| `last_login_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `avatar_id` | uuid | yes |  | The account's current photo. Removing the attachment simply clears it. |
| `two_factor` | boolean | no | false | Signs in with a code by email after the password. The setting `security.two_factor` can require it from the team or from everyone. |
| `email_verified_at` | timestamp with time zone | yes |  | When the address was confirmed with an emailed code. Cleared when the address changes. |
| `access_role_id` | integer | yes |  | Empty means the default role for the account's kind. |

- **Primary key:** (id)
- **Check:** `role in ('admin', 'staff', 'client', 'rescuer', 'shelter_manager')`
- **Check:** `status in ('active', 'suspended', 'deactivated')`
- **Check:** `(role <> 'staff') OR (access_role_id IS NOT NULL)`
- **Unique:** (email)
- **References:** (city_code) REFERENCES cities(code)
- **References:** (avatar_id) REFERENCES attachments(id) ON DELETE SET NULL
- **References:** (shelter_id) REFERENCES shelters(id) ON DELETE SET NULL
- **References:** (access_role_id, role) REFERENCES access_roles(id, base_role)
- **Index** `users_role_idx`: (role)
- **Index** `users_access_role_idx`: (access_role_id) WHERE (access_role_id IS NOT NULL)
- **Index** `users_shelter_idx`: (shelter_id) WHERE (shelter_id IS NOT NULL)
- **Index** `users_avatar_idx`: (avatar_id) WHERE (avatar_id IS NOT NULL)

### sessions

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | text | no |  | SHA-256 of the cookie token |
| `user_id` | uuid | no |  |  |
| `expires_at` | timestamp with time zone | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `last_seen_at` | timestamp with time zone | no | now() |  |
| `ip` | inet | yes |  |  |
| `user_agent` | text | yes |  |  |

- **Primary key:** (id)
- **References:** (user_id) REFERENCES users(id) ON DELETE CASCADE
- **Index** `sessions_user_idx`: (user_id)
- **Index** `sessions_expires_idx`: (expires_at)

### login_attempts

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | bigint | no | auto |  |
| `email` | citext | yes |  |  |
| `ip` | inet | yes |  |  |
| `success` | boolean | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Index** `login_attempts_ip_idx`: (ip, created_at DESC)
- **Index** `login_attempts_lookup_idx`: (email, created_at DESC)

### login_throttles

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `scope` | text | no |  | `pair` (an account on one network), `account` or `ip` |
| `key` | text | no |  |  |
| `failures` | integer | no | 0 |  |
| `window_start` | timestamp with time zone | no | now() |  |
| `last_failure` | timestamp with time zone | no | now() |  |
| `locked_until` | timestamp with time zone | yes |  | When the pause ends |

- **Primary key:** (scope, key)
- **Check:** `scope in ('pair', 'account', 'ip')`
- **Check:** `failures >= 0`
- **Index** `login_throttles_last_failure_idx`: (last_failure)

### auth_challenges

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | bigint | no | auto |  |
| `user_id` | uuid | no |  |  |
| `purpose` | text | no |  |  |
| `token_hash` | text | no |  | SHA-256 of the token in the browser's `pawmap_challenge` cookie |
| `code_hash` | text | no |  | HMAC of the code, keyed with the token |
| `previous_hashes` | text[] | no | '{}' | codes a newer one replaced, to explain "that's an earlier code" |
| `email` | citext | no |  | where the codes go (the new address for an email change) |
| `attempts` | smallint | no | 0 | wrong tries with the current code |
| `sends` | smallint | no | 1 |  |
| `last_sent_at` | timestamp with time zone | no | now() |  |
| `code_expires_at` | timestamp with time zone | no |  |  |
| `expires_at` | timestamp with time zone | no |  | after this, start again (no new codes) |
| `consumed_at` | timestamp with time zone | yes |  | used successfully, once |
| `closed_at` | timestamp with time zone | yes |  | replaced by a newer one, or too many wrong tries |
| `next_path` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `purpose in ('login', 'two_factor', 'email_change')`
- **Unique:** (token_hash)
- **References:** (user_id) REFERENCES users(id) ON DELETE CASCADE
- **Index** `auth_challenges_user_idx`: (user_id, purpose, created_at DESC)
- **Index** `auth_challenges_expires_idx`: (expires_at)

### email_outbox

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | bigint | no | auto |  |
| `dedupe_key` | text | yes |  | one event sends one email, e.g. one alert per sign-in |
| `kind` | text | no |  |  |
| `user_id` | uuid | yes |  |  |
| `to_address` | citext | no |  |  |
| `subject` | text | no |  |  |
| `body_text` | text | no |  |  |
| `body_html` | text | no |  |  |
| `status` | text | no | 'queued' |  |
| `attempts` | smallint | no | 0 |  |
| `send_after` | timestamp with time zone | no | now() |  |
| `last_error` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `sent_at` | timestamp with time zone | yes |  |  |

- **Primary key:** (id)
- **Check:** `status in ('queued', 'sending', 'sent', 'failed')`
- **Unique:** (dedupe_key)
- **References:** (user_id) REFERENCES users(id) ON DELETE CASCADE
- **Index** `email_outbox_pick_idx`: (send_after) WHERE (status = ANY (ARRAY['queued'::text, 'sending'::text]))
- **Index** `email_outbox_created_idx`: (created_at)

### mail_relay_tickets

Mail jobs the API hands to the website on hosts that block mail ports (see `MAIL_RELAY`). The website trades a ticket for its job once; only the ticket's SHA-256 hash is kept, and rows last two minutes.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `token_hash` | bytea | no |  | SHA-256 of the one-time ticket |
| `job` | jsonb | no |  | `{ op: "verify" \| "send", server, message }` |
| `expires_at` | timestamp with time zone | no |  |  |

- **Primary key:** (token_hash)

### access_roles

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `base_role` | text | no |  | the kind of account the role is for |
| `name` | citext | no |  |  |
| `description` | text | no | '' |  |
| `permissions` | text[] | no | '{}' | permission names, described in `shared/src/permissions.ts` |
| `is_default` | boolean | no | false | for accounts of this kind that weren't given another role |
| `updated_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `base_role in ('staff', 'client', 'rescuer', 'shelter_manager')`
- **Check:** `(length(name) >= 2) AND (length(name) <= 60)`
- **Check:** `NOT (is_default AND (base_role = 'staff'))`
- **Unique:** (name)
- **Unique:** (id, base_role)
- **References:** (updated_by) REFERENCES users(id) ON DELETE SET NULL
- **Index** `access_roles_default_idx`: unique (base_role) WHERE is_default

The view **`user_access`** (`user_id`, `access_role_id`, `role_name`, `permissions`) gives the role each
account really has: its own, or the default of its kind. Administrators are not listed.

### rescuer_profiles

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `user_id` | uuid | no |  |  |
| `organization` | text | yes |  |  |
| `base_address` | text | yes |  |  |
| `base_latitude` | double precision | yes |  |  |
| `base_longitude` | double precision | yes |  |  |
| `base_geom` | geometry(Point,4326) | yes |  | generated |
| `coverage_radius_km` | integer | no | 15 |  |
| `availability` | text | no | 'available' |  |
| `skills` | text[] | no | '{}' |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (user_id)
- **Check:** `availability in ('available', 'busy', 'off_duty')`
- **Check:** `(coverage_radius_km >= 1) AND (coverage_radius_km <= 200)`
- **References:** (user_id) REFERENCES users(id) ON DELETE CASCADE
- **Index** `rescuer_profiles_geom_gix`: USING gist (base_geom)

## Taxonomy and categories

### animal_categories

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | smallint | no | auto |  |
| `slug` | text | no |  |  |
| `name` | text | no |  |  |
| `description` | text | yes |  |  |
| `kind` | text | no | 'wildlife' |  |
| `taxon_groups` | text[] | no | '{}' | taxonomic classes mapped to this category |
| `sort_order` | integer | no | 0 |  |
| `is_active` | boolean | no | true |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `kind in ('wildlife', 'domestic')`
- **Unique:** (slug)

### species

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `gbif_key` | bigint | yes |  |  |
| `scientific_name` | text | no |  |  |
| `slug` | text | no |  |  |
| `common_name` | text | yes |  |  |
| `local_names` | text | yes |  |  |
| `category_id` | smallint | yes |  |  |
| `kingdom` | text | yes |  |  |
| `phylum` | text | yes |  |  |
| `class_name` | text | yes |  |  |
| `order_name` | text | yes |  |  |
| `family` | text | yes |  |  |
| `genus` | text | yes |  |  |
| `iucn_status` | text | yes |  |  |
| `is_endemic` | boolean | yes |  |  |
| `is_sensitive` | boolean | no | false |  |
| `description` | text | yes |  |  |
| `habitat` | text | yes |  |  |
| `description_source` | text | yes |  |  |
| `description_license` | text | yes |  |  |
| `image_url` | text | yes |  |  |
| `image_credit` | text | yes |  |  |
| `image_license` | text | yes |  |  |
| `image_source` | text | yes |  |  |
| `observation_count` | integer | no | 0 |  |
| `first_observed` | date | yes |  |  |
| `last_observed` | date | yes |  |  |
| `enriched_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `rank` | text | no | 'SPECIES' |  |
| `photo_checked_at` | timestamp with time zone | yes |  | When the photo search last looked for a photo; species with none found are asked about again after 90 days. |

- **Primary key:** (id)
- **Check:** `iucn_status in ('NE', 'DD', 'LC', 'NT', 'VU', 'EN', 'CR', 'EW', 'EX')`
- **Unique:** (gbif_key)
- **Unique:** (slug)
- **References:** (category_id) REFERENCES animal_categories(id) ON DELETE SET NULL
- **Index** `species_category_idx`: (category_id)
- **Index** `species_count_idx`: (observation_count DESC)
- **Index** `species_iucn_idx`: (iucn_status)
- **Index** `species_lower_name_idx`: (lower(scientific_name))
- **Index** `species_rank_idx`: (rank)
- **Index** `species_search_trgm`: USING gin ((((((COALESCE(common_name, ''::text) || ' '::text) || scientific_name) || ' '::text) || COALESCE(local_names, ''::text))) gin_trgm_ops)

## Data sources, background jobs, imports

### data_sources

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `name` | text | no |  |  |
| `slug` | text | no |  |  |
| `source_type` | text | no |  |  |
| `publisher` | text | yes |  |  |
| `description` | text | yes |  |  |
| `url` | text | yes |  |  |
| `license` | text | yes |  |  |
| `license_url` | text | yes |  |  |
| `citation` | text | yes |  |  |
| `record_url_template` | text | yes |  |  |
| `retrieved_at` | timestamp with time zone | yes |  |  |
| `is_active` | boolean | no | true |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `source_type in ('gbif', 'inaturalist', 'openstreetmap', 'government', 'partner', 'internal', 'other')`
- **Unique:** (slug)
- **References:** (created_by) REFERENCES users(id) ON DELETE SET NULL

### jobs

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `type` | text | no |  |  |
| `payload` | jsonb | no | '{}' |  |
| `status` | text | no | 'queued' |  |
| `progress` | real | yes |  |  |
| `message` | text | yes |  |  |
| `result` | jsonb | yes |  |  |
| `attempts` | integer | no | 0 |  |
| `run_after` | timestamp with time zone | no | now() |  |
| `locked_by` | text | yes |  |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `started_at` | timestamp with time zone | yes |  |  |
| `finished_at` | timestamp with time zone | yes |  |  |

- **Primary key:** (id)
- **Check:** `status in ('queued', 'running', 'completed', 'failed', 'cancelled')`
- **References:** (created_by) REFERENCES users(id) ON DELETE SET NULL
- **Index** `jobs_pick_idx`: (run_after) WHERE (status = 'queued'::text)
- **Index** `jobs_type_idx`: (type, created_at DESC)

### import_jobs

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `job_id` | integer | yes |  |  |
| `source_id` | integer | no |  |  |
| `target` | text | no | 'observations' |  |
| `file_name` | text | no |  |  |
| `file_key` | text | no |  |  |
| `file_size` | bigint | yes |  |  |
| `file_format` | text | no |  |  |
| `mode` | text | no | 'upsert' |  |
| `dry_run` | boolean | no | false |  |
| `status` | text | no | 'queued' |  |
| `total_rows` | integer | yes |  |  |
| `processed_rows` | integer | no | 0 |  |
| `inserted_rows` | integer | no | 0 |  |
| `updated_rows` | integer | no | 0 |  |
| `skipped_rows` | integer | no | 0 |  |
| `error_rows` | integer | no | 0 |  |
| `duplicate_rows` | integer | no | 0 |  |
| `column_mapping` | jsonb | yes |  |  |
| `notes` | text | yes |  |  |
| `error_message` | text | yes |  |  |
| `cancel_requested` | boolean | no | false |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `started_at` | timestamp with time zone | yes |  |  |
| `finished_at` | timestamp with time zone | yes |  |  |

- **Primary key:** (id)
- **Check:** `file_format in ('csv', 'geojson')`
- **Check:** `mode in ('insert', 'upsert')`
- **Check:** `status in ('queued', 'running', 'completed', 'completed_with_errors', 'failed', 'cancelled')`
- **Check:** `target = 'observations'`
- **References:** (created_by) REFERENCES users(id) ON DELETE SET NULL
- **References:** (job_id) REFERENCES jobs(id) ON DELETE SET NULL
- **References:** (source_id) REFERENCES data_sources(id)
- **Index** `import_jobs_source_idx`: (source_id, created_at DESC)

### import_errors

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | bigint | no | auto |  |
| `import_job_id` | integer | no |  |  |
| `row_number` | integer | no |  |  |
| `field` | text | yes |  |  |
| `code` | text | no |  |  |
| `message` | text | no |  |  |
| `raw` | jsonb | yes |  |  |

- **Primary key:** (id)
- **References:** (import_job_id) REFERENCES import_jobs(id) ON DELETE CASCADE
- **Index** `import_errors_job_idx`: (import_job_id, row_number)

## Animal geographic records (observations)

### observations

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | bigint | no | auto |  |
| `species_id` | integer | yes |  |  |
| `scientific_name` | text | no |  |  |
| `common_name` | text | yes |  |  |
| `category_id` | smallint | yes |  |  |
| `observed_on` | date | yes |  |  |
| `latitude` | double precision | no |  |  |
| `longitude` | double precision | no |  |  |
| `geom` | geometry(Point,4326) | yes |  | generated |
| `geom_3857` | geometry(Point,3857) | yes |  | generated |
| `coordinate_uncertainty_m` | real | yes |  |  |
| `individual_count` | integer | yes |  |  |
| `basis_of_record` | text | yes |  |  |
| `locality` | text | yes |  |  |
| `region_code` | text | yes |  |  |
| `province_code` | text | yes |  |  |
| `city_code` | text | yes |  |  |
| `barangay_code` | text | yes |  |  |
| `recorded_by` | text | yes |  |  |
| `source_id` | integer | no |  |  |
| `source_record_id` | text | yes |  |  |
| `source_url` | text | yes |  |  |
| `original_url` | text | yes |  |  |
| `license` | text | yes |  |  |
| `dataset_name` | text | yes |  |  |
| `import_job_id` | integer | yes |  |  |
| `verification_status` | text | no | 'unverified' |  |
| `verification_note` | text | yes |  |  |
| `verified_by` | uuid | yes |  |  |
| `verified_at` | timestamp with time zone | yes |  |  |
| `is_sensitive` | boolean | no | false |  |
| `status` | text | no | 'active' |  |
| `duplicate_of` | bigint | yes |  |  |
| `notes` | text | yes |  |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `(latitude >= -90) AND (latitude <= 90)`
- **Check:** `(longitude >= -180) AND (longitude <= 180)`
- **Check:** `status in ('active', 'archived')`
- **Check:** `verification_status in ('unverified', 'verified', 'flagged', 'rejected')`
- **Unique:** (source_id, source_record_id)
- **References:** (barangay_code) REFERENCES barangays(code)
- **References:** (category_id) REFERENCES animal_categories(id) ON DELETE SET NULL
- **References:** (city_code) REFERENCES cities(code)
- **References:** (created_by) REFERENCES users(id) ON DELETE SET NULL
- **References:** (duplicate_of) REFERENCES observations(id) ON DELETE SET NULL
- **References:** (import_job_id) REFERENCES import_jobs(id) ON DELETE SET NULL
- **References:** (province_code) REFERENCES provinces(code)
- **References:** (region_code) REFERENCES regions(code)
- **References:** (source_id) REFERENCES data_sources(id)
- **References:** (species_id) REFERENCES species(id) ON DELETE SET NULL
- **References:** (verified_by) REFERENCES users(id) ON DELETE SET NULL
- **Index** `observations_barangay_idx`: (barangay_code)
- **Index** `observations_category_idx`: (category_id)
- **Index** `observations_city_idx`: (city_code)
- **Index** `observations_geom3857_gix`: USING gist (geom_3857)
- **Index** `observations_geom_gix`: USING gist (geom)
- **Index** `observations_duplicate_of_idx`: (duplicate_of) WHERE (duplicate_of IS NOT NULL)
- **Index** `observations_import_idx`: (import_job_id)
- **Index** `observations_locality_trgm`: USING gin (locality gin_trgm_ops)
- **Index** `observations_name_trgm`: USING gin (scientific_name gin_trgm_ops)
- **Index** `observations_observed_idx`: (observed_on)
- **Index** `observations_province_idx`: (province_code)
- **Index** `observations_region_idx`: (region_code)
- **Index** `observations_species_date_idx`: (species_id, observed_on) WHERE (status = 'active'::text)
- **Index** `observations_species_idx`: (species_id)
- **Index** `observations_verification_idx`: (verification_status, status)
- **Index** `observations_by_date_idx`: (observed_on DESC NULLS LAST, id DESC) WHERE (status = 'active'::text)
- **Index** `observations_by_name_idx`: (scientific_name, id DESC) WHERE (status = 'active'::text)
- **Index** `observations_common_name_trgm`: USING gin (common_name gin_trgm_ops)

## Shelters and veterinary / welfare services

### shelters

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() |  |
| `slug` | text | no |  |  |
| `name` | text | no |  |  |
| `org_type` | text | no | 'shelter' |  |
| `description` | text | yes |  |  |
| `address` | text | yes |  |  |
| `latitude` | double precision | yes |  |  |
| `longitude` | double precision | yes |  |  |
| `geom` | geometry(Point,4326) | yes |  | generated |
| `region_code` | text | yes |  |  |
| `province_code` | text | yes |  |  |
| `city_code` | text | yes |  |  |
| `barangay_code` | text | yes |  |  |
| `phone` | text | yes |  |  |
| `email` | text | yes |  |  |
| `website` | text | yes |  |  |
| `facebook_url` | text | yes |  |  |
| `operating_hours` | text | yes |  |  |
| `services` | text[] | no | '{}' |  |
| `animals_accepted` | text[] | no | '{}' |  |
| `capacity_total` | integer | yes |  |  |
| `capacity_available` | integer | yes |  |  |
| `capacity_updated_at` | timestamp with time zone | yes |  |  |
| `accepts_intake` | boolean | no | true |  |
| `verification_status` | text | no | 'pending' |  |
| `verification_note` | text | yes |  |  |
| `verified_by` | uuid | yes |  |  |
| `verified_at` | timestamp with time zone | yes |  |  |
| `source_id` | integer | yes |  |  |
| `source_record_id` | text | yes |  |  |
| `source_url` | text | yes |  |  |
| `last_confirmed_at` | timestamp with time zone | yes |  |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `(capacity_available IS NULL) OR (capacity_available >= 0)`
- **Check:** `(capacity_total IS NULL) OR (capacity_total >= 0)`
- **Check:** `org_type in ('shelter', 'rescue_group', 'sanctuary', 'pound', 'wildlife_center')`
- **Check:** `verification_status in ('pending', 'verified', 'rejected', 'suspended')`
- **Unique:** (slug)
- **Unique:** (source_id, source_record_id)
- **References:** (barangay_code) REFERENCES barangays(code)
- **References:** (city_code) REFERENCES cities(code)
- **References:** (created_by) REFERENCES users(id) ON DELETE SET NULL
- **References:** (province_code) REFERENCES provinces(code)
- **References:** (region_code) REFERENCES regions(code)
- **References:** (source_id) REFERENCES data_sources(id)
- **References:** (verified_by) REFERENCES users(id) ON DELETE SET NULL
- **Index** `shelters_geog_gix`: USING gist (((geom)::geography))
- **Index** `shelters_geom_gix`: USING gist (geom)
- **Index** `shelters_name_trgm`: USING gin (name gin_trgm_ops)
- **Index** `shelters_province_idx`: (province_code)
- **Index** `shelters_status_idx`: (verification_status)

### vet_services

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `slug` | text | no |  |  |
| `name` | text | no |  |  |
| `service_type` | text | no | 'vet_clinic' |  |
| `description` | text | yes |  |  |
| `address` | text | yes |  |  |
| `latitude` | double precision | no |  |  |
| `longitude` | double precision | no |  |  |
| `geom` | geometry(Point,4326) | yes |  | generated |
| `region_code` | text | yes |  |  |
| `province_code` | text | yes |  |  |
| `city_code` | text | yes |  |  |
| `barangay_code` | text | yes |  |  |
| `phone` | text | yes |  |  |
| `email` | text | yes |  |  |
| `website` | text | yes |  |  |
| `facebook_url` | text | yes |  |  |
| `operating_hours` | text | yes |  |  |
| `is_24_hours` | boolean | no | false |  |
| `emergency_services` | boolean | no | false |  |
| `services_offered` | text[] | no | '{}' |  |
| `verification_status` | text | no | 'pending' |  |
| `verification_note` | text | yes |  |  |
| `verified_by` | uuid | yes |  |  |
| `verified_at` | timestamp with time zone | yes |  |  |
| `is_active` | boolean | no | true |  |
| `source_id` | integer | yes |  |  |
| `source_record_id` | text | yes |  |  |
| `source_url` | text | yes |  |  |
| `last_confirmed_at` | timestamp with time zone | yes |  |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `service_type in ('vet_clinic', 'animal_hospital', 'government_vet', 'spay_neuter', 'animal_welfare', 'wildlife_rescue')`
- **Check:** `verification_status in ('pending', 'verified', 'rejected', 'suspended')`
- **Unique:** (slug)
- **Unique:** (source_id, source_record_id)
- **References:** (barangay_code) REFERENCES barangays(code)
- **References:** (city_code) REFERENCES cities(code)
- **References:** (created_by) REFERENCES users(id) ON DELETE SET NULL
- **References:** (province_code) REFERENCES provinces(code)
- **References:** (region_code) REFERENCES regions(code)
- **References:** (source_id) REFERENCES data_sources(id)
- **References:** (verified_by) REFERENCES users(id) ON DELETE SET NULL
- **Index** `vet_services_city_idx`: (city_code)
- **Index** `vet_services_geog_gix`: USING gist (((geom)::geography))
- **Index** `vet_services_geom_gix`: USING gist (geom)
- **Index** `vet_services_name_trgm`: USING gin (name gin_trgm_ops)
- **Index** `vet_services_province_idx`: (province_code)
- **Index** `vet_services_status_idx`: (verification_status)

## Rescue reports

### rescue_reports

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `reference_code` | text | no | ((('RR-'\|\| to_char(now(), 'YY')) \|\| '-') \|\| lpad((nextval('rescue_ref_seq')), 5, '0')) |  |
| `reporter_id` | uuid | no |  |  |
| `animal_type` | text | no |  |  |
| `species_id` | integer | yes |  |  |
| `situation` | text | no |  |  |
| `urgency` | text | no | 'medium' |  |
| `animal_count` | smallint | no | 1 |  |
| `description` | text | no |  |  |
| `latitude` | double precision | no |  |  |
| `longitude` | double precision | no |  |  |
| `geom` | geometry(Point,4326) | yes |  | generated |
| `address` | text | yes |  |  |
| `landmark` | text | yes |  |  |
| `region_code` | text | yes |  |  |
| `province_code` | text | yes |  |  |
| `city_code` | text | yes |  |  |
| `barangay_code` | text | yes |  |  |
| `contact_name` | text | yes |  |  |
| `contact_phone` | text | yes |  |  |
| `status` | text | no | 'pending' |  |
| `status_reason` | text | yes |  |  |
| `assigned_rescuer_id` | uuid | yes |  |  |
| `assigned_by` | uuid | yes |  |  |
| `assigned_at` | timestamp with time zone | yes |  |  |
| `accepted_at` | timestamp with time zone | yes |  |  |
| `started_at` | timestamp with time zone | yes |  |  |
| `resolved_at` | timestamp with time zone | yes |  |  |
| `outcome` | text | yes |  |  |
| `outcome_notes` | text | yes |  |  |
| `outcome_shelter_id` | uuid | yes |  |  |
| `outcome_service_id` | integer | yes |  |  |
| `reviewed_by` | uuid | yes |  |  |
| `reviewed_at` | timestamp with time zone | yes |  |  |
| `duplicate_of` | integer | yes |  |  |
| `show_on_map` | boolean | no | true |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `(animal_count >= 1) AND (animal_count <= 500)`
- **Check:** `animal_type in ('dog', 'cat', 'bird', 'wildlife', 'livestock', 'other')`
- **Check:** `outcome in ('rescued', 'treated_on_site', 'referred_to_vet', 'taken_to_shelter', 'reunited_with_owner', 'released_to_wild', 'turned_over_to_authorities', 'deceased', 'other')`
- **Check:** `situation in ('stray', 'injured', 'abandoned', 'endangered', 'trapped', 'abused', 'other')`
- **Check:** `status in ('pending', 'approved', 'rejected', 'assigned', 'accepted', 'in_progress', 'resolved', 'unable_to_locate', 'cancelled')`
- **Check:** `urgency in ('low', 'medium', 'high', 'critical')`
- **Unique:** (reference_code)
- **References:** (assigned_by) REFERENCES users(id) ON DELETE SET NULL
- **References:** (assigned_rescuer_id) REFERENCES users(id) ON DELETE SET NULL
- **References:** (barangay_code) REFERENCES barangays(code)
- **References:** (city_code) REFERENCES cities(code)
- **References:** (duplicate_of) REFERENCES rescue_reports(id) ON DELETE SET NULL
- **References:** (outcome_service_id) REFERENCES vet_services(id) ON DELETE SET NULL
- **References:** (outcome_shelter_id) REFERENCES shelters(id) ON DELETE SET NULL
- **References:** (province_code) REFERENCES provinces(code)
- **References:** (region_code) REFERENCES regions(code)
- **References:** (reporter_id) REFERENCES users(id)
- **References:** (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
- **References:** (species_id) REFERENCES species(id) ON DELETE SET NULL
- **Index** `rescue_reports_geog_gix`: USING gist (((geom)::geography))
- **Index** `rescue_reports_geom_gix`: USING gist (geom)
- **Index** `rescue_reports_province_idx`: (province_code)
- **Index** `rescue_reports_reporter_idx`: (reporter_id, created_at DESC)
- **Index** `rescue_reports_rescuer_idx`: (assigned_rescuer_id, status)
- **Index** `rescue_reports_status_idx`: (status, created_at DESC)
- **Index** `rescue_reports_outcome_shelter_idx`: (outcome_shelter_id) WHERE (outcome_shelter_id IS NOT NULL)

### rescue_updates

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `report_id` | integer | no |  |  |
| `author_id` | uuid | yes |  |  |
| `kind` | text | no |  |  |
| `status_from` | text | yes |  |  |
| `status_to` | text | yes |  |  |
| `body` | text | yes |  |  |
| `is_internal` | boolean | no | false |  |
| `created_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `kind in ('created', 'status', 'note', 'assignment', 'outcome')`
- **References:** (author_id) REFERENCES users(id) ON DELETE SET NULL
- **References:** (report_id) REFERENCES rescue_reports(id) ON DELETE CASCADE
- **Index** `rescue_updates_report_idx`: (report_id, created_at)

## Lost and found

### lost_found_reports

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `reference_code` | text | no | ((('LF-'\|\| to_char(now(), 'YY')) \|\| '-') \|\| lpad((nextval('lost_found_ref_seq')), 5, '0')) |  |
| `kind` | text | no |  |  |
| `reporter_id` | uuid | no |  |  |
| `pet_name` | text | yes |  |  |
| `animal_type` | text | no |  |  |
| `breed` | text | yes |  |  |
| `color` | text | no |  |  |
| `sex` | text | no | 'unknown' |  |
| `size` | text | yes |  |  |
| `age_group` | text | yes |  |  |
| `distinguishing_marks` | text | yes |  |  |
| `has_collar` | boolean | yes |  |  |
| `microchipped` | boolean | yes |  |  |
| `description` | text | yes |  |  |
| `event_date` | date | no |  |  |
| `latitude` | double precision | no |  |  |
| `longitude` | double precision | no |  |  |
| `geom` | geometry(Point,4326) | yes |  | generated |
| `address` | text | yes |  |  |
| `landmark` | text | yes |  |  |
| `region_code` | text | yes |  |  |
| `province_code` | text | yes |  |  |
| `city_code` | text | yes |  |  |
| `barangay_code` | text | yes |  |  |
| `contact_phone` | text | yes |  |  |
| `show_phone` | boolean | no | false |  |
| `current_location` | text | yes |  |  |
| `status` | text | no | 'pending' |  |
| `status_reason` | text | yes |  |  |
| `resolved_at` | timestamp with time zone | yes |  |  |
| `reviewed_by` | uuid | yes |  |  |
| `reviewed_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `age_group in ('young', 'adult', 'senior', 'unknown')`
- **Check:** `animal_type in ('dog', 'cat', 'bird', 'rabbit', 'other')`
- **Check:** `current_location in ('with_finder', 'at_shelter', 'at_vet', 'released', 'unknown')`
- **Check:** `kind in ('lost', 'found')`
- **Check:** `sex in ('male', 'female', 'unknown')`
- **Check:** `size in ('small', 'medium', 'large')`
- **Check:** `status in ('pending', 'active', 'reunited', 'closed', 'rejected')`
- **Unique:** (reference_code)
- **References:** (barangay_code) REFERENCES barangays(code)
- **References:** (city_code) REFERENCES cities(code)
- **References:** (province_code) REFERENCES provinces(code)
- **References:** (region_code) REFERENCES regions(code)
- **References:** (reporter_id) REFERENCES users(id)
- **References:** (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
- **Index** `lost_found_geog_gix`: USING gist (((geom)::geography))
- **Index** `lost_found_geom_gix`: USING gist (geom)
- **Index** `lost_found_reporter_idx`: (reporter_id)
- **Index** `lost_found_status_idx`: (status, kind, event_date DESC)
- **Index** `lost_found_text_trgm`: USING gin ((((((COALESCE(breed, ''::text) || ' '::text) || color) || ' '::text) || COALESCE(distinguishing_marks, ''::text))) gin_trgm_ops)

### lost_found_contacts

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `to_report_id` | integer | no |  |  |
| `from_report_id` | integer | yes |  |  |
| `sender_id` | uuid | no |  |  |
| `message` | text | no |  |  |
| `contact_info` | text | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **References:** (from_report_id) REFERENCES lost_found_reports(id) ON DELETE SET NULL
- **References:** (sender_id) REFERENCES users(id) ON DELETE CASCADE
- **References:** (to_report_id) REFERENCES lost_found_reports(id) ON DELETE CASCADE
- **Index** `lost_found_contacts_to_idx`: (to_report_id, created_at DESC)
- **Index** `lost_found_contacts_sender_idx`: (sender_id, created_at DESC)

## Shelter animals and adoption

### shelter_animals

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `shelter_id` | uuid | no |  |  |
| `code` | text | yes |  |  |
| `name` | text | no |  |  |
| `animal_type` | text | no |  |  |
| `breed` | text | yes |  |  |
| `sex` | text | no | 'unknown' |  |
| `age_group` | text | no | 'adult' |  |
| `estimated_birth` | date | yes |  |  |
| `size` | text | yes |  |  |
| `color` | text | yes |  |  |
| `weight_kg` | numeric(5,2) | yes |  |  |
| `intake_date` | date | no | CURRENT_DATE |  |
| `intake_type` | text | no |  |  |
| `intake_notes` | text | yes |  |  |
| `rescue_report_id` | integer | yes |  |  |
| `condition` | text | no | 'healthy' |  |
| `medical_notes` | text | yes |  |  |
| `vaccinated` | boolean | no | false |  |
| `neutered` | boolean | no | false |  |
| `dewormed` | boolean | no | false |  |
| `microchip_id` | text | yes |  |  |
| `temperament` | text | yes |  |  |
| `good_with_kids` | boolean | yes |  |  |
| `good_with_dogs` | boolean | yes |  |  |
| `good_with_cats` | boolean | yes |  |  |
| `status` | text | no | 'in_care' |  |
| `outcome_date` | date | yes |  |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `age_group in ('baby', 'young', 'adult', 'senior')`
- **Check:** `animal_type in ('dog', 'cat', 'rabbit', 'bird', 'other')`
- **Check:** `condition in ('healthy', 'minor_issues', 'under_treatment', 'critical', 'recovering', 'special_needs')`
- **Check:** `intake_type in ('stray', 'owner_surrender', 'rescue', 'transfer', 'born_in_care', 'returned')`
- **Check:** `sex in ('male', 'female', 'unknown')`
- **Check:** `size in ('small', 'medium', 'large')`
- **Check:** `status in ('in_care', 'available', 'reserved', 'adopted', 'transferred', 'returned_to_owner', 'deceased')`
- **References:** (created_by) REFERENCES users(id) ON DELETE SET NULL
- **References:** (rescue_report_id) REFERENCES rescue_reports(id) ON DELETE SET NULL
- **References:** (shelter_id) REFERENCES shelters(id) ON DELETE CASCADE
- **Index** `shelter_animals_shelter_idx`: (shelter_id, status)

### adoption_listings

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `animal_id` | integer | no |  |  |
| `shelter_id` | uuid | no |  |  |
| `headline` | text | no |  |  |
| `story` | text | no |  |  |
| `adoption_fee` | numeric(10,2) | no | 0 |  |
| `requirements` | text | yes |  |  |
| `status` | text | no | 'published' |  |
| `featured` | boolean | no | false |  |
| `published_at` | timestamp with time zone | yes |  |  |
| `closed_at` | timestamp with time zone | yes |  |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `adoption_fee >= 0`
- **Check:** `status in ('draft', 'published', 'paused', 'closed')`
- **References:** (animal_id) REFERENCES shelter_animals(id) ON DELETE CASCADE
- **References:** (created_by) REFERENCES users(id) ON DELETE SET NULL
- **References:** (shelter_id) REFERENCES shelters(id) ON DELETE CASCADE
- **Index** `adoption_listings_one_open`: unique (animal_id) WHERE (status = ANY (ARRAY['draft'::text, 'published'::text, 'paused'::text]))
- **Index** `adoption_listings_status_idx`: (status, published_at DESC)
- **Index** `adoption_listings_animal_idx`: (animal_id, created_at DESC)
- **Index** `adoption_listings_shelter_idx`: (shelter_id, status)

### adoption_applications

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `reference_code` | text | no | ((('AA-'\|\| to_char(now(), 'YY')) \|\| '-') \|\| lpad((nextval('adoption_ref_seq')), 5, '0')) |  |
| `listing_id` | integer | no |  |  |
| `animal_id` | integer | no |  |  |
| `shelter_id` | uuid | no |  |  |
| `applicant_id` | uuid | no |  |  |
| `phone` | text | no |  |  |
| `address` | text | no |  |  |
| `city_code` | text | yes |  |  |
| `home_type` | text | no |  |  |
| `home_ownership` | text | no |  |  |
| `has_yard` | boolean | no | false |  |
| `household_size` | integer | no | 1 |  |
| `has_children` | boolean | no | false |  |
| `other_pets` | text | yes |  |  |
| `pet_experience` | text | yes |  |  |
| `hours_alone` | integer | yes |  |  |
| `reason` | text | no |  |  |
| `status` | text | no | 'submitted' |  |
| `status_note` | text | yes |  |  |
| `internal_notes` | text | yes |  |  |
| `reviewed_by` | uuid | yes |  |  |
| `decided_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `home_ownership in ('own', 'rent', 'living_with_family')`
- **Check:** `home_type in ('house', 'apartment', 'condo', 'townhouse', 'other')`
- **Check:** `(hours_alone >= 0) AND (hours_alone <= 24)`
- **Check:** `(household_size >= 1) AND (household_size <= 30)`
- **Check:** `status in ('submitted', 'under_review', 'interview', 'approved', 'rejected', 'withdrawn', 'completed')`
- **Unique:** (reference_code)
- **References:** (animal_id) REFERENCES shelter_animals(id) ON DELETE CASCADE
- **References:** (applicant_id) REFERENCES users(id) ON DELETE CASCADE
- **References:** (city_code) REFERENCES cities(code)
- **References:** (listing_id) REFERENCES adoption_listings(id) ON DELETE CASCADE
- **References:** (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
- **References:** (shelter_id) REFERENCES shelters(id) ON DELETE CASCADE
- **Index** `adoption_applications_applicant_idx`: (applicant_id, created_at DESC)
- **Index** `adoption_applications_one_active`: unique (listing_id, applicant_id) WHERE (status <> ALL (ARRAY['withdrawn'::text, 'rejected'::text]))
- **Index** `adoption_applications_shelter_idx`: (shelter_id, status, created_at DESC)
- **Index** `adoption_applications_animal_idx`: (animal_id, status)

### adoptions

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `application_id` | integer | yes |  |  |
| `animal_id` | integer | no |  |  |
| `shelter_id` | uuid | no |  |  |
| `adopter_id` | uuid | yes |  |  |
| `adopter_name` | text | no |  |  |
| `adopter_phone` | text | yes |  |  |
| `adopted_on` | date | no | CURRENT_DATE |  |
| `fee_paid` | numeric(10,2) | yes |  |  |
| `notes` | text | yes |  |  |
| `recorded_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Unique:** (application_id)
- **References:** (adopter_id) REFERENCES users(id) ON DELETE SET NULL
- **References:** (animal_id) REFERENCES shelter_animals(id) ON DELETE CASCADE
- **References:** (application_id) REFERENCES adoption_applications(id) ON DELETE SET NULL
- **References:** (recorded_by) REFERENCES users(id) ON DELETE SET NULL
- **References:** (shelter_id) REFERENCES shelters(id) ON DELETE CASCADE
- **Index** `adoptions_shelter_idx`: (shelter_id, adopted_on DESC)
- **Index** `adoptions_animal_idx`: (animal_id, adopted_on DESC)

### adoption_followups

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `adoption_id` | integer | no |  |  |
| `followup_date` | date | no | CURRENT_DATE |  |
| `method` | text | no |  |  |
| `wellbeing` | text | no |  |  |
| `notes` | text | yes |  |  |
| `recorded_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `method in ('home_visit', 'phone_call', 'message', 'photo_update')`
- **Check:** `wellbeing in ('thriving', 'adjusting', 'concerns', 'returned')`
- **References:** (adoption_id) REFERENCES adoptions(id) ON DELETE CASCADE
- **References:** (recorded_by) REFERENCES users(id) ON DELETE SET NULL
- **Index** `adoption_followups_adoption_idx`: (adoption_id, followup_date DESC)

## Files (object storage metadata)

### attachments

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() |  |
| `entity_type` | text | no |  |  |
| `entity_id` | text | yes |  |  |
| `storage_key` | text | no |  |  |
| `file_name` | text | yes |  |  |
| `content_type` | text | no |  |  |
| `byte_size` | integer | no |  |  |
| `width` | integer | yes |  |  |
| `height` | integer | yes |  |  |
| `visibility` | text | no | 'public' |  |
| `uploaded_by` | uuid | yes |  |  |
| `sort_order` | integer | no | 0 |  |
| `created_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `entity_type in ('rescue_report', 'rescue_update', 'lost_found', 'shelter_animal', 'shelter', 'vet_service', 'feedback', 'user_avatar', 'site_logo')`
- **Check:** `visibility in ('public', 'restricted')`
- **Unique:** (storage_key)
- **References:** (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
- **Index** `attachments_entity_idx`: (entity_type, entity_id, sort_order)
- **Index** `attachments_orphan_idx`: (created_at) WHERE (entity_id IS NULL)
- **Index** `attachments_uploader_idx`: (uploaded_by, created_at DESC)

### stored_files

The images themselves (photos, profile photos and the site logo), so they last on hosts that erase their disk whenever they restart, such as Render's free plan, and backups hold them. Images saved on disk before this table existed are still read from `STORAGE_DIR`. Import files and email previews stay on disk. The worker removes rows no attachment points at after a day.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `key` | text | no |  | The image's `attachments.storage_key` |
| `data` | bytea | no |  | The WebP file, stored uncompressed by PostgreSQL (`STORAGE EXTERNAL`) because WebP is already compressed |
| `created_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (key)

## Notifications and announcements

### notification_events

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `key` | text | no |  |  |
| `name` | text | no |  |  |
| `description` | text | yes |  |  |
| `audience` | text | no |  |  |
| `enabled` | boolean | no | true |  |
| `title_template` | text | no |  |  |
| `body_template` | text | no |  |  |
| `updated_by` | uuid | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (key)
- **References:** (updated_by) REFERENCES users(id) ON DELETE SET NULL

### notifications

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | bigint | no | auto |  |
| `user_id` | uuid | no |  |  |
| `event_key` | text | no |  |  |
| `title` | text | no |  |  |
| `body` | text | yes |  |  |
| `link` | text | yes |  |  |
| `read_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **References:** (user_id) REFERENCES users(id) ON DELETE CASCADE
- **Index** `notifications_unread_idx`: (user_id) WHERE (read_at IS NULL)
- **Index** `notifications_user_idx`: (user_id, created_at DESC)
- **Index** `notifications_event_idx`: (event_key, created_at DESC)

### announcements

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `title` | text | no |  |  |
| `body` | text | no |  |  |
| `audience` | text | no | 'everyone' |  |
| `level` | text | no | 'info' |  |
| `starts_at` | timestamp with time zone | no | now() |  |
| `ends_at` | timestamp with time zone | yes |  |  |
| `is_published` | boolean | no | true |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `audience in ('everyone', 'client', 'rescuer', 'shelter_manager', 'admin')`
- **Check:** `level in ('info', 'warning', 'critical')`
- **References:** (created_by) REFERENCES users(id) ON DELETE SET NULL

### announcement_dismissals

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `announcement_id` | integer | no |  |  |
| `user_id` | uuid | no |  |  |
| `dismissed_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (announcement_id, user_id)
- **References:** (announcement_id) REFERENCES announcements(id) ON DELETE CASCADE
- **References:** (user_id) REFERENCES users(id) ON DELETE CASCADE

## Feedback, duplicates, audit, settings, backups

### feedback_reports

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `reference_code` | text | no | ((('FB-'\|\| to_char(now(), 'YY')) \|\| '-') \|\| lpad((nextval('feedback_ref_seq')), 5, '0')) |  |
| `user_id` | uuid | yes |  |  |
| `target_type` | text | no |  |  |
| `target_id` | text | yes |  |  |
| `target_label` | text | yes |  |  |
| `issue_type` | text | no |  |  |
| `message` | text | no |  |  |
| `suggested_correction` | text | yes |  |  |
| `status` | text | no | 'open' |  |
| `admin_response` | text | yes |  |  |
| `handled_by` | uuid | yes |  |  |
| `handled_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `issue_type in ('incorrect_information', 'outdated_listing', 'permanently_closed', 'wrong_location', 'duplicate', 'inappropriate_content', 'other')`
- **Check:** `status in ('open', 'in_review', 'resolved', 'dismissed')`
- **Check:** `target_type in ('species', 'shelter', 'vet_service', 'observation', 'general')`
- **Unique:** (reference_code)
- **References:** (handled_by) REFERENCES users(id) ON DELETE SET NULL
- **References:** (user_id) REFERENCES users(id) ON DELETE SET NULL
- **Index** `feedback_status_idx`: (status, created_at DESC)
- **Index** `feedback_target_idx`: (target_type, target_id)
- **Index** `feedback_user_idx`: (user_id, created_at DESC)

### duplicate_candidates

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `entity_type` | text | no |  |  |
| `record_a` | bigint | no |  |  |
| `record_b` | bigint | no |  |  |
| `distance_m` | real | yes |  |  |
| `days_apart` | real | yes |  |  |
| `score` | real | no |  |  |
| `reasons` | text[] | no | '{}' |  |
| `status` | text | no | 'pending' |  |
| `resolved_by` | uuid | yes |  |  |
| `resolved_at` | timestamp with time zone | yes |  |  |
| `resolution_note` | text | yes |  |  |
| `detected_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **Check:** `record_a < record_b`
- **Check:** `entity_type in ('observation', 'rescue_report')`
- **Check:** `status in ('pending', 'merged', 'dismissed')`
- **Unique:** (entity_type, record_a, record_b)
- **References:** (resolved_by) REFERENCES users(id) ON DELETE SET NULL
- **Index** `duplicate_candidates_status_idx`: (entity_type, status, score DESC)

### audit_logs

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | bigint | no | auto |  |
| `actor_id` | uuid | yes |  |  |
| `actor_label` | text | yes |  |  |
| `actor_role` | text | yes |  |  |
| `action` | text | no |  |  |
| `entity_type` | text | yes |  |  |
| `entity_id` | text | yes |  |  |
| `summary` | text | no |  |  |
| `details` | jsonb | yes |  |  |
| `ip` | inet | yes |  |  |
| `user_agent` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (id)
- **References:** (actor_id) REFERENCES users(id) ON DELETE SET NULL
- **Index** `audit_logs_action_idx`: (action)
- **Index** `audit_logs_actor_idx`: (actor_id, created_at DESC)
- **Index** `audit_logs_created_idx`: (created_at DESC)
- **Index** `audit_logs_entity_idx`: (entity_type, entity_id)

### system_settings

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `key` | text | no |  |  |
| `value` | jsonb | no |  |  |
| `updated_by` | uuid | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (key)
- **References:** (updated_by) REFERENCES users(id) ON DELETE SET NULL

### backups

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | integer | no | auto |  |
| `file_name` | text | no |  |  |
| `file_path` | text | no |  |  |
| `byte_size` | bigint | yes |  |  |
| `status` | text | no | 'running' |  |
| `error_message` | text | yes |  |  |
| `verified_at` | timestamp with time zone | yes |  |  |
| `verify_result` | jsonb | yes |  |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `finished_at` | timestamp with time zone | yes |  |  |
| `kind` | text | no | 'manual' |  |

- **Primary key:** (id)
- **Check:** `kind in ('manual', 'scheduled', 'command_line', 'pre_restore')`
- **Check:** `status in ('running', 'completed', 'failed')`
- **References:** (created_by) REFERENCES users(id) ON DELETE SET NULL

## Other

### schema_migrations

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `version` | text | no |  |  |
| `applied_at` | timestamp with time zone | no | now() |  |

- **Primary key:** (version)

## Functions

| Function | Returns |
|---|---|
| `assign_observation_areas(job integer)` | integer |
| `locate_admin_area(lng double precision, lat double precision)` | TABLE(region_code text, province_code text, city_code text, barangay_code text) |
| `notify_map_change()` | trigger |
| `refresh_species_stats()` | void |
| `set_updated_at()` | trigger |
