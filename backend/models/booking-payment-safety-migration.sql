-- Apply once to an existing database. This preserves existing application data.
BEGIN;

CREATE TABLE IF NOT EXISTS booking_tables (
  booking_id INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  table_id INT NOT NULL REFERENCES cafe_tables(id),
  PRIMARY KEY (booking_id, table_id)
);

-- Backfill the durable table selection for rows that still exist.
INSERT INTO booking_tables (booking_id, table_id)
SELECT booking_id, table_id
FROM table_bookings
WHERE booking_id IS NOT NULL
ON CONFLICT DO NOTHING;

ALTER TABLE refunds DROP CONSTRAINT IF EXISTS refunds_status_check;
ALTER TABLE refunds
  ADD CONSTRAINT refunds_status_check
  CHECK (status IN ('pending', 'processing', 'gateway_pending', 'processed', 'failed', 'needs_review'));

ALTER TABLE webhook_events
  ADD COLUMN IF NOT EXISTS event_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS processing_status TEXT NOT NULL DEFAULT 'processed',
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;

ALTER TABLE webhook_events
  ALTER COLUMN processing_status SET DEFAULT 'received';

ALTER TABLE webhook_events DROP CONSTRAINT IF EXISTS webhook_events_processing_status_check;
ALTER TABLE webhook_events
  ADD CONSTRAINT webhook_events_processing_status_check
  CHECK (processing_status IN ('received', 'processed', 'needs_review'));

CREATE INDEX IF NOT EXISTS booking_tables_table_id_idx ON booking_tables (table_id);
CREATE INDEX IF NOT EXISTS webhook_events_needs_review_idx
  ON webhook_events (processing_status) WHERE processing_status = 'needs_review';

COMMIT;
