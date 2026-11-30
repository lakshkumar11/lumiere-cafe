-- db/schema.sql
-- DEV ONLY: the DROP line deletes these tables and all their data.
DROP TABLE IF EXISTS refunds, table_bookings, bookings, cafe_tables, table_types, users, cafes CASCADE;

CREATE TABLE cafes (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL
);

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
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
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  payment_id TEXT UNIQUE,                    -- null when amount = 0; UNIQUE stops duplicate webhook bookings
  cancelled_at TIMESTAMPTZ,
  CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL))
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
  booking_id INT NOT NULL UNIQUE REFERENCES bookings(id),
  payment_id TEXT NOT NULL,
  amount INT NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'processed', 'failed')),
  attempts INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- indexes for foreign keys and the cleanup job
CREATE INDEX ON bookings (user_id);
CREATE INDEX ON bookings (cafe_id, date, slot);
CREATE INDEX ON table_bookings (booking_id);
CREATE INDEX ON table_bookings (expires_at) WHERE status = 'held';
CREATE INDEX ON cafe_tables (table_type_id);