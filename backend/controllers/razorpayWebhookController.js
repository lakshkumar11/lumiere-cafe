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
    const event = JSON.parse(req.body.toString('utf8'));
    const payment = event?.payload?.payment?.entity;
    const eventData = event.event === 'payment.captured' && payment
      ? {
          orderId: payment.order_id,
          paymentId: payment.id,
          amount: payment.amount,
          currency: payment.currency,
        }
      : {};
    client = await pool.connect();
    await client.query('BEGIN');

    const seen = await client.query(
      `INSERT INTO webhook_events (event_id, event_type, event_data)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (event_id) DO NOTHING RETURNING event_id`,
      [eventId, event.event, JSON.stringify(eventData)]
    );

    if (seen.rowCount > 0 && event.event === 'payment.captured') {
      const p = event.payload.payment.entity;
      const { rows: [b] } = await client.query(
        `SELECT id, user_id, cafe_id, date, slot, status, amount, payment_id, table_count
         FROM bookings
         WHERE razorpay_order_id = $1 FOR UPDATE`,
        [p.order_id]
      );

      if (!b) {
        await markEventNeedsReview(client, eventId, `No booking found for order ${p.order_id}`);
      } else if (p.currency !== 'INR' || p.amount !== b.amount * 100) {
        await markEventNeedsReview(
          client,
          eventId,
          `Payment amount/currency mismatch for booking ${b.id}`
        );
      } else if (b.status === 'pending') {
        const { rows: selectedTables } = await client.query(
          `SELECT bt.table_id
           FROM booking_tables bt
           WHERE bt.booking_id = $1
           ORDER BY bt.table_id`,
          [b.id]
        );
        const tableIds = selectedTables.map((row) => row.table_id);
        const { rows: [active] } = tableIds.length === b.table_count
          ? await client.query(
              `SELECT count(*)::int AS found
               FROM cafe_tables
               WHERE id = ANY($1::int[]) AND cafe_id = $2 AND is_active = true`,
              [tableIds, b.cafe_id]
            )
          : { rows: [{ found: 0 }] };

        let acquired = false;
        if (active.found === b.table_count) {
          await client.query('SAVEPOINT retry_table_acquisition');
          const held = await client.query(
            `INSERT INTO table_bookings
               (booking_id, table_id, date, slot, status, held_by, expires_at)
             SELECT $1::int, selected.table_id, $3::date, $4::time,
                    'held', $5::int, now() + interval '10 minutes'
             FROM unnest($2::int[]) AS selected(table_id)
             ON CONFLICT (table_id, date, slot) DO UPDATE
               SET booking_id = EXCLUDED.booking_id,
                   status = 'held',
                   held_by = EXCLUDED.held_by,
                   expires_at = EXCLUDED.expires_at
               WHERE table_bookings.status = 'held'
                 AND (table_bookings.booking_id = EXCLUDED.booking_id
                      OR table_bookings.expires_at < now())
             RETURNING table_id`,
            [b.id, tableIds, b.date, b.slot, b.user_id]
          );
          acquired = held.rowCount === b.table_count;
          if (!acquired) {
            // Undo any subset acquired by this attempt before deciding to refund.
            await client.query('ROLLBACK TO SAVEPOINT retry_table_acquisition');
          } else {
            await client.query('RELEASE SAVEPOINT retry_table_acquisition');
          }
        }

        if (acquired) {
          await client.query(
            `UPDATE table_bookings
             SET status = 'confirmed', held_by = NULL, expires_at = NULL
             WHERE booking_id = $1 AND table_id = ANY($2::int[]) AND status = 'held'`,
            [b.id, tableIds]
          );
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
      } else if (b.status === 'confirmed' && !b.payment_id) {
        await client.query(`UPDATE bookings SET payment_id = $2 WHERE id = $1`, [b.id, p.id]);
      }

      const { rows: [eventRow] } = await client.query(
        `SELECT processing_status FROM webhook_events WHERE event_id = $1`,
        [eventId]
      );
      if (eventRow.processing_status === 'received') {
        await client.query(
          `UPDATE webhook_events
           SET processing_status = 'processed', processed_at = now(), last_error = NULL
           WHERE event_id = $1`,
          [eventId]
        );
      }
    } else if (seen.rowCount > 0) {
      // Other event types are intentionally acknowledged after being durably recorded.
      await client.query(
        `UPDATE webhook_events SET processing_status = 'processed', processed_at = now()
         WHERE event_id = $1`,
        [eventId]
      );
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
     ON CONFLICT (booking_id) DO UPDATE SET booking_id = refunds.booking_id
     RETURNING id`,
    [bookingId, paymentId, amount]
  );
  return rows[0].id;
}

async function markEventNeedsReview(client, eventId, reason) {
  console.error(`Webhook event ${eventId} needs review: ${reason}`);
  await client.query(
    `UPDATE webhook_events
     SET processing_status = 'needs_review', last_error = $2
     WHERE event_id = $1`,
    [eventId, reason]
  );
}

export default razorpayWebhookController;
