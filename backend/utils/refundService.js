import { pool } from "../config/db.js";
import { fetchRefundStatus, refundPayment } from "../utils/gateway.js";
export const processRefund = async (refundId) => {
  let rows;
  try {
    // Claim atomically so the controller and retry job cannot both process it.
    ({ rows } = await pool.query(
      `UPDATE refunds
       SET status = 'processing',
           attempts = attempts + CASE WHEN status = 'gateway_pending' THEN 0 ELSE 1 END,
           updated_at = NOW()
       WHERE id = $1 AND (
         (status IN ('pending', 'failed') AND attempts < 5)
         OR status = 'gateway_pending'
         OR (status = 'processing' AND attempts < 5
             AND updated_at < NOW() - INTERVAL '10 minutes')
       )
       RETURNING id, payment_id, amount, gateway_refund_id`,
      [refundId]
    ));
  } catch (err) {
    console.error(`Could not claim refund ${refundId}:`, err.message);
    throw err;
  }
  if (rows.length === 0) return;

  const refund = rows[0];
  try {
    const result = refund.gateway_refund_id
      ? await fetchRefundStatus({
          paymentId: refund.payment_id,
          gatewayRefundId: refund.gateway_refund_id,
        })
      : await refundPayment({
          refundId: refund.id,
          paymentId: refund.payment_id,
          amountRupees: refund.amount,
        });

    if (result.status === 'processed') {
      await pool.query(
        `UPDATE refunds SET status = 'processed', gateway_refund_id = $2,
         last_error = NULL, updated_at = NOW() WHERE id = $1`,
        [refund.id, result.gatewayRefundId]
      );
    } else if (result.status === 'pending') {
      await pool.query(
        `UPDATE refunds SET status = 'gateway_pending', gateway_refund_id = $2,
         last_error = NULL, updated_at = NOW() WHERE id = $1`,
        [refund.id, result.gatewayRefundId]
      );
    } else {
      await pool.query(
        `UPDATE refunds SET status = 'needs_review', gateway_refund_id = $2,
         last_error = $3, updated_at = NOW() WHERE id = $1`,
        [refund.id, result.gatewayRefundId, `Razorpay refund status: ${result.status}`]
      );
    }
  } catch (err) {
    const next = err.retryable
      ? (refund.gateway_refund_id ? 'gateway_pending' : 'failed')
      : 'needs_review';
    await pool.query(
      `UPDATE refunds SET status = $2, last_error = $3, updated_at = NOW() WHERE id = $1`,
      [refund.id, next, err.message]
    );
    console.error(`Refund ${refund.id} -> ${next}:`, err.message);
  }
};
