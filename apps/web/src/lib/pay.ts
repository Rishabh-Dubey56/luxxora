'use client';

import { useState } from 'react';
import { BRAND, type PaymentOutcome, type RazorpayCheckout } from '@luxora/shared-types';
import { api, ApiFailure } from './api';

interface CheckoutResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
interface CheckoutOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  image: string;
  prefill: { name: string; email: string; contact: string };
  timeout: number;
  theme: { color: string };
  modal: { ondismiss: () => void; confirm_close: boolean };
  handler: (response: CheckoutResponse) => void;
}
declare global {
  interface Window {
    Razorpay?: new (options: CheckoutOptions) => { open: () => void };
  }
}

let script: Promise<void> | null = null;
/** Razorpay Checkout is loaded only when someone is about to pay. */
function loadCheckout(src: string): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  script ??= new Promise<void>((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = src;
    tag.async = true;
    tag.onload = () => resolve();
    tag.onerror = () => {
      tag.remove();
      script = null;
      reject(new ApiFailure({ statusCode: 0, message: 'The payment window did not load. Check your connection and try again.' }));
    };
    document.head.append(tag);
  });
  return script;
}

/**
 * `paid` means our server checked the payment with Razorpay. `confirming` means money may have moved but we
 * have no answer yet; Razorpay's own message to our server settles that. `dismissed` means nobody paid.
 */
type PayResult = 'paid' | 'confirming' | 'dismissed';

async function payOrder(orderId: string, scriptUrl: string): Promise<PayResult> {
  const [c] = await Promise.all([api<RazorpayCheckout>('/payments/create', { method: 'POST', body: { orderId } }), loadCheckout(scriptUrl)]);
  return new Promise<PayResult>((resolve, reject) => {
    new window.Razorpay!({
      key: c.keyId,
      order_id: c.razorpayOrderId,
      amount: c.amountPaise,
      currency: c.currency,
      name: BRAND.name,
      description: `Order ${c.orderNumber}`,
      image: `${location.origin}/brand/icon-192.png`,
      prefill: { name: c.customer.name, email: c.customer.email, contact: c.customer.phone },
      timeout: c.timeoutSeconds,
      theme: { color: '#7C3AED' },
      modal: { ondismiss: () => resolve('dismissed'), confirm_close: true },
      handler: (r) =>
        void api<PaymentOutcome>('/payments/verify', { method: 'POST', body: { razorpay_order_id: r.razorpay_order_id, razorpay_payment_id: r.razorpay_payment_id, razorpay_signature: r.razorpay_signature } }).then(
          (o) => resolve(o.paymentStatus === 'PAID' ? 'paid' : 'confirming'),
          (err: Error) => (err instanceof ApiFailure && (err.status === 0 || err.status >= 500 || err.code === 'PAYMENT_PENDING') ? resolve('confirming') : reject(err)),
        ),
    }).open();
  });
}

export function usePayOrder(scriptUrl: string) {
  const [busy, setBusy] = useState(false);
  const pay = async (orderId: string) => {
    setBusy(true);
    try {
      return await payOrder(orderId, scriptUrl);
    } finally {
      setBusy(false);
    }
  };
  return { pay, busy };
}
