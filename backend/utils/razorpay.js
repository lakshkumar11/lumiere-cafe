import Razorpay from 'razorpay';

// One shared instance for every controller.
// Needs `import 'dotenv/config'` to have run first (see app.js).
const razorpayInstance = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

export default razorpayInstance;