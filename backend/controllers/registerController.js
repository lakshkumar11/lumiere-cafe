import { pool } from '../config/db.js';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import sendMail from '../utils/nodemailer.js';

const registerController = async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ message: 'all fields are required', success: false });
    }

    const { rows: existing } = await pool.query(`SELECT id FROM users WHERE email = $1`, [email]);
    if (existing.length > 0) {
      return res.status(400).json({ message: 'user already exists', success: false });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const rawToken = crypto.randomBytes(32).toString('hex');
    const emailVerificationToken = crypto.createHash('sha256').update(rawToken).digest('hex');
    const verificationUrl = `${process.env.FRONTEND_URL}/verify-email?token=${rawToken}`;

    await pool.query(
      `INSERT INTO users (name, email, password_hash, is_verified, email_verification_token, email_verification_token_expiry)
       VALUES ($1, $2, $3, false, $4, $5)`,
      [username, email, passwordHash, emailVerificationToken, new Date(Date.now() + 3600000)]
    );

    await sendMail(email, 'Email verification process', 'Please Verify your email', `<a href="${verificationUrl}">Click Here</a>`);

    return res.status(201).json({ success: true, message: 'user registered successfully. please verify your email' });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Internal server error', success: false });
  }
};

export default registerController;