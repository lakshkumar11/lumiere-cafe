import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { mock } from 'node:test';
import pg from 'pg';
import express from 'express';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
const url = process.env.DATABASE_URL;
const schema = `ragcheck_${randomUUID().replaceAll('-', '')}`;
const bootstrap = new pg.Pool({ connectionString: url });
let created = false;
let server;
let pool;

function makePdf(text) {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  return pdf + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

try {
  await bootstrap.query(`CREATE SCHEMA ${schema}`);
  created = true;
  const scoped = new URL(url);
  scoped.searchParams.set('options', `-c search_path=${schema},public`);
  process.env.DATABASE_URL = scoped.toString();
  // The verification app supplies a test identity. Normal app sessions use the existing middleware.
  mock.module(new URL('../middlewares/auth.js', import.meta.url).href, {
    namedExports: { loggedIn: (req, res, next) => { req.user = { id: 1 }; next(); } },
  });
  ({ pool } = await import('../config/db.js'));
  await pool.query('CREATE TABLE users (id integer PRIMARY KEY); INSERT INTO users VALUES (1)');
  await pool.query(await readFile(new URL('../models/rag-migration.sql', import.meta.url), 'utf8'));
  const { default: router } = await import('../routes/ai.route.js');
  const { globalErrorHandler } = await import('../utils/globalErrorHandler.js');
  const app = express();
  app.use('/api/ai', router);
  app.use(globalErrorHandler);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/ai`;
  async function post(path, body, json = true) {
    const response = await fetch(base + path, {
      method: 'POST',
      ...(json ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { body }),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
    return response;
  }
  const text = 'Lumiere serves cardamom coffee from 9 AM.';
  const doc = await (await post('/ingest', { text, sourceName: 'Cafe notes' })).json();
  assert.ok(doc.documentId && doc.chunksAdded);
  console.log('PASS text ingestion');
  for (const [name, content, type] of [
    ['notes.txt', text, 'text/plain'], ['notes.pdf', makePdf(text), 'application/pdf'],
  ]) {
    const form = new FormData();
    form.append('file', new Blob([content], { type }), name);
    assert.ok((await (await post('/upload', form, false)).json()).chunksAdded);
  }
  console.log('PASS TXT and PDF uploads');
  const question = 'When does Lumiere serve cardamom coffee?';
  const answer = await (await post('/ask', { question })).json();
  assert.ok(answer.answer && answer.sources.length);
  console.log('PASS question and retrieval');
  const stream = await (await post('/ask/stream', { question })).text();
  assert.ok(stream.includes('event: sources') && stream.includes('event: token') && stream.includes('event: done'));
  console.log('PASS streaming');
  const list = await (await fetch(base + '/documents')).json();
  assert.equal(list.documents.length, 3);
  const removed = await fetch(`${base}/documents/${doc.documentId}`, { method: 'DELETE' });
  assert.ok(removed.ok);
  const { rows } = await bootstrap.query(`SELECT count(*)::integer AS count FROM ${schema}.rag_documents`);
  assert.equal(rows[0].count, 2);
  console.log('PASS document management and persistence');
} catch (error) {
  console.error('FAIL', error.message);
  process.exitCode = 1;
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (pool) await pool.end();
  if (created) {
    try { await bootstrap.query(`DROP SCHEMA ${schema} CASCADE`); }
    catch (error) { console.error('Cleanup failed:', error.message); process.exitCode = 1; }
  }
  await bootstrap.end();
  mock.restoreAll();
}
