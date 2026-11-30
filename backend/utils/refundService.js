import { pool } from "../config/db.js";
import gateway from "./gateway.js";

export const processRefund = async (refundId) => {
  // Claim atomically so the controller and retry job can't both run it.
  // A row stuck in 'processing' for 10+ minutes (crash) can be reclaimed.
  const { rows } = await pool.query(
    `UPDATE refunds
     SET status = 'processing', attempts = attempts + 1, updated_at = NOW()
     WHERE id = $1 AND (
       status IN ('pending', 'failed')
       OR (status = 'processing' AND updated_at < NOW() - INTERVAL '10 minutes')
     )
     RETURNING id, payment_id, amount`,
    [refundId]
  );
  if (rows.length === 0) return;

  const refund = rows[0];
  try {
    await gateway.refund(refund.payment_id, refund.amount, {
      idempotencyKey: `refund-${refund.id}`,
    });
    await pool.query(
      `UPDATE refunds SET status = 'processed', updated_at = NOW() WHERE id = $1`,
      [refund.id]
    );
  } catch (err) {
    await pool.query(
      `UPDATE refunds SET status = 'failed', updated_at = NOW() WHERE id = $1`,
      [refund.id]
    );
    console.error(`Refund ${refund.id} failed:`, err.message);
  }
};