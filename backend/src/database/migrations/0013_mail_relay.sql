-- Mail jobs the API hands to the website, for hosts that block the ports mail servers listen on
-- (Render's free plan blocks 25, 465 and 587, and Gmail listens on nothing else). The API sends the
-- website a random ticket; the website trades it here, once, for the job. Only the ticket's hash is kept.
CREATE TABLE mail_relay_tickets (
  token_hash bytea PRIMARY KEY,
  job        jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
