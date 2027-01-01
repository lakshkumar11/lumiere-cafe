-- db/schema.sql
-- DEV ONLY: the DROP lines delete these tables and all their data.
DROP TABLE IF EXISTS rag_chunks, rag_documents CASCADE;
DROP TABLE IF EXISTS webhook_events, idempotency_requests, refunds, table_bookings, booking_tables, bookings, schedule, cafe_tables, table_types, users, cafes CASCADE;

CREATE TABLE cafes (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  layout JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_verified BOOLEAN NOT NULL DEFAULT false,
  email_verification_token TEXT,
  email_verification_token_expiry TIMESTAMPTZ,
  refresh_token_hash TEXT,
  refresh_token_expiry TIMESTAMPTZ              -- CHANGED: removed the stray ";" that broke this statement
);

CREATE TABLE table_types (
  id SERIAL PRIMARY KEY,
  cafe_id INT NOT NULL REFERENCES cafes(id) ON DELETE CASCADE,
  seats INT NOT NULL CHECK (seats > 0),
  price INT NOT NULL CHECK (price >= 0),
  UNIQUE (cafe_id, seats),
  UNIQUE (id, cafe_id)                       -- needed for the composite FK below
);

CREATE TABLE cafe_tables (
  id SERIAL PRIMARY KEY,
  cafe_id INT NOT NULL REFERENCES cafes(id) ON DELETE CASCADE,
  table_type_id INT NOT NULL,
  label TEXT NOT NULL,
  pos_x INT NOT NULL CHECK (pos_x BETWEEN 0 AND 100),  -- % from the left
  pos_y INT NOT NULL CHECK (pos_y BETWEEN 0 AND 100),  -- % from the top
  is_active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (cafe_id, label),
  FOREIGN KEY (table_type_id, cafe_id)       -- a table can only use its own cafe's table type
    REFERENCES table_types (id, cafe_id)
);

CREATE TABLE bookings (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id),
  cafe_id INT NOT NULL REFERENCES cafes(id),
  date DATE NOT NULL,
  slot TIME NOT NULL,
  party_size INT NOT NULL CHECK (party_size BETWEEN 1 AND 40),
  amount INT NOT NULL CHECK (amount >= 0),
  -- CHANGED: 'pending' = tables held, waiting for payment. Default is now 'pending' so a forgotten
  -- status can never confirm an unpaid booking.
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  payment_id TEXT UNIQUE,                    -- null when amount = 0; UNIQUE stops duplicate webhook bookings
  razorpay_order_id TEXT UNIQUE,  
  -- schema.sql, inside bookings
  table_count INT NOT NULL CHECK (table_count > 0),           -- NEW: one Razorpay order per booking
  cancelled_at TIMESTAMPTZ,
  CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL))
);

-- Keep the customer's table selection even after an expired occupancy hold is deleted.
CREATE TABLE booking_tables (
  booking_id INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  table_id INT NOT NULL REFERENCES cafe_tables(id),
  PRIMARY KEY (booking_id, table_id)
);

-- one row = "this table is taken at this date and slot"
CREATE TABLE table_bookings (
  booking_id INT REFERENCES bookings(id) ON DELETE CASCADE,   -- empty while it's only a hold
  table_id INT NOT NULL REFERENCES cafe_tables(id),
  date DATE NOT NULL,
  slot TIME NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('held', 'confirmed')),
  held_by INT REFERENCES users(id),                           -- who is holding it
  expires_at TIMESTAMPTZ,                                     -- when the hold runs out
  UNIQUE (table_id, date, slot),                              -- the one line that prevents double booking
  CHECK (status = 'held' OR booking_id IS NOT NULL),          -- a confirmed row must belong to a booking
  CHECK (status <> 'held' OR (held_by IS NOT NULL AND expires_at IS NOT NULL))  -- a hold must have an owner and an expiry
);

CREATE TABLE refunds (
  id SERIAL PRIMARY KEY,
  booking_id INT NOT NULL UNIQUE REFERENCES bookings(id),     -- one refund per booking
  payment_id TEXT NOT NULL,
  amount INT NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'gateway_pending', 'processed', 'failed', 'needs_review')),
  attempts INT NOT NULL DEFAULT 0,
  gateway_refund_id TEXT,                                     -- NEW: Razorpay's refund id once accepted
  last_error TEXT,                                            -- NEW: why the last attempt failed
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),              -- NEW
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE menu (
  id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cafe_id INT NOT NULL REFERENCES cafes(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('small plates', 'main course', 'bowls', 'beverages', 'desserts', 'sides')),
  item_price INT NOT NULL CHECK (item_price > 0) DEFAULT 0,
  item_description TEXT NOT NULL DEFAULT '',
  item_image TEXT NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(cafe_id, item_name)
);

