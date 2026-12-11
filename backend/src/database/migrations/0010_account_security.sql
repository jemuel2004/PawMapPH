-- Account protection: sign-in cooldowns, one-time codes by email, and outgoing email.

-- Failed sign-ins, counted for an account on one network ('pair'), for the account from
-- anywhere ('account') and for one network ('ip'). locked_until is when the cooldown ends.
-- login_attempts keeps the history; this table decides (lib/auth/throttle.ts).
CREATE TABLE login_throttles (
  scope        text NOT NULL CHECK (scope IN ('pair', 'account', 'ip')),
  key          text NOT NULL,
  failures     integer NOT NULL DEFAULT 0 CHECK (failures >= 0),
  window_start timestamptz NOT NULL DEFAULT now(),
  last_failure timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  PRIMARY KEY (scope, key)
);
CREATE INDEX login_throttles_last_failure_idx ON login_throttles (last_failure);

-- Second sign-in step by email. An account can turn it on for itself; the setting
-- security.two_factor can require it from staff or from everyone.
ALTER TABLE users ADD COLUMN two_factor boolean NOT NULL DEFAULT false;
-- When the address was confirmed with an emailed code. Cleared when the address changes.
ALTER TABLE users ADD COLUMN email_verified_at timestamptz;

-- One-time codes (lib/auth/challenge.ts). Each row belongs to the browser holding the
-- matching cookie. Neither the cookie's token nor the code is stored: token_hash is the
-- token's SHA-256, and code_hash is an HMAC of the code keyed with the token, so the
-- six digits can't be worked out from the database alone.
CREATE TABLE auth_challenges (
  id              bigserial PRIMARY KEY,
  user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose         text NOT NULL CHECK (purpose IN ('login', 'two_factor', 'email_change')),
  token_hash      text NOT NULL UNIQUE,
  code_hash       text NOT NULL,
  previous_hashes text[] NOT NULL DEFAULT '{}',   -- codes a newer one replaced, to explain "that's an earlier code"
  email           citext NOT NULL,                -- where the codes go (the new address for an email change)
  attempts        smallint NOT NULL DEFAULT 0,    -- wrong tries with the current code
  sends           smallint NOT NULL DEFAULT 1,
  last_sent_at    timestamptz NOT NULL DEFAULT now(),
  code_expires_at timestamptz NOT NULL,
  expires_at      timestamptz NOT NULL,           -- after this, start again (no new codes)
  consumed_at     timestamptz,                    -- used successfully, once
  closed_at       timestamptz,                    -- replaced by a newer one, or too many wrong tries
  next_path       text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_challenges_user_idx ON auth_challenges (user_id, purpose, created_at DESC);
CREATE INDEX auth_challenges_expires_idx ON auth_challenges (expires_at);

-- Email waiting to be sent by the worker (lib/email/outbox.ts). dedupe_key makes sure one
-- event sends one email, e.g. one alert per sign-in. One-time codes are never written here.
CREATE TABLE email_outbox (
  id         bigserial PRIMARY KEY,
  dedupe_key text UNIQUE,
  kind       text NOT NULL,
  user_id    uuid REFERENCES users (id) ON DELETE CASCADE,
  to_address citext NOT NULL,
  subject    text NOT NULL,
  body_text  text NOT NULL,
  body_html  text NOT NULL,
  status     text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed')),
  attempts   smallint NOT NULL DEFAULT 0,
  send_after timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at    timestamptz
);
CREATE INDEX email_outbox_pick_idx ON email_outbox (send_after) WHERE status IN ('queued', 'sending');
CREATE INDEX email_outbox_created_idx ON email_outbox (created_at);

-- Expired sessions are cleared every hour by the worker.
CREATE INDEX sessions_expires_idx ON sessions (expires_at);
