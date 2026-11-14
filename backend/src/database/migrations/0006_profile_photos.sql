-- Profile photos and the site logo. Both are square images cropped in the browser
-- (round crop), stored as attachments like every other upload.
ALTER TABLE attachments DROP CONSTRAINT attachments_entity_type_check;
ALTER TABLE attachments ADD CONSTRAINT attachments_entity_type_check
  CHECK (entity_type IN ('rescue_report', 'rescue_update', 'lost_found', 'shelter_animal',
                         'shelter', 'vet_service', 'feedback', 'user_avatar', 'site_logo'));

-- The account's current photo. Removing the attachment simply clears it.
ALTER TABLE users ADD COLUMN avatar_id uuid REFERENCES attachments (id) ON DELETE SET NULL;