CREATE INDEX idx_menu_items_cafe_category ON menu(cafe_id, category);

-- NEW: keeps refunds.updated_at correct on every update (the retry job's backoff depends on it)
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_refunds_updated_at
  BEFORE UPDATE ON refunds
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Persist event IDs for deduplication and exceptions that need manual review.
CREATE TABLE webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  event_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  processing_status TEXT NOT NULL DEFAULT 'received'
    CHECK (processing_status IN ('received', 'processed', 'needs_review')),
  last_error TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);

CREATE TABLE schedule (
  id SERIAL PRIMARY KEY,
  cafe_id INT NOT NULL REFERENCES cafes(id) ON DELETE CASCADE,
  service_date DATE NOT NULL,
  slot TIME NOT NULL,
  is_open BOOLEAN NOT NULL DEFAULT true,

  UNIQUE (cafe_id, service_date, slot)
);

CREATE TABLE idempotency_requests (
    user_id INT NOT NULL REFERENCES users(id),
    idempotency_key UUID NOT NULL,
    request_hash TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('processing', 'completed')),
    booking_id INT REFERENCES bookings(id),
    response_status INT,
    response_body JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    operation TEXT NOT NULL,
    PRIMARY KEY (user_id, idempotency_key)
);

-- indexes for foreign keys and the cleanup job
CREATE INDEX ON bookings (user_id);
CREATE INDEX ON bookings (cafe_id, date, slot);
CREATE INDEX ON bookings (created_at) WHERE status = 'pending';
CREATE INDEX ON booking_tables (table_id);
CREATE INDEX ON table_bookings (booking_id);
CREATE INDEX ON table_bookings (expires_at) WHERE status = 'held';
CREATE INDEX ON cafe_tables (table_type_id);
CREATE INDEX ON refunds (updated_at) WHERE status <> 'processed';          -- NEW: retry job scans only unfinished refunds
CREATE INDEX ON webhook_events (received_at);                              -- NEW: lets a cleanup job prune old rows
CREATE INDEX ON webhook_events (processing_status) WHERE processing_status = 'needs_review';


-- Sample development data for the Lumière reservation form.
-- db:reset recreates the tables above, then inserts this demo branch and its slots.
INSERT INTO cafes (name, city, timezone)
VALUES ('Lumière Café - Demo Branch', 'Mumbai', 'Asia/Kolkata');

-- Sample prices are in rupees.
INSERT INTO table_types (cafe_id, seats, price)
SELECT cafe.id, sample_type.seats, sample_type.price
FROM cafes AS cafe
CROSS JOIN (VALUES (2, 500), (4, 900), (6, 1300)) AS sample_type(seats, price)
WHERE cafe.name = 'Lumière Café - Demo Branch'
  AND cafe.city = 'Mumbai';

-- Eight sample tables with floor-map positions from 0 to 100 percent.
INSERT INTO cafe_tables (cafe_id, table_type_id, label, pos_x, pos_y)
SELECT cafe.id, table_type.id, sample_table.label, sample_table.pos_x, sample_table.pos_y
FROM cafes AS cafe
JOIN table_types AS table_type
  ON table_type.cafe_id = cafe.id
CROSS JOIN (VALUES
  ('A1', 2, 18, 24),
  ('A2', 2, 50, 24),
  ('A3', 2, 82, 24),
  ('A4', 2, 18, 60),
  ('B1', 4, 50, 60),
  ('B2', 4, 82, 60),
  ('C1', 6, 32, 84),
  ('C2', 6, 68, 84)
) AS sample_table(label, seats, pos_x, pos_y)
WHERE cafe.name = 'Lumière Café - Demo Branch'
  AND cafe.city = 'Mumbai'
  AND table_type.seats = sample_table.seats;

-- Five booking times each day for the next 14 days.
-- The dates use the cafe's timezone and remain in the future when the schema is reset.
INSERT INTO schedule (cafe_id, service_date, slot, is_open)
SELECT cafe.id,
       (now() AT TIME ZONE 'Asia/Kolkata')::date + day.day_offset,
       slot.time,
       true
FROM cafes AS cafe
CROSS JOIN generate_series(1, 14) AS day(day_offset)
CROSS JOIN (VALUES
  ('10:00'::time),
  ('12:30'::time),
  ('15:00'::time),
  ('18:00'::time),
  ('20:00'::time)
) AS slot(time)
WHERE cafe.name = 'Lumière Café - Demo Branch'
  AND cafe.city = 'Mumbai';



