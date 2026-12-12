import { pool } from "../config/db.js";
import { ApiError } from "../utils/ApiError.js";

const getScheduleController = async (req, res) => {
  const { id } = req.params;

  if (!id) throw new ApiError(400, "branch id not found");

  // Must be a positive whole number written as digits
  if (!/^[1-9]\d*$/.test(id)) {
    throw new ApiError(400, "Cafe ID must be a positive integer");
  }

  const cafeId = Number(id);

  // Your schema uses PostgreSQL SERIAL, which is a 32-bit integer
  if (!Number.isSafeInteger(cafeId) || cafeId > 2_147_483_647) {
    throw new ApiError(400, "Cafe ID is out of range");
  }

  const {
    rows
  } = await pool.query(`SELECT
  s.service_date AS date,
  array_agg(to_char(s.slot, 'HH24:MI') ORDER BY s.slot) AS slots
FROM schedule AS s
JOIN cafes AS c
  ON c.id = s.cafe_id
WHERE c.id = $1
  AND s.is_open = true
  AND (s.service_date + s.slot) >
      (now() AT TIME ZONE 'Asia/Kolkata')
  AND EXISTS (
    SELECT 1
    FROM cafe_tables AS ct
    LEFT JOIN table_bookings AS tb
      ON tb.table_id = ct.id
     AND tb.date = s.service_date
     AND tb.slot = s.slot
     AND (
       tb.status = 'confirmed'
       OR (tb.status = 'held' AND tb.expires_at > now())
     )
    WHERE ct.cafe_id = s.cafe_id
      AND ct.is_active = true
      AND tb.table_id IS NULL
  )
GROUP BY s.service_date
ORDER BY s.service_date;`, [cafeId]);

return res.status(200).json({ success: true, data: rows });
};

export default getScheduleController;
