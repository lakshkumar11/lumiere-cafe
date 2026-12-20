import { pool } from "../config/db.js";
import { ApiError } from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

const isValidDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(value + "T00:00:00.000Z");
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
};

const isValidSlot = (value) =>
  typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const getAllCafeTablesController = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { date, slot } = req.query;

  if (typeof id !== "string" || !/^[1-9]\d*$/.test(id)) {
    throw new ApiError(400, "Cafe ID must be a positive integer");
  }

  const cafeId = Number(id);
  if (!Number.isSafeInteger(cafeId) || cafeId > 2_147_483_647) {
    throw new ApiError(400, "Cafe ID is out of range");
  }

  if (!isValidDate(date)) {
    throw new ApiError(400, "Date must be a real date in YYYY-MM-DD format");
  }
  if (!isValidSlot(slot)) {
    throw new ApiError(400, "Slot must be in HH:mm format");
  }

  const { rows: cafes } = await pool.query(
    "SELECT id FROM cafes WHERE id = $1",
    [cafeId]
  );
  if (cafes.length === 0) throw new ApiError(404, "Cafe not found");

  const { rowCount } = await pool.query(
    `SELECT 1
     FROM schedule
     WHERE cafe_id = $1
       AND service_date = $2::date
       AND slot = $3::time
       AND is_open = true
       AND (service_date + slot) >
           (now() AT TIME ZONE 'Asia/Kolkata')`,
    [cafeId, date, slot]
  );
  if (rowCount === 0) {
    throw new ApiError(400, "That date and slot are not open for booking");
  }

  const { rows } = await pool.query(
    `SELECT
       ct.id,
       ct.label,
       tt.seats,
       tt.price,
       ct.pos_x,
       ct.pos_y,
       (
         ct.is_active
         AND NOT EXISTS (
           SELECT 1
           FROM table_bookings AS tb
           WHERE tb.table_id = ct.id
             AND tb.date = $2::date
             AND tb.slot = $3::time
             AND (
               tb.status = 'confirmed'
               OR (tb.status = 'held' AND tb.expires_at > now())
             )
         )
       ) AS available
     FROM cafe_tables AS ct
     JOIN table_types AS tt
       ON tt.id = ct.table_type_id
      AND tt.cafe_id = ct.cafe_id
     WHERE ct.cafe_id = $1
     ORDER BY ct.label`,
    [cafeId, date, slot]
  );

  return res.status(200).json({ success: true, data: rows });
});

export default getAllCafeTablesController;
