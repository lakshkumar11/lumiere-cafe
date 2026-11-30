import { pool } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';

const createBookingController = async (req, res) => {
  const { id: userId } = req.user;
  const { cafeId, tableIds, partySize: rawPartySize, date, slot } = req.body;
  const partySize = Number(rawPartySize);

  if (
    !cafeId ||
    !Array.isArray(tableIds) ||
    tableIds.length === 0 ||
    !partySize ||
    !date ||
    !slot
  ) {
    throw new ApiError(400, 'all fields are required');
  }

  const ids = [...new Set(tableIds)];

  // 1. Validate: tables are real, active, in this cafe and free for this date + slot
  const { rows } = await pool.query(
    `SELECT COUNT(t.id)                AS table_count,
            COALESCE(SUM(tt.seats), 0) AS total_seats,
            COALESCE(SUM(tt.price), 0) AS total_price,
            MIN(tt.seats)              AS min_seats
     FROM cafe_tables t
     JOIN table_types tt ON tt.id = t.table_type_id
     WHERE t.id = ANY($1)
       AND t.cafe_id = $2
       AND t.is_active = true
       AND NOT EXISTS (
         SELECT 1 FROM table_bookings tb
         WHERE tb.table_id = t.id
           AND tb.date = $3
           AND tb.slot = $4
           AND tb.held_by IS DISTINCT FROM $5
           AND (tb.status = 'confirmed' OR tb.expires_at > now())
       )`,
    [ids, cafeId, date, slot, userId]
  );

  const { table_count, total_seats, total_price, min_seats } = rows[0];

  if (Number(table_count) !== ids.length) {
    throw new ApiError(409, 'one or more tables are invalid or unavailable');
  }

  const seats = Number(total_seats);

  // overbooking: not enough seats
  if (seats < partySize) {
    throw new ApiError(400, 'party size is more than the seats chosen');
  }

  // underbooking: the smallest table could be removed and the party would still fit
  if (seats - Number(min_seats) >= partySize) {
    throw new ApiError(400, 'too many tables selected for this party size');
  }

  // 2. Transaction: create the booking and claim every table, all or nothing
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const {
      rows: [booking],
    } = await client.query(
      `INSERT INTO bookings (user_id, cafe_id, date, slot, party_size, amount)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [userId, cafeId, date, slot, partySize, Number(total_price)]
    );

    // claims each table; takes over expired holds or this user's own hold
    const result = await client.query(
      `INSERT INTO table_bookings (booking_id, table_id, date, slot, status)
       SELECT $1::int, unnest($2::int[]), $3::date, $4::time, 'confirmed'
       ON CONFLICT (table_id, date, slot) DO UPDATE
         SET booking_id = EXCLUDED.booking_id,
             status = 'confirmed',
             held_by = NULL,
             expires_at = NULL
         WHERE table_bookings.status = 'held'
           AND (table_bookings.held_by = $5 OR table_bookings.expires_at < now())`,
      [booking.id, ids, date, slot, userId]
    );

    // a table was skipped, so someone else got it first
    if (result.rowCount !== ids.length) {
      throw new ApiError(409, 'a table was just taken, please pick again');
    }

    await client.query('COMMIT');

    res.status(201).json({
      bookingId: booking.id,
      tables: ids,
      partySize,
      amount: Number(total_price),
    });
  } catch (err) {
    await client.query('ROLLBACK');
    // two requests inserted the same table at the same moment
    if (err.code === '23505') {
      throw new ApiError(409, 'a table was just taken, please pick again');
    }
    throw err;
  } finally {
    client.release();
  }
};

export default createBookingController;