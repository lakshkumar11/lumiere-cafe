-- Additive migration: creates the idempotency table without dropping existing data.
CREATE TABLE IF NOT EXISTS idempotency_requests (
  user_id INT NOT NULL REFERENCES users(id),
  idempotency_key UUID NOT NULL,
  operation TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('processing', 'completed')),
  booking_id INT REFERENCES bookings(id),
  response_status INT,
  response_body JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, idempotency_key)
);

-- Older versions of this table may not have recorded which operation used a key.
-- Mark those rows so they cannot be mistaken for create or cancel requests.
ALTER TABLE idempotency_requests ADD COLUMN IF NOT EXISTS operation TEXT;
UPDATE idempotency_requests SET operation = 'legacy.unknown' WHERE operation IS NULL;
ALTER TABLE idempotency_requests ALTER COLUMN operation SET NOT NULL;

CREATE INDEX IF NOT EXISTS idempotency_requests_created_at_idx
  ON idempotency_requests (created_at);
