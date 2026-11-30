import express from 'express';
import { cancelBooking } from '../controllers/cancelBookingController.js';
import { requireAuth } from '../middleware/auth.js'; // your real path/name

const bookingRouter = express.Router();
bookingRouter.delete('/:bookingId', requireAuth, cancelBooking);
export default bookingRouter;