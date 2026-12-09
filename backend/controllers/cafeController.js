import { pool } from '../config/db.js';

const cafeController = async (req, res) => {
  try {
    const { cafeId } = req.query;

    if (!cafeId || !/^\d+$/.test(cafeId)) {
      return res.status(400).json({ success: false, message: 'a valid cafeId is required' });
    }

    const { rows } = await pool.query(`SELECT id, name, city FROM cafes WHERE id = $1`, [cafeId]);

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'cafe not found' });
    }

    return res.status(200).json({ success: true, cafe: rows[0] });
  } catch (error) {
    console.error(error.message);
    return res.status(500).json({ success: false, message: 'internal server error' });
  }
};

export default cafeController;