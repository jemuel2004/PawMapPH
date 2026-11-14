-- Duplicate detection narrows by species and date first, then checks distance.
CREATE INDEX observations_species_date_idx ON observations (species_id, observed_on) WHERE status = 'active';
