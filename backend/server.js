// MUST be the first import: it loads .env before any other module reads process.env.
// (ES imports are hoisted, so calling dotenv.config() further down runs too late.)
import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import router from './routes/user.route.js';
import bookingRouter from './routes/booking.route.js';
import aiRouter from './routes/ai.route.js';
import connectDB, { pool } from './config/db.js';
import { globalErrorHandler } from './utils/globalErrorHandler.js';
import { startCleanupJob } from './jobs/cleanupExpiredHolds.js';
import { startRefundRetryJob } from './jobs/retryFailedRefunds.js';
import razorpayWebhookController from './controllers/razorpayWebhookController.js';

const app = express();
app.disable('x-powered-by');

console.log('FRONTEND_URL:', process.env.FRONTEND_URL);
console.log('PORT:', process.env.PORT);

app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), razorpayWebhookController);
app.use(cors({ origin: process.env.FRONTEND_URL, credentials: true }));
app.use(cookieParser());
app.use('/api/ai', aiRouter);
app.use(express.json({ limit: '10kb' }));

app.use('/api/users', router);
app.use('/api/bookings', bookingRouter);
app.use(globalErrorHandler);

connectDB()
  .then(() => {
    startCleanupJob();
    startRefundRetryJob();

    const server = app.listen(process.env.PORT, () => {
      console.log(`Server running on port ${process.env.PORT}`);
    });

    // close connections cleanly on Ctrl+C or a nodemon restart
    const shutdown = async () => {
      server.close(async () => {
    await pool.end();
    process.exit(0);
  });
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  })
  .catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
