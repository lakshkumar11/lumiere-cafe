-- Repeatable demo data for the reservation form.
-- Run after schema.sql has created the tables.
BEGIN;

-- The sample branch is required because table types, tables, and schedule rows
-- all belong to a cafe.
INSERT INTO cafes (name, city, timezone)
SELECT 'Lumière Café - Demo Branch', 'Mumbai', 'Asia/Kolkata'
WHERE NOT EXISTS (
  SELECT 1
  FROM cafes
  WHERE name = 'Lumière Café - Demo Branch'
    AND city = 'Mumbai'
);

-- Add three table sizes with sample reservation prices (in rupees).
WITH sample_cafe AS (
  SELECT id
  FROM cafes
  WHERE name = 'Lumière Café - Demo Branch'
    AND city = 'Mumbai'
  ORDER BY id
  LIMIT 1
), sample_types (seats, price) AS (
  VALUES (2, 500), (4, 900), (6, 1300)
)
INSERT INTO table_types (cafe_id, seats, price)
SELECT sample_cafe.id, sample_types.seats, sample_types.price
FROM sample_cafe
CROSS JOIN sample_types
ON CONFLICT (cafe_id, seats) DO NOTHING;

-- Add eight tables with seating capacity and simple floor-map positions.
WITH sample_cafe AS (
  SELECT id
  FROM cafes
  WHERE name = 'Lumière Café - Demo Branch'
    AND city = 'Mumbai'
  ORDER BY id
  LIMIT 1
), sample_tables (label, seats, pos_x, pos_y) AS (
  VALUES
    ('A1', 2, 18, 24),
    ('A2', 2, 50, 24),
    ('A3', 2, 82, 24),
    ('A4', 2, 18, 60),
    ('B1', 4, 50, 60),
    ('B2', 4, 82, 60),
    ('C1', 6, 32, 84),
    ('C2', 6, 68, 84)
)
INSERT INTO cafe_tables (cafe_id, table_type_id, label, pos_x, pos_y)
SELECT sample_cafe.id, table_types.id, sample_tables.label,
       sample_tables.pos_x, sample_tables.pos_y
FROM sample_cafe
JOIN table_types
  ON table_types.cafe_id = sample_cafe.id
CROSS JOIN sample_tables
WHERE table_types.seats = sample_tables.seats
ON CONFLICT (cafe_id, label) DO NOTHING;

-- Add five booking times each day for the next 14 days.
-- The dates are calculated in the cafe's timezone so they stay in the future
-- whenever this seed file is run.
WITH sample_cafe AS (
  SELECT id
  FROM cafes
  WHERE name = 'Lumière Café - Demo Branch'
    AND city = 'Mumbai'
  ORDER BY id
  LIMIT 1
), days AS (
  SELECT generate_series(1, 14) AS day_offset
), slots (slot) AS (
  VALUES
    ('10:00'::time),
    ('12:30'::time),
    ('15:00'::time),
    ('18:00'::time),
    ('20:00'::time)
)
INSERT INTO schedule (cafe_id, service_date, slot, is_open)
SELECT sample_cafe.id,
       (now() AT TIME ZONE 'Asia/Kolkata')::date + days.day_offset,
       slots.slot,
       true
FROM sample_cafe
CROSS JOIN days
CROSS JOIN slots
ON CONFLICT (cafe_id, service_date, slot) DO NOTHING;

COMMIT;
