import { pool } from "../config/db.js";
import { refundPayment } from "../utils/gateway.js";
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
    // CHANGED: calls the function that really exists, with the argument names it expects.
    // No idempotencyKey needed: refundPayment dedupes using notes.refund_id.
    const result = await refundPayment({
      refundId: refund.id,
      paymentId: refund.payment_id,
      amountRupees: refund.amount,
    });

    if (result.status === 'failed') throw new Error('Razorpay reported the refund as failed');

    await pool.query(
      `UPDATE refunds
       SET status = 'processed', gateway_refund_id = $2, last_error = NULL, updated_at = NOW()
       WHERE id = $1`,
      [refund.id, result.gatewayRefundId]
    );
  } catch (err) {
    // CHANGED: retryable errors go back to the retry job; permanent errors (400s) go to a human
    const next = err.retryable ? "failed" : "needs_review";
    await pool.query(
      `UPDATE refunds SET status = $2, last_error = $3, updated_at = NOW() WHERE id = $1`,
      [refund.id, next, err.message]
    );
    console.error(`Refund ${refund.id} -> ${next}:`, err.message);
  }
};