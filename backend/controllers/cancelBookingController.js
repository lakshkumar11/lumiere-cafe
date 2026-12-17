import { pool } from '../config/db.js';
import asyncHandler from '../utils/asyncHandler.js';
import { processRefund } from '../utils/refundService.js';
import { hash } from '../utils/hash.js';
import {
  claimIdempotency,
  completeIdempotency,
  getIdempotencyKey,
} from '../utils/idempotency.js';

const OPERATION = 'booking.cancel.v1';

const calcRefund = (amount, hoursLeft) => {
  if (hoursLeft >= 24) return amount;
  if (hoursLeft >= 2) return Math.floor(amount * 0.5);
  return 0;
};

export const cancelBooking = asyncHandler(async (req, res) => {
  const bookingId = Number(req.params.bookingId);
  const userId = req.user.id;
  const key = getIdempotencyKey(req);

  if (!Number.isInteger(bookingId) || bookingId < 1) {
    return res.status(400).json({ message: 'Invalid booking id.' });
  }

  const requestHash = hash({ operation: OPERATION, userId, bookingId });
  const client = await pool.connect();
  let refundId = null;
  let responseBody;
  let responseStatus;
  let shouldStartRefund = false;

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

    const { rows: [booking] } = await client.query(
      `SELECT id, status, amount, payment_id,
              EXTRACT(EPOCH FROM ((date + slot) - (NOW() AT TIME ZONE 'Asia/Kolkata'))) / 3600 AS hours_left,
              (date + slot) > (NOW() AT TIME ZONE 'Asia/Kolkata') AS is_future
       FROM bookings
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [bookingId, userId]
    );

    if (!booking) {
      responseStatus = 404;
      responseBody = { message: 'Booking not found.' };
    } else if (booking.status === 'cancelled') {
      const { rows: [refund] } = await client.query(
        `SELECT amount, status FROM refunds WHERE booking_id = $1`,
        [booking.id]
      );
      responseStatus = 200;
      responseBody = {
        message: 'Booking already cancelled.',
        refund: refund
          ? { amount: refund.amount, status: refund.status }
          : { amount: 0, status: 'none' },
      };
    } else if (booking.status !== 'confirmed' || !booking.is_future) {
      responseStatus = 409;
      responseBody = { message: 'Only future confirmed bookings can be cancelled.' };
    } else {
      await client.query(
        `UPDATE bookings SET status = 'cancelled', cancelled_at = NOW() WHERE id = $1`,
        [booking.id]
      );
      await client.query(`DELETE FROM table_bookings WHERE booking_id = $1`, [booking.id]);

      const refundAmount = booking.payment_id
        ? calcRefund(Number(booking.amount), Number(booking.hours_left))
        : 0;
      if (refundAmount > 0) {
        const { rows: [refund] } = await client.query(
          `INSERT INTO refunds (booking_id, payment_id, amount)
           VALUES ($1, $2, $3)
           RETURNING id`,
          [booking.id, booking.payment_id, refundAmount]
        );
        refundId = refund.id;
        shouldStartRefund = true;
      }

      responseStatus = 200;
      responseBody = {
        message: 'Booking cancelled.',
        refund: refundId
          ? { amount: refundAmount, status: 'processing' }
          : { amount: 0, status: 'none' },
      };
    }

    await completeIdempotency(client, {
      userId,
      key,
      bookingId,
      responseStatus,
      responseBody,
    });
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  res.status(responseStatus).json(responseBody);

  // Refunds are sent to the payment provider only after the cancellation and
  // its saved response have committed successfully.
  if (shouldStartRefund) {
    processRefund(refundId).catch((err) => console.error('processRefund:', err.message));
  }
});
