import { pool } from '../config/db.js';
import asyncHandler from '../utils/asyncHandler.js';

const getBookingsController = asyncHandler(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT b.id, c.name, to_char(b.date, 'YYYY-MM-DD') AS date, b.slot,
            b.amount, b.created_at, b.status, b.party_size
     FROM bookings b
     JOIN cafes c ON c.id = b.cafe_id
     WHERE b.user_id = $1
     ORDER BY b.date DESC, b.slot DESC`,
    [req.user.id]
  );

  res.status(200).json({
    success: true,
    data: rows,
    ...(rows.length === 0 && { message: 'No bookings found' }),
  });
});

export default getBookingsController;