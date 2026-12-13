-- Images (photos, profile photos and the site logo) are kept here instead of on the API's disk, so they last
-- on hosts that erase the disk whenever they restart, such as Render's free plan, and every backup holds them.
-- `key` is the image's attachments.storage_key. Images saved on disk before this table existed are still
-- read from there.
CREATE TABLE stored_files (
  key        text PRIMARY KEY,
  data       bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- WebP is already compressed, so PostgreSQL stores it as it is instead of trying to compress it again.
ALTER TABLE stored_files ALTER COLUMN data SET STORAGE EXTERNAL;
