import { pool } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';

const cafeAvailabilityController = asyncHandler(async (req, res) => {
  const { cafeId } = req.params;
  const { date, slot } = req.query;

  if (!/^\d+$/.test(cafeId)) throw new ApiError(400, 'a valid cafeId is required');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError(400, 'Invalid date format. Use YYYY-MM-DD');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(slot)) throw new ApiError(400, 'Invalid slot format. Use HH:MM');

  const { rows } = await pool.query(
    `SELECT t.id AS table_id, t.label, t.pos_x AS x, t.pos_y AS y, tt.seats, tt.price,
            CASE WHEN tb.table_id IS NULL THEN 'available' ELSE 'NA' END AS status
     FROM cafe_tables t
     JOIN table_types tt ON tt.id = t.table_type_id
     LEFT JOIN table_bookings tb
       ON tb.table_id = t.id AND tb.date = $2 AND tb.slot = $3
      AND (tb.status = 'confirmed' OR tb.expires_at > now())
     WHERE t.cafe_id = $1 AND t.is_active = true
     ORDER BY tt.seats, t.label`,
    [cafeId, date, slot]
  );

  if (rows.length === 0) throw new ApiError(404, 'No tables found for this cafe');

  res.status(200).json({ success: true, message: 'Tables fetched successfully', data: rows });
});

export default cafeAvailabilityController;