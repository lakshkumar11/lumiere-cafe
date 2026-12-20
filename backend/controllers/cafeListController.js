import { pool } from '../config/db.js';

const cafeListController = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, city, layout FROM cafes ORDER BY name`
    );

    return res.status(200).json({ success: true, cafes: rows });
  } catch (error) {
    console.error(error.message);
    return res.status(500).json({ success: false, message: 'internal server failure' });
  }
};

export default cafeListController;