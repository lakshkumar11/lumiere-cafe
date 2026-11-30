import { Router } from 'express';
import { loggedIn } from '../middlewares/auth.js';
import cafeListController from '../controllers/cafeListController.js';
import cafeController from '../controllers/cafeController.js';
import registerController from '../controllers/registerController.js';
import loginController from '../controllers/loginController.js';
import emailVerifyController from '../controllers/emailVerifyController.js';
import refreshController from '../controllers/refreshController.js';
import createBookingController from '../controllers/createBookingController.js';
import cancelBookingController from '../controllers/cancelBookingController.js';
import paymentVerifyController from '../controllers/paymentVerifyController.js';
import paymentCancelController from '../controllers/paymentCancelController.js';

const router = Router();

router.get('/cafe-list', cafeListController);
router.get('/cafe', loggedIn, cafeController);
router.post('/register', registerController);
router.post('/login', loginController);
router.post('/email-verify', emailVerifyController);
router.post('/refresh', refreshController);
router.post('/create-booking', loggedIn, createBookingController);
router.post('/cancel-booking', loggedIn, cancelBookingController);
router.post('/payment/verify', loggedIn, paymentVerifyController);
router.post('/payment-cancel/:bookingId', loggedIn, paymentCancelController);

export default router;