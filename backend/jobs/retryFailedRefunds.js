import { pool } from "../config/db.js";
import { processRefund } from "../services/refundService.js";

export const startRefundRetryJob = () => {
  setInterval(async () => {
    try {
      const { rows } = await pool.query(
        `SELECT id FROM refunds
         WHERE attempts < 5 AND (
           status IN ('pending', 'failed')
           OR (status = 'processing' AND updated_at < NOW() - INTERVAL '10 minutes')
         )`
      );
      for (const r of rows) await processRefund(r.id);
    } catch (err) {
      console.error("Refund retry job error:", err.message);
    }
  }, 5 * 60 * 1000);
};