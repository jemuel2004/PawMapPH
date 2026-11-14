-- Merged duplicates point at their original through duplicate_of. Without an index,
-- every deleted or re-keyed record made PostgreSQL scan the whole table to check
-- nothing still pointed at it.
CREATE INDEX observations_duplicate_of_idx ON observations (duplicate_of) WHERE duplicate_of IS NOT NULL;
