import { pool } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { createOrder } from '../utils/gateway.js';

const createBookingController = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const { cafeId, date, slot, partySize, tableIds } = req.body;

  // 1. validate input
  const ids = Array.isArray(tableIds) ? [...new Set(tableIds.map(Number))] : [];
  const size = Number(partySize);
  if (
    !Number.isInteger(Number(cafeId)) ||
    !Number.isInteger(size) || size < 1 || size > 40 ||
    ids.length === 0 || ids.some((n) => !Number.isInteger(n)) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot)
  ) {
    throw new ApiError(400, 'invalid booking details');
  }

  const client = await pool.connect();
  let booking, amount;
  let holdExpiresAt = null;

  try {
    await client.query('BEGIN');

    const { rows: [when] } = await client.query(
      `SELECT ($1::date + $2::time) > (now() AT TIME ZONE 'Asia/Kolkata') AS is_future`,
      [date, slot]
    );
    if (!when.is_future) throw new ApiError(400, 'pick a future date and slot');

    // 2. server decides price and checks the tables
    const { rows: [t] } = await client.query(
      `SELECT count(*)::int AS found,
              COALESCE(SUM(tt.price), 0)::int AS price,
              COALESCE(SUM(tt.seats), 0)::int AS seats
       FROM cafe_tables ct

       JOIN table_types tt ON tt.id = ct.table_type_id
       WHERE ct.id = ANY($1::int[]) AND ct.cafe_id = $2 AND ct.is_active = true`,
      [ids, cafeId]
    );
    if (t.found !== ids.length) throw new ApiError(400, 'invalid tables for this cafe');
    if (t.seats < size) throw new ApiError(400, 'selected tables are too small for the party');
    if (t.seats - size >= 2) {
      throw new ApiError(400, 'selected tables have too many seats for the party');
    }
    amount = t.price;

    // 3. create the booking
    ({ rows: [booking] } = await client.query(
      `INSERT INTO bookings (user_id, cafe_id, date, slot, party_size, amount, table_count, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
       RETURNING id`,
      [userId, cafeId, date, slot, size, amount, ids.length]
    ));

    // Preserve the original selection after temporary occupancy rows expire.
    await client.query(
      `INSERT INTO booking_tables (booking_id, table_id)
       SELECT $1::int, unnest($2::int[])`,
      [booking.id, ids]
    );

    // 4. hold the tables for 10 minutes
    const result = await client.query(
      `INSERT INTO table_bookings (booking_id, table_id, date, slot, status, held_by, expires_at)
       SELECT $1::int, unnest($2::int[]), $3::date, $4::time,
              'held', $5::int, now() + interval '10 minutes'
       ON CONFLICT (table_id, date, slot) DO UPDATE
         SET booking_id = EXCLUDED.booking_id,
             status     = 'held',
             held_by    = EXCLUDED.held_by,
             expires_at = EXCLUDED.expires_at
         WHERE table_bookings.status = 'held'
           AND (table_bookings.booking_id = EXCLUDED.booking_id OR table_bookings.expires_at < now())
       RETURNING expires_at`,
      [booking.id, ids, date, slot, userId]
    );
    if (result.rowCount !== ids.length) {
      throw new ApiError(409, 'a table was just taken, please pick again');
    }
    holdExpiresAt = result.rows[0].expires_at;

    // free booking: confirm now, no Razorpay
    if (amount === 0) {
      await client.query(
        `UPDATE table_bookings SET status = 'confirmed', held_by = NULL, expires_at = NULL
         WHERE booking_id = $1`,
        [booking.id]
      );
      await client.query(`UPDATE bookings SET status = 'confirmed' WHERE id = $1`, [booking.id]);
      holdExpiresAt = null;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') throw new ApiError(409, 'a table was just taken, please pick again');
    if (err.code === '22008') throw new ApiError(400, 'invalid date');
    throw err;
  } finally {
    client.release();
  }

  // 5. create the Razorpay order (outside the transaction)
  let orderId = null;
  if (amount > 0) {
    try {
      orderId = await createOrder({ bookingId: booking.id, amountRupees: amount });
      await pool.query(`UPDATE bookings SET razorpay_order_id = $1 WHERE id = $2`, [orderId, booking.id]);
    } catch (err) {
      console.error('createOrder failed:', err);
      await pool.query(`DELETE FROM table_bookings WHERE booking_id = $1`, [booking.id]);
      await pool.query(`UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [booking.id]);
      throw new ApiError(502, 'payment service is unavailable, please try again');
    }
  }

  res.status(201).json({
    bookingId: booking.id,
    tables: ids,
    partySize: size,
    amount,
    holdExpiresAt,
    orderId,
    keyId: process.env.RAZORPAY_KEY_ID,
  });
});

export default createBookingController;
