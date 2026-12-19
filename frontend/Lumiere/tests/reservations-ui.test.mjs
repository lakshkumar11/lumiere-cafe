import { after, before, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';

// In frontend/Lumiere/tests, the app is the parent directory.
const frontend = process.env.LUMIERE_FRONTEND_DIR || resolve(dirname(fileURLToPath(import.meta.url)), '..');
const moduleUrl = (path) => pathToFileURL(join(frontend, path)).href;
const require = createRequire(join(frontend, 'package.json'));
let fetchReservations, cancelReservation, Card, server, renderToStaticMarkup, createElement, cache;
const calls = [];
const api = {
  async get(path) {
    calls.push({ method: 'GET', path });
    return { data: { success: true, data: [{ id: 9, name: 'Lumière Café' }] } };
  },
  async delete(path, options) {
    calls.push({ method: 'DELETE', path, options });
    return { data: { message: 'Booking cancelled.' } };
  },
};

before(async () => {
  mock.module(moduleUrl('src/config/api.js'), { defaultExport: api });
  ({ default: fetchReservations } = await import(moduleUrl('src/api/fetchReservations.js')));
  ({ default: cancelReservation } = await import(moduleUrl('src/api/cancelReservation.js')));
  ({ createElement } = require('react'));
  ({ renderToStaticMarkup } = require('react-dom/server'));
  const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
  cache = await mkdtemp(join(tmpdir(), 'lumiere-ui-'));
  server = await createServer({ configFile: false, root: frontend, cacheDir: cache,
    oxc: { jsx: { runtime: 'automatic' } }, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  ({ default: Card } = await server.ssrLoadModule('/src/components/MyReservationCard.jsx'));
});

after(async () => { await server?.close(); if (cache) await rm(cache, { recursive: true, force: true }); });

test('fetch helper requests the users booking route and returns the rows', async () => {
  const rows = await fetchReservations();
  assert.deepEqual(calls.pop(), { method: 'GET', path: '/users/get-bookings' });
  assert.deepEqual(rows, [{ id: 9, name: 'Lumière Café' }]);
});

test('cancel helper sends the booking ID and request key', async () => {
  const result = await cancelReservation(9, 'test-request-key');
  assert.deepEqual(calls.pop(), {
    method: 'DELETE', path: '/bookings/9', options: { headers: { 'Idempotency-Key': 'test-request-key' } },
  });
  assert.equal(result.message, 'Booking cancelled.');
});

test('a confirmed card shows its details and a disabled cancelling button', () => {
  const details = { id: 9, name: 'Lumière Café', date: '2026-12-20', slot: '12:30:00', party_size: 2, amount: 500, status: 'confirmed' };
  const html = renderToStaticMarkup(createElement('ul', null, createElement(Card, { details, onCancel() {}, isCancelling: true })));
  assert.match(html, /Lumière Café/);
  assert.match(html, /12:30/);
  assert.match(html, /Cancelling…/);
  assert.match(html, /disabled=""/);
});

test('a cancelled card does not offer another cancellation', () => {
  const html = renderToStaticMarkup(createElement('ul', null,
    createElement(Card, { details: { id: 9, status: 'cancelled' }, onCancel() {} })));
  assert.doesNotMatch(html, /<button/);
  assert.match(html, /cancelled/);
});
