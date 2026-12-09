import express from 'express';
import { cancelBooking } from '../controllers/cancelBookingController.js';
import { loggedIn } from '../middlewares/auth.js';

const bookingRouter = express.Router();
bookingRouter.delete('/:bookingId', loggedIn, cancelBooking);
export default bookingRouter;