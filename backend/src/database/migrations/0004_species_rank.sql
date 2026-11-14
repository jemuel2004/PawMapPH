-- Taxa can be recorded above species level (genus, family...). Keep the rank so
-- the directory can label them honestly instead of passing a genus off as a species.
ALTER TABLE species ADD COLUMN rank text NOT NULL DEFAULT 'SPECIES';
CREATE INDEX species_rank_idx ON species (rank);
