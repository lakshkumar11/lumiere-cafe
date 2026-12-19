import { after, before, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// In the backend/tests directory, the backend is the parent directory.
// Set LUMIERE_BACKEND_DIR when running this file from another location.
const backend = process.env.LUMIERE_BACKEND_DIR || resolve(dirname(fileURLToPath(import.meta.url)), '..');
const moduleUrl = (path) => pathToFileURL(join(backend, path)).href;
const require = createRequire(join(backend, 'package.json'));
const { Pool } = require('pg');

let directory, pool, started = false;
let createBooking, getBookings, cancelBooking, webhook;
let orderCalls = 0, refundCalls = 0, failOrder = false;
let futureDate, tableId;

const run = (program, args) => execFileSync(program, args, { stdio: 'pipe', encoding: 'utf8' });

before(async () => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_fixture';
  const temporaryRoot = process.platform === 'darwin' ? '/private/tmp' : tmpdir();
  directory = await mkdtemp(join(temporaryRoot, 'lumiere-bookings-'));
  const data = join(directory, 'data');
  run('initdb', ['-D', data, '-U', 'booking_test', '-A', 'trust', '--no-locale', '-E', 'UTF8']);
  run('pg_ctl', ['-D', data, '-l', join(directory, 'postgres.log'), '-o',
    `-c listen_addresses='' -c unix_socket_directories=${directory} -p 5432`, '-w', 'start']);
  started = true;
  pool = new Pool({ host: directory, port: 5432, user: 'booking_test', database: 'postgres' });
  await pool.query(await readFile(join(backend, 'models/schema.sql'), 'utf8'));

  // Only the disposable database is used. Payment provider calls stay local.
  mock.module(moduleUrl('config/db.js'), { namedExports: { pool } });
  mock.module(moduleUrl('utils/gateway.js'), { namedExports: {
    verifyWebhookSignature: () => true,
    createOrder: async ({ bookingId }) => {
      orderCalls += 1;
      if (failOrder) throw new Error('Simulated payment setup failure');
      return `order_test_${bookingId}`;
    },
  } });
  mock.module(moduleUrl('utils/refundService.js'), { namedExports: {
    processRefund: async () => { refundCalls += 1; },
  } });
  ({ default: createBooking } = await import(moduleUrl('controllers/createBookingController.js')));
  ({ default: getBookings } = await import(moduleUrl('controllers/getBookingsController.js')));
  ({ cancelBooking } = await import(moduleUrl('controllers/cancelBookingController.js')));
  ({ default: webhook } = await import(moduleUrl('controllers/razorpayWebhookController.js')));
});

after(async () => {
  if (pool) await pool.end();
  if (started) run('pg_ctl', ['-D', join(directory, 'data'), '-m', 'fast', '-w', 'stop']);
  if (directory) await rm(directory, { recursive: true, force: true });
});

beforeEach(async () => {
  await pool.query('TRUNCATE bookings, users RESTART IDENTITY CASCADE');
  await pool.query("INSERT INTO users (name, email, password_hash) VALUES ('Test Guest', 'guest@example.test', 'fixture')");
  const { rows: [fixture] } = await pool.query(`
    SELECT id AS table_id, to_char((now() AT TIME ZONE 'Asia/Kolkata')::date + 3, 'YYYY-MM-DD') AS future_date
    FROM cafe_tables WHERE label = 'A1' LIMIT 1`);
  tableId = fixture.table_id;
  futureDate = fixture.future_date;
  orderCalls = 0;
  refundCalls = 0;
  failOrder = false;
});

function invoke(handler, { body = {}, bookingId, key = randomUUID() } = {}) {
  return new Promise((resolveResponse, reject) => {
    const req = { user: { id: 1 }, body, params: { bookingId }, get: () => key };
    const res = {
      status(code) { this.code = code; return this; },
      json(value) {
        // Express serializes JSON responses, including dates and undefined fields.
        resolveResponse({ status: this.code, body: JSON.parse(JSON.stringify(value)) });
        return this;
      },
    };
    handler(req, res, reject);
  });
}

const details = () => ({ cafeId: 1, date: futureDate, slot: '12:30', partySize: 2, tableIds: [tableId] });
const create = (options = {}) => invoke(createBooking, { body: details(), ...options });
const cancel = (bookingId, key = randomUUID()) => invoke(cancelBooking, { bookingId, key });
const list = () => invoke(getBookings);
const one = async (sql, values = []) => (await pool.query(sql, values)).rows[0];

async function confirm(bookingId) {
  await pool.query("UPDATE bookings SET status = 'confirmed', payment_id = $2 WHERE id = $1", [bookingId, `pay_test_${bookingId}`]);
  await pool.query("UPDATE table_bookings SET status = 'confirmed', held_by = NULL, expires_at = NULL WHERE booking_id = $1", [bookingId]);
}

test('an empty reservation list returns an empty array', async () => {
  const response = await list();
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data, []);
});

