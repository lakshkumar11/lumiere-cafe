import { pool } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { createOrder } from '../utils/gateway.js';
import { hash } from '../utils/hash.js';
import {
  claimIdempotency,
  completeIdempotency,
  getIdempotencyKey,
  setIdempotencyBooking,
} from '../utils/idempotency.js';

const OPERATION = 'booking.create.v1';

const createBookingController = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const key = getIdempotencyKey(req);
  const { cafeId: rawCafeId, date, slot, partySize: rawPartySize, tableIds } = req.body;
  const cafeId = Number(rawCafeId);
  const size = Number(rawPartySize);
  const ids = Array.isArray(tableIds)
    ? [...new Set(tableIds.map(Number))].sort((a, b) => a - b)
    : [];

  if (
    !Number.isInteger(cafeId) || cafeId < 1 ||
    !Number.isInteger(size) || size < 1 || size > 40 ||
    ids.length === 0 || ids.some((id) => !Number.isInteger(id) || id < 1) ||
    typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    typeof slot !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot)
  ) {
    throw new ApiError(400, 'Invalid booking details.');
  }

  const details = { cafeId, date, slot, partySize: size, tableIds: ids };
  const requestHash = hash({ operation: OPERATION, userId, ...details });
  const client = await pool.connect();
  let booking;
  let amount;
  let holdExpiresAt = null;

  try {
    await client.query('BEGIN');
    const claim = await claimIdempotency(client, {
      userId,
      key,
      operation: OPERATION,
      requestHash,
    });

    if (claim.kind === 'replay') {
      await client.query('COMMIT');
      return res.status(claim.status).json(claim.body);
    }

    const { rows: [when] } = await client.query(
      `SELECT ($1::date + $2::time) > (now() AT TIME ZONE 'Asia/Kolkata') AS is_future`,
      [date, slot]
    );
    if (!when.is_future) throw new ApiError(400, 'Pick a future date and time.');

    // The server calculates the price and checks the selected tables.
    const { rows: [tableSummary] } = await client.query(
      `SELECT count(*)::int AS found,
              COALESCE(SUM(tt.price), 0)::int AS price,
              COALESCE(SUM(tt.seats), 0)::int AS seats
       FROM cafe_tables ct
       JOIN table_types tt ON tt.id = ct.table_type_id
       WHERE ct.id = ANY($1::int[]) AND ct.cafe_id = $2 AND ct.is_active = true`,
      [ids, cafeId]
    );
    if (tableSummary.found !== ids.length) {
      throw new ApiError(400, 'The selected tables are not available at this café.');
    }
    if (tableSummary.seats < size) {
      throw new ApiError(400, 'The selected tables do not have enough seats.');
    }
    if (tableSummary.seats - size >= 2) {
      throw new ApiError(400, 'Choose tables with fewer extra seats.');
    }
    amount = tableSummary.price;

    ({ rows: [booking] } = await client.query(
      `INSERT INTO bookings (user_id, cafe_id, date, slot, party_size, amount, table_count, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
       RETURNING id`,
      [userId, cafeId, date, slot, size, amount, ids.length]
    ));
    await setIdempotencyBooking(client, { userId, key, bookingId: booking.id });

    // Keep the selected tables recorded after temporary hold rows expire.
    await client.query(
      `INSERT INTO booking_tables (booking_id, table_id)
       SELECT $1::int, unnest($2::int[])`,
      [booking.id, ids]
    );

    // The unique table/date/time row is the database guard against two people
    // taking the same table at once.
    const held = await client.query(
      `INSERT INTO table_bookings (booking_id, table_id, date, slot, status, held_by, expires_at)
       SELECT $1::int, unnest($2::int[]), $3::date, $4::time,
              'held', $5::int, now() + interval '10 minutes'
       ON CONFLICT (table_id, date, slot) DO UPDATE
         SET booking_id = EXCLUDED.booking_id,
             status = 'held',
             held_by = EXCLUDED.held_by,
             expires_at = EXCLUDED.expires_at
         WHERE table_bookings.status = 'held'
           AND (table_bookings.booking_id = EXCLUDED.booking_id OR table_bookings.expires_at < now())
       RETURNING expires_at`,
      [booking.id, ids, date, slot, userId]
    );
    if (held.rowCount !== ids.length) {
      throw new ApiError(409, 'A selected table was just taken. Please choose again.');
    }
    holdExpiresAt = held.rows[0].expires_at;

    if (amount === 0) {
      await client.query(
        `UPDATE table_bookings
         SET status = 'confirmed', held_by = NULL, expires_at = NULL
         WHERE booking_id = $1`,
        [booking.id]
      );
      await client.query(`UPDATE bookings SET status = 'confirmed' WHERE id = $1`, [booking.id]);
      holdExpiresAt = null;

      const responseBody = {
        bookingId: booking.id,
        tables: ids,
        partySize: size,
        amount,
        holdExpiresAt,
        orderId: null,
        keyId: process.env.RAZORPAY_KEY_ID,
      };
      await completeIdempotency(client, {
        userId,
        key,
        bookingId: booking.id,
        responseStatus: 201,
        responseBody,
      });
      await client.query('COMMIT');
      return res.status(201).json(responseBody);
    }

    // This commits the table hold and the in-progress idempotency record.
    // Razorpay is called after releasing the database connection.
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      throw new ApiError(409, 'A selected table was just taken. Please choose again.');
    }
    if (err.code === '22008' || err.code === '22007') {
      throw new ApiError(400, 'The booking date or time is invalid.');
    }
    throw err;
  } finally {
    client.release();
  }

  let orderId;
  try {
    orderId = await createOrder({ bookingId: booking.id, amountRupees: amount });
  } catch (err) {
    console.error('createOrder failed:', err);
    const failureBody = {
      success: false,
      code: 'PAYMENT_ORDER_FAILED',
      message: 'Payment setup failed. Please try booking again.',
    };
    const failureClient = await pool.connect();
    try {
      await failureClient.query('BEGIN');
      await failureClient.query(`DELETE FROM table_bookings WHERE booking_id = $1`, [booking.id]);
      await failureClient.query(
        `UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE id = $1`,
        [booking.id]
      );
      await completeIdempotency(failureClient, {
        userId,
        key,
        bookingId: booking.id,
        responseStatus: 502,
        responseBody: failureBody,
      });
      await failureClient.query('COMMIT');
    } catch (compensationError) {
      await failureClient.query('ROLLBACK');
      throw compensationError;
    } finally {
      failureClient.release();
    }
    return res.status(502).json(failureBody);
  }

  const responseBody = {
    bookingId: booking.id,
    tables: ids,
    partySize: size,
    amount,
    holdExpiresAt,
    orderId,
    keyId: process.env.RAZORPAY_KEY_ID,
  };
  const finalizeClient = await pool.connect();
  try {
    await finalizeClient.query('BEGIN');
    const savedOrder = await finalizeClient.query(
      `UPDATE bookings SET razorpay_order_id = $1 WHERE id = $2 AND status = 'pending'`,
      [orderId, booking.id]
    );
    if (savedOrder.rowCount !== 1) throw new Error('Booking disappeared before payment setup finished.');
    await completeIdempotency(finalizeClient, {
      userId,
      key,
      bookingId: booking.id,
      responseStatus: 201,
      responseBody,
    });
    await finalizeClient.query('COMMIT');
  } catch (err) {
    await finalizeClient.query('ROLLBACK');
    throw err;
  } finally {
    finalizeClient.release();
  }

  return res.status(201).json(responseBody);
});

export default createBookingController;
