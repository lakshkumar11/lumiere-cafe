import { pool } from "../config/db.js";
import { processRefund } from "../utils/refundService.js";

const calcRefund = (amount, hoursLeft) => {
  if (hoursLeft >= 24) return amount;
  if (hoursLeft >= 2) return Math.floor(amount * 0.5);
  return 0;
};

export const cancelBooking = async (req, res, next) => {
  const { bookingId } = req.params;
  const userId = req.user.id;

  if (!/^\d+$/.test(bookingId)) {
    return res.status(400).json({ message: "Invalid booking id" });
  }

  const client = await pool.connect();
  let refundId = null;
  let refundAmount = 0;

  try {
    await client.query("BEGIN");

    const { rows } = await client.query(
      `UPDATE bookings
       SET status = 'cancelled', cancelled_at = NOW()
       WHERE id = $1 AND user_id = $2 AND status = 'confirmed'
         AND (date + slot) > (NOW() AT TIME ZONE 'Asia/Kolkata')
       RETURNING id, amount, payment_id,
         EXTRACT(EPOCH FROM ((date + slot) - (NOW() AT TIME ZONE 'Asia/Kolkata'))) / 3600 AS hours_left`,
      [bookingId, userId]
    );

    if (rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Booking not found" });
    }

    const b = rows[0];

    await client.query(`DELETE FROM table_bookings WHERE booking_id = $1`, [b.id]);

    refundAmount = b.payment_id ? calcRefund(b.amount, Number(b.hours_left)) : 0;

    if (refundAmount > 0) {
      const r = await client.query(
        `INSERT INTO refunds (booking_id, payment_id, amount)
         VALUES ($1, $2, $3) RETURNING id`,
        [b.id, b.payment_id, refundAmount]
      );
      refundId = r.rows[0].id;
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    return next(err);
  } finally {
    client.release();
  }

  res.status(200).json({
    message: "Booking cancelled",
    refund: refundId
      ? { amount: refundAmount, status: "processing" }
      : { amount: 0, status: "none" },
  });

  if (refundId) {
    processRefund(refundId).catch((err) => console.error('processRefund:', err.message));
  }
};
