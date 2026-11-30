import pg from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is missing from .env');
}

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
});

// an error on an idle connection shouldn't crash the server silently
pool.on('error', (err) => console.error('Unexpected Postgres pool error:', err));

// same name as before, so index.js still reads naturally
const connectDB = async () => {
  const { rows } = await pool.query('SELECT current_database() AS db');
  console.log('Postgres connected:', rows[0].db);
};

export default connectDB;