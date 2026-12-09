import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

const loginController = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: 'all fields are required', success: false });
    }

    const { rows } = await pool.query(
      `SELECT id, password_hash, is_verified FROM users WHERE email = $1`,
      [email]
    );
    const user = rows[0];

    if (!user || user.is_verified !== true) {
      return res.status(400).json({ message: 'redirect register', success: false });
    }
    if (!(await bcrypt.compare(password, user.password_hash))) {
      return res.status(400).json({ message: 'incorrect password. please try again', success: false });
    }

    const accessToken = jwt.sign({ id: user.id }, process.env.ACCESS_SECRET, { expiresIn: '15m' });
    const refreshToken = jwt.sign({ id: user.id }, process.env.REFRESH_SECRET, { expiresIn: '7d' });
    const isProduction = process.env.NODE_ENV === 'production';
    const options = { httpOnly: true, secure: isProduction, sameSite: isProduction ? 'none' : 'lax' };
    const week = 7 * 24 * 60 * 60 * 1000;

    await pool.query(
      `UPDATE users SET refresh_token_hash = $1, refresh_token_expiry = $2 WHERE id = $3`,
      [sha256(refreshToken), new Date(Date.now() + week), user.id]
    );

    res.cookie('accessToken', accessToken, { ...options, maxAge: 15 * 60 * 1000 });
    res.cookie('refreshToken', refreshToken, { ...options, maxAge: week });

    return res.status(200).json({ message: 'user logged in successfully', success: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'internal server error', success: false });
  }
};

export default loginController;