import { pool } from "../config/db.js";
import { processRefund } from "../utils/refundService.js";

export const startRefundRetryJob = () => {
  setInterval(async () => {
    try {
      const { rows } = await pool.query(
        `SELECT id FROM refunds
         WHERE (
           (status IN ('pending', 'failed') AND attempts < 5)
           OR (status = 'processing' AND attempts < 5
               AND updated_at < NOW() - INTERVAL '10 minutes')
           OR (status = 'gateway_pending'
               AND updated_at < NOW() - INTERVAL '5 minutes')
         )`
      );
      for (const r of rows) await processRefund(r.id);
    } catch (err) {
      console.error("Refund retry job error:", err.message);
    }
  }, 5 * 60 * 1000);
};
