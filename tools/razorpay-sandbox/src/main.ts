import { RazorpaySandbox } from './index.ts';

try {
  process.loadEnvFile(new URL('../../../.env', import.meta.url));
} catch {
  // Variables may come from the shell instead.
}
const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, SANDBOX_PORT, SANDBOX_WEBHOOK_URL } = process.env;
if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET || !RAZORPAY_WEBHOOK_SECRET) {
  console.error('Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET first. See docs/payments.md.');
  process.exit(1);
}
if (RAZORPAY_KEY_ID.startsWith('rzp_live_')) {
  console.error('Refusing to run the sandbox with a live key.');
  process.exit(1);
}
const sandbox = await new RazorpaySandbox({
  port: Number(SANDBOX_PORT ?? 4100),
  keyId: RAZORPAY_KEY_ID,
  keySecret: RAZORPAY_KEY_SECRET,
  webhookSecret: RAZORPAY_WEBHOOK_SECRET,
  webhookUrl: SANDBOX_WEBHOOK_URL ?? 'http://localhost:4000/api/v1/payments/webhook',
}).start();
console.log(`Razorpay sandbox at ${sandbox.url}. No real money moves.`);
