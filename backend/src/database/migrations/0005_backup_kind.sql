-- Where a backup came from, so the admin can tell scheduled, manual and
-- command-line backups apart (created_by alone can't: the CLI has no user).
ALTER TABLE backups ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'manual'
  CHECK (kind IN ('manual', 'scheduled', 'command_line', 'pre_restore'));
UPDATE backups SET kind = 'command_line' WHERE created_by IS NULL AND kind = 'manual';
