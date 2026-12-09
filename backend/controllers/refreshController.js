import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

const refreshController = async (req, res) => {
  try {
    const token = req.cookies.refreshToken;
    if (!token) return res.status(401).json({ message: 'refresh token is required', success: false });

    const decoded = jwt.verify(token, process.env.REFRESH_SECRET);
    const { rows } = await pool.query(
      `SELECT id, refresh_token_hash, refresh_token_expiry FROM users WHERE id = $1`,
      [decoded.id]
    );
    const user = rows[0];

    if (!user || user.refresh_token_hash !== sha256(token) || user.refresh_token_expiry < new Date()) {
      return res.status(401).json({ message: 'invalid refresh token', success: false });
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

    return res.status(200).json({ message: 'access token refreshed successfully', success: true });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Refresh token expired' });
    }
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ success: false, message: 'Invalid refresh token' });
    }
    console.error(error);
    return res.status(500).json({ message: 'internal server error', success: false });
  }
};

export default refreshController;