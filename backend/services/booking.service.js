import mongoose from 'mongoose';
import Bookings from '../models/bookings.model.js';
import BookedTables from '../models/bookedTables.model.js';

/**
 * The "turnstile": atomically move a booking from one state to another AND give its
 * tables back, in one transaction.
 *
 * Only ONE caller can win the state flip (the findOneAndUpdate filter includes the
 * current state), and only the winner releases tables. That is what stops the cron job,
 * the cancel routes and the payment-failure path from double-releasing the same tables.
 *
 * Returns the updated booking if we won, or null if someone else got there first
 * (or the booking isn't in the `from` state / doesn't belong to `userId`).
 */
export const cancelAndFreeTables = async (bookingId, { userId = null, from, to }) => {
  const session = await mongoose.startSession();
  let updated = null;

  try {
    await session.withTransaction(async () => {
      updated = null; // withTransaction can re-run this callback on transient errors

      const filter = { _id: bookingId, status: from.status, paymentStatus: from.paymentStatus };
      if (userId) filter.user = userId; // ownership check

      updated = await Bookings.findOneAndUpdate(
        filter,
        { $set: { status: to.status, paymentStatus: to.paymentStatus } },
        { new: true, session, runValidators: true }
      );
      if (!updated) return; // lost the race, wrong state, or not this user's booking

      const { tableFor, numberOfTables } = updated.tablesReserved;
      await BookedTables.updateOne(
        { cafe: updated.cafe, date: updated.date, timeSlot: updated.timeSlot, tableFor },
        { $inc: { bookedTables: -numberOfTables } },
        { session }
      );
    });

    return updated;
  } finally {
    session.endSession();
  }
};

/** Release an UNPAID hold (pending/pending -> status/paymentStatus you choose). */
export const releaseBookingHold = (
  bookingId,
  { userId = null, status = 'cancelled', paymentStatus = 'failed' } = {}
) =>
  cancelAndFreeTables(bookingId, {
    userId,
    from: { status: 'pending', paymentStatus: 'pending' },
    to: { status, paymentStatus },
  });

export default releaseBookingHold;