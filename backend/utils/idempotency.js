import { ApiError } from './ApiError.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const getIdempotencyKey = (req) => {
  const key = req.get('Idempotency-Key');
  if (!key) {
    throw new ApiError(400, 'Idempotency-Key header is required.', 'IDEMPOTENCY_KEY_REQUIRED');
  }
  if (!UUID_PATTERN.test(key)) {
    throw new ApiError(400, 'Idempotency-Key must be a UUID.', 'INVALID_IDEMPOTENCY_KEY');
  }
  return key.toLowerCase();
};

// Create a request record once. Repeated requests either replay the saved
// response or get a clear conflict while the first request is still running.
export const claimIdempotency = async (client, { userId, key, operation, requestHash }) => {
  const inserted = await client.query(
    `INSERT INTO idempotency_requests
       (user_id, idempotency_key, operation, request_hash, status)
     VALUES ($1, $2, $3, $4, 'processing')
     ON CONFLICT (user_id, idempotency_key) DO NOTHING
     RETURNING idempotency_key`,
    [userId, key, operation, requestHash]
  );

  if (inserted.rowCount === 1) return { kind: 'new' };

  const { rows: [previous] } = await client.query(
    `SELECT operation, request_hash, status, booking_id, response_status, response_body
     FROM idempotency_requests
     WHERE user_id = $1 AND idempotency_key = $2
     FOR UPDATE`,
    [userId, key]
  );

  if (!previous) throw new Error('Idempotency record disappeared after a key conflict.');
  if (previous.operation !== operation || previous.request_hash !== requestHash) {
    throw new ApiError(
      409,
      'This key was already used for a different request. Start a new attempt with a new key.',
      'IDEMPOTENCY_KEY_REUSED'
    );
  }

  if (previous.status === 'completed') {
    return {
      kind: 'replay',
      status: previous.response_status,
      body: previous.response_body,
    };
  }

  throw new ApiError(
    409,
    'This request is still being processed. Retry with the same key in a moment.',
    'IDEMPOTENCY_IN_PROGRESS'
  );
};

export const setIdempotencyBooking = async (client, { userId, key, bookingId }) => {
  await client.query(
    `UPDATE idempotency_requests
     SET booking_id = $3
     WHERE user_id = $1 AND idempotency_key = $2 AND status = 'processing'`,
    [userId, key, bookingId]
  );
};

export const completeIdempotency = async (client, {
  userId,
  key,
  bookingId,
  responseStatus,
  responseBody,
}) => {
  const result = await client.query(
    `UPDATE idempotency_requests
     SET status = 'completed',
         booking_id = $3,
         response_status = $4,
         response_body = $5::jsonb
     WHERE user_id = $1 AND idempotency_key = $2 AND status = 'processing'`,
    [userId, key, bookingId, responseStatus, JSON.stringify(responseBody)]
  );
  if (result.rowCount !== 1) throw new Error('Could not save the idempotent response.');
};
