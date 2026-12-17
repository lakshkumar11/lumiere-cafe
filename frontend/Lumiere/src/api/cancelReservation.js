// frontend/Lumiere/src/api/cancelReservation.js
import api from "../config/api.js";

async function cancelReservation(bookingId, idempotencyKey) {
  const response = await api.delete(`/bookings/${bookingId}`, {
    headers: { "Idempotency-Key": idempotencyKey },
  });

  return response.data;
}

export default cancelReservation;