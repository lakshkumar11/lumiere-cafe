import { pool } from '../config/db.js';
import { processRefund } from '../utils/refundService.js';
import { verifyWebhookSignature } from '../utils/gateway.js';

const razorpayWebhookController = async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  const eventId = req.headers['x-razorpay-event-id'];
  if (!signature || !eventId || !verifyWebhookSignature({ body: req.body, signature })) {
    return res.sendStatus(400);
  }

  let client;
  let refundId = null;

  try {
    const event = JSON.parse(req.body.toString());
    client = await pool.connect();
    await client.query('BEGIN');

    const seen = await client.query(
      `INSERT INTO webhook_events (event_id, event_type) VALUES ($1, $2)
       ON CONFLICT (event_id) DO NOTHING RETURNING event_id`,
      [eventId, event.event]
    );

    if (seen.rowCount > 0 && event.event === 'payment.captured') {
      const p = event.payload.payment.entity;
      const { rows: [b] } = await client.query(
        `SELECT id, status, amount, payment_id, table_count FROM bookings
         WHERE razorpay_order_id = $1 FOR UPDATE`,
        [p.order_id]
      );

      if (!b) {
        console.error('Webhook: no booking for order', p.order_id);
      } else if (p.amount !== b.amount * 100) {
        console.error(`Webhook: amount mismatch on booking ${b.id}`, p.amount, b.amount);
      } else if (b.status === 'pending') {
        const held = await client.query(
          `UPDATE table_bookings SET status = 'confirmed', held_by = NULL, expires_at = NULL
           WHERE booking_id = $1 AND status = 'held'`,
          [b.id]
        );

        if (held.rowCount === b.table_count) {
          await client.query(
            `UPDATE bookings SET status = 'confirmed', payment_id = $2 WHERE id = $1`,
            [b.id, p.id]
          );
        } else {
          // some or all tables were lost: free the rest, cancel and refund
          await client.query(`DELETE FROM table_bookings WHERE booking_id = $1`, [b.id]);
          await client.query(
            `UPDATE bookings SET status = 'cancelled', cancelled_at = now(), payment_id = $2
             WHERE id = $1`,
            [b.id, p.id]
          );
          refundId = await createFullRefund(client, b.id, p.id, b.amount);
        }
      } else if (b.status === 'cancelled' && !b.payment_id) {
        await client.query(`UPDATE bookings SET payment_id = $2 WHERE id = $1`, [b.id, p.id]);
        refundId = await createFullRefund(client, b.id, p.id, b.amount);
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('Webhook failed:', err);
    return res.sendStatus(500); // Razorpay will retry
  } finally {
    client?.release();
  }

  res.sendStatus(200);
  if (refundId) processRefund(refundId).catch((e) => console.error('processRefund:', e.message));
};

async function createFullRefund(client, bookingId, paymentId, amount) {
  if (amount <= 0) return null;
  const { rows } = await client.query(
    `INSERT INTO refunds (booking_id, payment_id, amount) VALUES ($1, $2, $3)
     ON CONFLICT (booking_id) DO NOTHING RETURNING id`,
    [bookingId, paymentId, amount]
  );
  return rows[0]?.id ?? null;
}

export default razorpayWebhookController;