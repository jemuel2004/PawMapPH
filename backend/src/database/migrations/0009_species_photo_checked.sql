-- When the photo search (lib/enrich.ts) last looked for a species' photo, so the job
-- doesn't ask the photo sources again about species they had nothing for until 90 days later.
ALTER TABLE species ADD COLUMN photo_checked_at timestamptz;
