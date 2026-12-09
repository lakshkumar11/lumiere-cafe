import crypto from 'crypto';
import { pool } from '../config/db.js';

const emailVerifyController = async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) {
      return res.status(400).json({ message: 'token not found. email cannot be verified', success: false });
    }

    const hashed = crypto.createHash('sha256').update(token).digest('hex');

    const { rows } = await pool.query(
      `SELECT id, email_verification_token_expiry FROM users WHERE email_verification_token = $1`,
      [hashed]
    );
    const user = rows[0];

    if (!user || user.email_verification_token_expiry < new Date()) {
      return res.status(400).json({ message: 'user not found or verification token must be expired', success: false });
    }

    await pool.query(
      `UPDATE users
       SET is_verified = true, email_verification_token = NULL, email_verification_token_expiry = NULL
       WHERE id = $1`,
      [user.id]
    );

    return res.status(200).json({ message: 'email has been verified successfully', success: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'internal server error', success: false });
  }
};

export default emailVerifyController;