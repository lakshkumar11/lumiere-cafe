import { Router } from 'express';
import { loggedIn } from '../middlewares/auth.js';
import cafeListController from '../controllers/cafeListController.js';
import cafeController from '../controllers/cafeController.js';
import cafeAvailabilityController from '../controllers/cafeAvailabilityController.js';
import registerController from '../controllers/registerController.js';
import loginController from '../controllers/loginController.js';
import emailVerifyController from '../controllers/emailVerifyController.js';
import refreshController from '../controllers/refreshController.js';
import createBookingController from '../controllers/createBookingController.js';
import getBookingsController from '../controllers/getBookingsController.js'; // was missing
// import paymentVerifyController from '../controllers/paymentVerifyController.js'; // not built yet

const router = Router();

// auth
router.post('/register', registerController);
router.post('/login', loginController);
router.post('/email-verify', emailVerifyController);
router.post('/refresh', refreshController);

// cafes
router.get('/cafe-list', cafeListController);
router.get('/cafe', loggedIn, cafeController);
router.get('/cafe/:cafeId/availability', loggedIn, cafeAvailabilityController);

// bookings
router.post('/create-booking', loggedIn, createBookingController);
router.get('/get-bookings', loggedIn, getBookingsController);

// payments (enable once built)
// router.post('/payment/verify', loggedIn, paymentVerifyController);

export default router;