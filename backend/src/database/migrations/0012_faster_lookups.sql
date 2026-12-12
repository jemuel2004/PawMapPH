-- Indexes for lookups that read the whole table until now, and fewer that nothing uses.

-- Record list: latest sightings first, or by name, without sorting every record.
CREATE INDEX observations_by_date_idx ON observations (observed_on DESC NULLS LAST, id DESC) WHERE status = 'active';
CREATE INDEX observations_by_name_idx ON observations (scientific_name, id DESC) WHERE status = 'active';

-- Counting the records on the map and in lists is answered from this index alone.
DROP INDEX observations_verification_idx;
CREATE INDEX observations_verification_idx ON observations (verification_status, status);

-- A text search uses the indexes on names and localities only when every column it looks in has one.
CREATE INDEX observations_common_name_trgm ON observations USING gin (common_name gin_trgm_ops);

-- Not used by any query: repeated sightings are narrowed down by species and date first, and
-- records are sorted by number instead of creation date. Both slowed down every import.
DROP INDEX observations_geog_gix;
DROP INDEX observations_created_idx;

-- Who manages a shelter, and whose profile photo a file is.
CREATE INDEX users_shelter_idx ON users (shelter_id) WHERE shelter_id IS NOT NULL;
CREATE INDEX users_avatar_idx ON users (avatar_id) WHERE avatar_id IS NOT NULL;

-- An animal's listings, applications and adoption, a shelter's listings, and the animals it received from rescues.
CREATE INDEX adoption_listings_animal_idx ON adoption_listings (animal_id, created_at DESC);
CREATE INDEX adoption_listings_shelter_idx ON adoption_listings (shelter_id, status);
CREATE INDEX adoption_applications_animal_idx ON adoption_applications (animal_id, status);
CREATE INDEX adoptions_animal_idx ON adoptions (animal_id, adopted_on DESC);
CREATE INDEX rescue_reports_outcome_shelter_idx ON rescue_reports (outcome_shelter_id) WHERE outcome_shelter_id IS NOT NULL;

-- Daily limits per person, and someone's own corrections.
CREATE INDEX attachments_uploader_idx ON attachments (uploaded_by, created_at DESC);
CREATE INDEX lost_found_contacts_sender_idx ON lost_found_contacts (sender_id, created_at DESC);
CREATE INDEX feedback_user_idx ON feedback_reports (user_id, created_at DESC);

-- How often each kind of notification was sent lately.
CREATE INDEX notifications_event_idx ON notifications (event_key, created_at DESC);
