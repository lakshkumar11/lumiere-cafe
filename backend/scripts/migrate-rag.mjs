import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { pool } from '../config/db.js';

try {
  const sql = await readFile(new URL('../models/rag-migration.sql', import.meta.url), 'utf8');
  await pool.query(sql);
  console.log('Lumière RAG schema is ready.');
} catch (error) {
  console.error('RAG migration failed:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
