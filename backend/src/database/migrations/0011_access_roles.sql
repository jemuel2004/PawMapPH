-- Roles and permissions that can be changed from the administration area.

-- A new kind of account: staff use the administration area with only the permissions
-- their role gives them. Administrators keep full access.
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('admin', 'staff', 'client', 'rescuer', 'shelter_manager'));

-- A named list of permissions for one kind of account. Permission names are described in
-- shared/src/permissions.ts, which ignores names it doesn't know. Administrators have no
-- row here: they hold everything, so nobody can lock themselves out.
CREATE TABLE access_roles (
  id          serial PRIMARY KEY,
  base_role   text NOT NULL CHECK (base_role IN ('staff', 'client', 'rescuer', 'shelter_manager')),
  name        citext NOT NULL UNIQUE CHECK (length(name) BETWEEN 2 AND 60),
  description text NOT NULL DEFAULT '',
  permissions text[] NOT NULL DEFAULT '{}',
  is_default  boolean NOT NULL DEFAULT false,   -- for accounts of this kind that weren't given another role
  updated_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, base_role),
  -- Staff are always given a role on purpose.
  CHECK (NOT (is_default AND base_role = 'staff'))
);
CREATE UNIQUE INDEX access_roles_default_idx ON access_roles (base_role) WHERE is_default;
CREATE TRIGGER access_roles_updated BEFORE UPDATE ON access_roles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Empty means the default role for the account's kind. The pair of columns makes sure the
-- role fits the kind of account, and a role that someone has can't be deleted.
ALTER TABLE users ADD COLUMN access_role_id integer;
ALTER TABLE users ADD CONSTRAINT users_access_role_fkey
  FOREIGN KEY (access_role_id, role) REFERENCES access_roles (id, base_role);
ALTER TABLE users ADD CONSTRAINT users_staff_access_role_check
  CHECK (role <> 'staff' OR access_role_id IS NOT NULL);
CREATE INDEX users_access_role_idx ON users (access_role_id) WHERE access_role_id IS NOT NULL;

-- The role each account really has. Administrators are not listed.
CREATE VIEW user_access AS
SELECT u.id AS user_id, r.id AS access_role_id, r.name::text AS role_name, r.permissions
  FROM users u
  JOIN access_roles r ON r.id = u.access_role_id
                      OR (u.access_role_id IS NULL AND r.is_default AND r.base_role = u.role);

-- What each kind of account could do until now.
INSERT INTO access_roles (base_role, name, description, permissions, is_default) VALUES
  ('client', 'Client', 'Reports animals, posts lost and found pets, and applies to adopt.',
   ARRAY['reporting.create', 'posts.create', 'corrections.create', 'adopting.create'], true),
  ('rescuer', 'Rescuer', 'Responds to the rescue reports assigned to them.',
   ARRAY['cases.view', 'cases.edit', 'rescue_locations.view',
         'reporting.create', 'posts.create', 'corrections.create'], true),
  ('shelter_manager', 'Shelter manager', 'Runs one shelter: its animals, listings, applications and adoptions.',
   ARRAY['shelter.edit',
         'shelter_animals.view', 'shelter_animals.create', 'shelter_animals.edit', 'shelter_animals.export',
         'shelter_listings.view', 'shelter_listings.create', 'shelter_listings.edit',
         'shelter_applications.view', 'shelter_applications.approve',
         'shelter_adoptions.view', 'shelter_adoptions.create', 'shelter_adoptions.export',
         'reporting.create', 'posts.create', 'corrections.create'], true);

-- Ready-made staff roles, one per area of work. Nobody has them until an administrator
-- gives them out, and they can be changed or deleted.
INSERT INTO access_roles (base_role, name, description, permissions) VALUES
  ('staff', 'Rescue coordinator', 'Reviews rescue reports, assigns rescuers, and looks after lost and found posts and feedback.',
   ARRAY['rescues.view', 'rescues.edit', 'rescues.approve', 'rescues.export',
         'lostfound.view', 'lostfound.approve',
         'feedback.view', 'feedback.edit',
         'reporting.create', 'posts.create', 'corrections.create']),
  ('staff', 'Directory manager', 'Keeps shelters, veterinary services and adoption listings up to date.',
   ARRAY['shelters.view', 'shelters.create', 'shelters.edit', 'shelters.approve', 'shelters.manage', 'shelters.export',
         'services.view', 'services.create', 'services.edit', 'services.approve', 'services.export',
         'adoptions.view', 'adoptions.approve', 'adoptions.export',
         'feedback.view', 'feedback.edit',
         'reporting.create', 'posts.create', 'corrections.create']),
  ('staff', 'Data manager', 'Looks after animal records, species and imported datasets.',
   ARRAY['records.view', 'records.create', 'records.edit', 'records.delete', 'records.approve', 'records.export',
         'species.view', 'species.edit', 'species.export',
         'datasets.view', 'datasets.create', 'datasets.manage',
         'analytics.view',
         'reporting.create', 'posts.create', 'corrections.create']);
