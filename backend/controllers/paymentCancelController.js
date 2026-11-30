// Called when the user closes the Razorpay popup / cancels WHILE paying.
// Releases the unpaid hold immediately instead of making them wait 30 minutes.
import mongoose from 'mongoose';
import Bookings from '../models/bookings.model.js';
import { releaseBookingHold } from '../services/booking.service.js';

const paymentCancelController = async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.user.id;

  if (!mongoose.isValidObjectId(bookingId)) {
    return res.status(400).json({ success: false, message: 'Invalid booking id.' });
  }

  try {
    // userId is passed in, so you can only release YOUR OWN hold
    const released = await releaseBookingHold(bookingId, {
      userId,
      status: 'cancelled',
      paymentStatus: 'failed',
    });

    if (released) {
      return res.status(200).json({ success: true, message: 'Booking hold released.' });
    }

    // We did not release anything. Tell the user why.
    const booking = await Bookings.findOne({ _id: bookingId, user: userId }).select('status paymentStatus');
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking doesn't exist." });
    }
    if (booking.paymentStatus === 'paid') {
      return res.status(409).json({
        success: false,
        message: 'Payment already went through. Use cancel-booking if you want to cancel and get a refund.',
      });
    }
    // Already cancelled / expired: cancelling again is harmless
    return res.status(200).json({ success: true, message: 'Booking was already released.' });
  } catch (error) {
    console.error('Error releasing booking hold:', error);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
};

export default paymentCancelController;