test('creating a paid booking holds the table and appears in the reservation list', async () => {
  const response = await create();
  assert.equal(response.status, 201);
  assert.equal(response.body.amount, 500);
  assert.match(response.body.orderId, /^order_test_/);
  const booking = await one('SELECT * FROM bookings WHERE id = $1', [response.body.bookingId]);
  assert.equal(booking.status, 'pending');
  assert.equal(booking.razorpay_order_id, response.body.orderId);
  assert.equal((await one('SELECT status FROM table_bookings WHERE booking_id = $1', [booking.id])).status, 'held');
  assert.equal((await one('SELECT table_id FROM booking_tables WHERE booking_id = $1', [booking.id])).table_id, tableId);
  const reservations = await list();
  assert.equal(reservations.body.data[0].id, booking.id);
  assert.equal(reservations.body.data[0].party_size, 2);
});

test('retrying the same creation returns the original booking and order', async () => {
  const key = randomUUID();
  const first = await create({ key });
  const second = await create({ key });
  assert.deepEqual(second, first);
  assert.equal(orderCalls, 1);
  assert.equal((await one('SELECT count(*)::int AS count FROM bookings')).count, 1);
});

test('a simulated captured payment confirms the booking and its table once', async () => {
  const { body: booking } = await create();
  const event = { event: 'payment.captured', payload: { payment: { entity: {
    id: 'pay_test_capture', order_id: booking.orderId, amount: 50000, currency: 'INR',
  } } } };
  const deliver = async () => {
    let status;
    await webhook({
      headers: { 'x-razorpay-signature': 'fixture', 'x-razorpay-event-id': 'event_test_capture' },
      body: Buffer.from(JSON.stringify(event)),
    }, { sendStatus(code) { status = code; } });
    return status;
  };
  assert.equal(await deliver(), 200);
  assert.equal(await deliver(), 200);
  assert.equal((await one('SELECT status FROM bookings WHERE id = $1', [booking.bookingId])).status, 'confirmed');
  assert.equal((await one('SELECT status FROM table_bookings WHERE booking_id = $1', [booking.bookingId])).status, 'confirmed');
  assert.equal((await one('SELECT count(*)::int AS count FROM webhook_events')).count, 1);
  assert.equal((await list()).body.data[0].status, 'confirmed');
});

test('a table already held cannot be booked again for the same time', async () => {
  await create();
  await assert.rejects(create(), (error) => error.statusCode === 409);
  assert.equal((await one('SELECT count(*)::int AS count FROM bookings')).count, 1);
  assert.equal((await one('SELECT count(*)::int AS count FROM table_bookings')).count, 1);
});

test('a table with too few seats is rejected without creating a booking', async () => {
  await assert.rejects(create({ body: { ...details(), partySize: 4 } }), (error) => error.statusCode === 400);
  assert.equal((await one('SELECT count(*)::int AS count FROM bookings')).count, 0);
  assert.equal(orderCalls, 0);
});

test('payment setup failure cancels the booking and releases its hold', async () => {
  failOrder = true;
  const response = await create();
  assert.equal(response.status, 502);
  assert.equal(response.body.code, 'PAYMENT_ORDER_FAILED');
  assert.equal((await one('SELECT status FROM bookings')).status, 'cancelled');
  assert.equal((await one('SELECT count(*)::int AS count FROM table_bookings')).count, 0);
});

test('cancelling a confirmed booking releases the table and records a full refund once', async () => {
  const { body: booking } = await create();
  await confirm(booking.bookingId);
  const key = randomUUID();
  const first = await cancel(booking.bookingId, key);
  assert.equal(first.status, 200);
  assert.equal(first.body.refund.amount, 500);
  assert.equal((await one('SELECT status FROM bookings WHERE id = $1', [booking.bookingId])).status, 'cancelled');
  assert.equal((await one('SELECT count(*)::int AS count FROM table_bookings')).count, 0);
  assert.equal((await one('SELECT amount FROM refunds WHERE booking_id = $1', [booking.bookingId])).amount, 500);
  const second = await cancel(booking.bookingId, key);
  assert.deepEqual(second, first);
  assert.equal((await one('SELECT count(*)::int AS count FROM refunds')).count, 1);
  assert.equal(refundCalls, 1);
});

for (const [hours, expected] of [[4, 250], [1, 0]]) {
  test(`cancellation ${hours} hours before the visit gives a refund of ${expected}`, async () => {
    const { body: booking } = await create();
    await confirm(booking.bookingId);
    await pool.query(`UPDATE bookings SET date = (now() AT TIME ZONE 'Asia/Kolkata' + $2::int * interval '1 hour')::date,
      slot = (now() AT TIME ZONE 'Asia/Kolkata' + $2::int * interval '1 hour')::time WHERE id = $1`, [booking.bookingId, hours]);
    const response = await cancel(booking.bookingId);
    assert.equal(response.status, 200);
    assert.equal(response.body.refund.amount, expected);
    assert.equal((await one('SELECT count(*)::int AS count FROM refunds')).count, expected ? 1 : 0);
  });
}

test('a pending booking cannot be cancelled through the confirmed-booking flow', async () => {
  const { body: booking } = await create();
  const response = await cancel(booking.bookingId);
  assert.equal(response.status, 409);
  assert.equal((await one('SELECT status FROM bookings WHERE id = $1', [booking.bookingId])).status, 'pending');
  assert.equal((await one('SELECT count(*)::int AS count FROM refunds')).count, 0);
});
