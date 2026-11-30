// jobs/cleanupExpiredHolds.js
import { pool } from '../config/db.js';

export function startCleanupJob() {
  const run = async () => {
    try {
      const { rowCount } = await pool.query(
        `DELETE FROM table_bookings WHERE status = 'held' AND expires_at < now()`
      );
      if (rowCount) console.log(`Released ${rowCount} expired holds`);
    } catch (err) {
      console.error('Hold cleanup failed:', err);
    }
  };
  run();
  setInterval(run, 60_000);   // every minute; adapt if you use node-cron
}