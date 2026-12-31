import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { usePayOrder } from '@/lib/pay';
import { on, refuse, sent } from './support';

const details = { keyId: 'rzp_test_1', razorpayOrderId: 'order_1', amountPaise: 2499900, currency: 'INR', orderNumber: 'LX1', customer: { name: 'Riya Sen', email: 'riya@example.com', phone: '+919876543210' }, timeoutSeconds: 900 };
const answer = { razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: 'a-signature' };

/** Razorpay's window. `then` plays the shopper: pay, or close it. */
function checkout(then: (options: any) => void) {
  window.Razorpay = class {
    private readonly options: unknown;
    constructor(options: unknown) {
      this.options = options;
    }
    open() {
      then(this.options);
    }
  };
}
const pay = async () => {
  const { result } = renderHook(() => usePayOrder('https://checkout.razorpay.com/v1/checkout.js'));
  let outcome: unknown;
  await act(async () => {
    outcome = await result.current.pay('o1').catch((err: unknown) => err);
  });
  return outcome;
};

describe('paying online', () => {
  afterEach(() => delete window.Razorpay);

  it('counts as paid only after our server has checked the payment', async () => {
    on('POST /payments/create', () => details);
    on('POST /payments/verify', () => ({ paymentStatus: 'PAID' }));
    let opened: any;
    checkout((o) => ((opened = o), o.handler(answer)));
    expect(await pay()).toBe('paid');
    // The amount comes from our server, and the browser never sees the secret key.
    expect(opened).toMatchObject({ key: 'rzp_test_1', amount: 2499900, order_id: 'order_1' });
    expect(sent('POST /payments/create')[0]?.body).toEqual({ orderId: 'o1' });
    expect(sent('POST /payments/verify')[0]?.body).toEqual(answer);
  });

  it('refuses a payment that our server could not verify', async () => {
    on('POST /payments/create', () => details);
    on('POST /payments/verify', () => refuse(400, 'PAYMENT_NOT_VERIFIED', 'We could not verify this payment'));
    checkout((o) => o.handler({ ...answer, razorpay_signature: 'forged' }));
    expect(await pay()).toMatchObject({ code: 'PAYMENT_NOT_VERIFIED' });
  });

  it('says so when the shopper closes the window', async () => {
    on('POST /payments/create', () => details);
    checkout((o) => o.modal.ondismiss());
    expect(await pay()).toBe('dismissed');
    expect(sent('POST /payments/verify')).toHaveLength(0);
  });

  it('keeps waiting, and never calls it a failure, when our server cannot answer yet', async () => {
    on('POST /payments/create', () => details);
    for (const reply of [refuse(503, 'UNAVAILABLE', 'Try again'), refuse(409, 'PAYMENT_PENDING', 'Still being confirmed'), { paymentStatus: 'PENDING' }]) {
      on('POST /payments/verify', () => reply);
      checkout((o) => o.handler(answer));
      expect(await pay()).toBe('confirming');
    }
  });
});
