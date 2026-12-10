import Razorpay from 'razorpay';
import crypto from 'crypto';


// creating a razorpay instance
const rzp = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// ---------- helpers ----------

// Turn Razorpay SDK errors into one shape. `retryable` tells the retry job
// whether trying again can help (network/5xx/429) or is pointless (400s).

function toGatewayError(err) {
  const status = err.statusCode || 500;
  const e = new Error(err.error?.description || err.message || 'gateway error');
  e.statusCode = status;
  e.retryable = !status || status >= 500 || status === 429;
  return e;
}

// compares the signatures safely, preventing timing attacks. Returns true if equal, false otherwise.

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));  // Buffer.from() is necessary because crypto.timingSafeEqual() requires Buffer inputs(bytes comparison)
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const toPaise = (ruppees) => Math.round(Number(ruppees) * 100); // convert rupees to paise
const toRupees = (paise) => Number(paise) / 100; // convert paise to rupees

// 1. Create a Razorpay order for a booking. Returns the order ID.

export async function createOrder({ bookingId, amountRupees }) {
  try {
    const o = await rzp.orders.create({
      amount: toPaise(amountRupees),
      currency: 'INR',
      receipt: `booking-${bookingId}`,
      notes: { bookingId: String(bookingId) },
    });
    return o.id;
  } catch (error) {
    throw toGatewayError(error);
  }
}

// 2. verify the Razorpay payment signature. this is the payment callback from the browser.

export const verifyPaymentSignature = ({ orderId, paymentId, signature }) => {
  const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqual(expected, signature);
}

// 3. verify the webhook signature. this is the webhook callback from Razorpay.

export const verifyWebhookSignature = ({ body, signature }) => {
  const expected = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');
  return safeEqual(expected, signature);
}

// 4. asking razorpay what happened to the payment.(RECONCILIATION JOB)

export async function fetchOrderStatus(orderId) {
  try {
    const order = await rzp.orders.fetch(orderId);
    let paymentId = null;
    if (order.status === 'paid') {
      const {items} = await rzp.orders.fetchPayments(orderId);
      paymentId = items.find((p) => p.status === 'captured')?.id ?? null;
    }
    return { status: order.status, paymentId, amountPaid: toRupees(order.amount_paid) };
  } catch (error) {
    throw toGatewayError(error);
  }
}


// 5. refund a payment. this is called by the refund job.

export async function refundPayment({refundId, paymentId, amountRupees}) {
  try {
    const existing = await rzp.payments.fetchMultipleRefund(paymentId, {
      count: 100
    });
    const done = existing.items.find((r) => r.notes?.refund_id === String(refundId));
    if (done) return { gatewayRefundId: done.id, status: done.status }; // already refunded 
    const res = await rzp.payments.refund(paymentId, {
      amount: toPaise(amountRupees),
      speed: 'normal',
      notes: { refund_id: String(refundId)},
      receipt: `refund-${refundId}`,
    });
    return { gatewayRefundId: res.id, status: res.status };
  } catch (error) {
    throw toGatewayError(error);
  }
}

export async function fetchRefundStatus({ paymentId, gatewayRefundId }) {
  try {
    const refund = await rzp.payments.fetchRefund(paymentId, gatewayRefundId);
    return { gatewayRefundId: refund.id, status: refund.status };
  } catch (error) {
    throw toGatewayError(error);
  }
}
