import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OrdersService } from '../src/orders/orders.service.js';
import { PaymentsService } from '../src/payments/payments.service.js';
import { RefundsService } from '../src/payments/refunds.service.js';
import { SANDBOX_KEYS } from './env.js';
import { until, World, type Client } from './helpers.js';

let w: World;
let hook: string;
beforeAll(async () => {
  w = await World.boot();
  hook = w.sandbox.options.webhookUrl!;
});
afterAll(() => w.close());
beforeEach(() => {
  // Most tests call the browser path alone; those about webhooks turn delivery on.
  w.sandbox.options.webhookUrl = undefined;
  w.sandbox.failNext = 0;
  w.sandbox.holdRefunds = false;
});

async function unpaid(opts: { price?: number; stock?: number; quantity?: number } = {}) {
  const c = await w.user();
  const p = await w.product({ price: opts.price ?? 5000, stock: opts.stock ?? 5 });
  const order = await w.order(c, [{ variantId: p.variant.id, quantity: opts.quantity ?? 1 }], { paymentMethod: 'RAZORPAY', contact: { name: 'Asha Verma', email: c.email, phone: '9876543210' } });
  return { c, p, order };
}
const open = async (c: Client, orderId: string) => (await c.post('/payments/create', { orderId })).body;
const show = async (c: Client, id: string) => (await c.get(`/orders/${id}`)).body;
const events = (orderId: string) => w.db.paymentEvent.findMany({ where: { payment: { orderId } }, orderBy: { createdAt: 'asc' } }).then((r) => r.map((e) => e.type));
/** Posts a webhook the way Razorpay does, with full control over the signature and event id. */
const post = (event: string, entity: object, opts: { id?: string; secret?: string; kind?: string } = {}) => {
  const body = JSON.stringify({ entity: 'event', event, payload: { [opts.kind ?? 'payment']: { entity } } });
  return fetch(hook, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-razorpay-event-id': opts.id ?? randomUUID(), 'x-razorpay-signature': createHmac('sha256', opts.secret ?? SANDBOX_KEYS.webhookSecret).update(body).digest('hex') } });
};

describe('paying online', () => {
  it('opens checkout with the server amount and never the secret', async () => {
    const { c, order } = await unpaid({ price: 5000 });
    expect(order).toMatchObject({ status: 'PENDING', paymentStatus: 'PENDING', canPay: true });
    const r = await c.post('/payments/create', { orderId: order.id, amount: 1 });
    expect(r.body).toMatchObject({ keyId: SANDBOX_KEYS.keyId, amountPaise: 500_000, currency: 'INR', orderNumber: order.number });
    expect(JSON.stringify(r.body)).not.toContain(SANDBOX_KEYS.keySecret);
    expect(w.sandbox.orders.get(r.body.razorpayOrderId)).toMatchObject({ amount: 500_000, receipt: order.number });
    // Reopening the sheet reuses the same provider order, also from two tabs at once.
    const again = await Promise.all([open(c, order.id), open(c, order.id)]);
    expect(new Set([r.body, ...again].map((x) => x.razorpayOrderId)).size).toBe(1);
  });

  it('confirms the order only after the signature and the payment itself check out', async () => {
    const { c, p, order } = await unpaid({ stock: 5, quantity: 2 });
    const { razorpayOrderId } = await open(c, order.id);
    expect((await show(c, order.id)).status).toBe('PENDING');
    const { payment, response } = await w.sandbox.pay(razorpayOrderId);
    expect((await c.post('/payments/verify', response)).body).toEqual({ orderId: order.id, orderNumber: order.number, paymentStatus: 'PAID' });
    expect(await show(c, order.id)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID', canPay: false });
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 3, reserved: 0 });
    expect(await events(order.id)).toEqual(['created', 'order.created', 'captured']);
    const row = await w.db.payment.findFirstOrThrow({ where: { orderId: order.id } });
    expect(row).toMatchObject({ status: 'CAPTURED', providerPaymentId: payment.id, instrument: 'upi' });
    // Pressing it again changes nothing.
    expect((await c.post('/payments/verify', response)).status).toBe(200);
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 3, reserved: 0 });
    expect(await w.emails(c.email, 'paymentReceived')).toBe(1);
    expect(await w.emails(c.email, 'orderConfirmed')).toBe(1);
    expect((await c.post('/payments/create', { orderId: order.id })).body.code).toBe('ALREADY_PAID');
  });

  it('refuses a made-up success', async () => {
    const { c, p, order } = await unpaid();
    const { razorpayOrderId } = await open(c, order.id);
    const forged = { razorpay_order_id: razorpayOrderId, razorpay_payment_id: 'pay_forged000000', razorpay_signature: 'a'.repeat(64) };
    expect((await c.post('/payments/verify', forged)).body.code).toBe('PAYMENT_NOT_VERIFIED');
    // A correct signature for a payment that belongs to a cheaper order.
    const cheap = await unpaid({ price: 2000 });
    const other = await w.sandbox.pay((await open(cheap.c, cheap.order.id)).razorpayOrderId);
    const swapped = { razorpay_order_id: razorpayOrderId, razorpay_payment_id: other.payment.id, razorpay_signature: w.sandbox.sign(`${razorpayOrderId}|${other.payment.id}`) };
    expect((await c.post('/payments/verify', swapped)).body.code).toBe('PAYMENT_NOT_VERIFIED');
    expect(await show(c, order.id)).toMatchObject({ status: 'PENDING', paymentStatus: 'PENDING' });
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 5, reserved: 1 });
    expect(await events(order.id)).toEqual(['created', 'order.created', 'signature.rejected', 'mismatch']);
    // Someone else cannot use a real response either.
    expect((await (await w.user()).post('/payments/verify', other.response)).status).toBe(404);
  });

  it('does not let staff mark an online order as paid', async () => {
    const { order } = await unpaid();
    const staff = await w.user('ADMIN');
    expect((await staff.get(`/admin/orders/${order.id}`)).body.nextStatus).toBeNull();
    expect((await staff.patch(`/admin/orders/${order.id}/status`, { status: 'CONFIRMED' })).body.code).toBe('NEEDS_PAYMENT');
  });

  it('survives a declined attempt and lets the shopper try again', async () => {
    const { c, order } = await unpaid();
    const { razorpayOrderId } = await open(c, order.id);
    const failed = await w.sandbox.pay(razorpayOrderId, 'fail');
    expect((await post('payment.failed', failed.payment)).status).toBe(200);
    expect(await show(c, order.id)).toMatchObject({ status: 'PENDING', paymentStatus: 'FAILED', canPay: true });
    expect((await c.get('/notifications')).body.items.filter((n: { type: string }) => n.type === 'payment')).toHaveLength(1);
    expect((await open(c, order.id)).razorpayOrderId).toBe(razorpayOrderId);
    const good = await w.sandbox.pay(razorpayOrderId);
    await c.post('/payments/verify', good.response);
    expect(await show(c, order.id)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    // The old failure arriving late must not undo it.
    await post('payment.failed', failed.payment);
    expect((await show(c, order.id)).paymentStatus).toBe('PAID');
  });

  it('captures an authorised payment', async () => {
    const { c, order } = await unpaid();
    const { payment, response } = await w.sandbox.pay((await open(c, order.id)).razorpayOrderId, 'authorize');
    expect((await c.post('/payments/verify', response)).body.paymentStatus).toBe('PAID');
    expect(w.sandbox.payments.get(payment.id)!.status).toBe('captured');
  });

  it('captures once when the browser and the webhooks arrive together, and accepts a late copy', async () => {
    const { c, order } = await unpaid();
    const { payment, response } = await w.sandbox.pay((await open(c, order.id)).razorpayOrderId, 'authorize');
    // What Razorpay wrote into its events before the money was captured.
    const authorized = { ...payment };
    const answers = await Promise.all([c.post('/payments/verify', response), post('payment.authorized', authorized), post('payment.authorized', authorized)]);
    expect(answers.map((a) => a.status)).toEqual([200, 200, 200]);
    expect((await post('payment.authorized', authorized)).status).toBe(200);
    expect(await show(c, order.id)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    expect((await events(order.id)).filter((e) => e === 'captured')).toHaveLength(1);
  });

  it('leaves the order unpaid when the bank took the money back before it was captured', async () => {
    const { c, order } = await unpaid();
    const { payment, response } = await w.sandbox.pay((await open(c, order.id)).razorpayOrderId, 'authorize');
    const authorized = { ...payment };
    w.sandbox.payments.get(payment.id)!.status = 'refunded';
    expect((await post('payment.authorized', authorized)).status, 'nothing left to do, so no new delivery is asked for').toBe(200);
    expect((await c.post('/payments/verify', response)).body.code).toBe('PAYMENT_NOT_VERIFIED');
    expect(await show(c, order.id)).toMatchObject({ status: 'PENDING', canPay: true });
  });

  it('says so when the provider is down and changes nothing', async () => {
    const { c, order } = await unpaid();
    w.sandbox.failNext = 5;
    expect((await c.post('/payments/create', { orderId: order.id })).body).toMatchObject({ statusCode: 503, code: 'PAYMENT_PROVIDER' });
    w.sandbox.failNext = 0;
    expect((await c.post('/payments/create', { orderId: order.id })).status).toBe(200);
  });
});

describe('webhooks', () => {
  it('confirms an order whose browser never came back', async () => {
    w.sandbox.options.webhookUrl = hook;
    const { c, order } = await unpaid();
    await w.sandbox.pay((await open(c, order.id)).razorpayOrderId);
    await until(async () => (await show(c, order.id)).paymentStatus === 'PAID');
  });

  it('ignores a bad signature and stores nothing', async () => {
    const { c, order } = await unpaid();
    const { payment } = await w.sandbox.pay((await open(c, order.id)).razorpayOrderId);
    const id = randomUUID();
    expect((await post('payment.captured', payment, { id, secret: 'wrong' })).status).toBe(400);
    expect((await fetch(hook, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).status).toBe(400);
    expect(await w.db.paymentWebhookEvent.count({ where: { eventId: id } })).toBe(0);
    expect((await show(c, order.id)).status).toBe('PENDING');
  });

  it('handles the same event once, even when copies arrive together', async () => {
    const { c, p, order } = await unpaid({ stock: 5 });
    const { payment, response } = await w.sandbox.pay((await open(c, order.id)).razorpayOrderId);
    const id = randomUUID();
    const answers = await Promise.all([...Array.from({ length: 5 }, () => post('payment.captured', payment, { id })), post('order.paid', payment), c.post('/payments/verify', response)]);
    expect(answers.map((a) => a.status)).toEqual(answers.map(() => 200));
    expect(await (await post('payment.captured', payment, { id })).json()).toEqual({ status: 'duplicate' });
    expect(await w.db.paymentWebhookEvent.count({ where: { eventId: id } })).toBe(1);
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 4, reserved: 0 });
    expect((await events(order.id)).filter((e) => e === 'captured')).toHaveLength(1);
    expect(await w.db.payment.count({ where: { orderId: order.id } })).toBe(1);
    expect(await w.db.refund.count({ where: { orderId: order.id } })).toBe(0);
    expect(await w.emails(c.email, 'paymentReceived')).toBe(1);
  });

  it('keeps no personal or card data from the payload', async () => {
    const { c, order } = await unpaid();
    const { payment } = await w.sandbox.pay((await open(c, order.id)).razorpayOrderId);
    const id = randomUUID();
    await post('payment.captured', { ...payment, email: 'secret@example.com', contact: '+919999999999', card: { last4: '4242', name: 'SECRET NAME' }, vpa: 'secret@upi' }, { id });
    const row = await w.db.paymentWebhookEvent.findFirstOrThrow({ where: { eventId: id } });
    expect(JSON.stringify(row.payload)).not.toMatch(/secret|4242|9999999999/i);
  });

  it('asks for a new delivery when it could not finish, then retries by itself', async () => {
    const { c, order } = await unpaid();
    const { payment } = await w.sandbox.pay((await open(c, order.id)).razorpayOrderId, 'authorize');
    const id = randomUUID();
    w.sandbox.failNext = 5;
    expect((await post('payment.authorized', payment, { id })).status).toBe(503);
    expect((await show(c, order.id)).status).toBe('PENDING');
    w.sandbox.failNext = 0;
    await w.db.paymentWebhookEvent.updateMany({ where: { eventId: id }, data: { receivedAt: new Date(Date.now() - 60_000) } });
    await w.service(PaymentsService).retryWebhooks();
    expect((await show(c, order.id)).paymentStatus).toBe('PAID');
  });

  it('answers 200 to events it does not use', async () => {
    expect(await (await post('subscription.charged', { id: 'x' }, { kind: 'subscription' })).json()).toEqual({ status: 'ignored' });
  });
});

describe('abandoned, late and double payments', () => {
  const lapse = (id: string) => w.db.order.update({ where: { id }, data: { reservationExpiresAt: new Date(Date.now() - 1000) } });

  it('closes an unpaid order, frees the stock and returns the cart', async () => {
    const { c, p, order } = await unpaid({ stock: 1 });
    await open(c, order.id);
    await lapse(order.id);
    expect((await c.post('/payments/create', { orderId: order.id })).body.code).toBe('ORDER_CLOSED');
    await w.service(OrdersService).expireStale();
    expect(await show(c, order.id)).toMatchObject({ status: 'CANCELLED', cancelReason: 'Payment was not completed in time' });
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 1, reserved: 0 });
    expect((await c.get('/cart')).body.itemCount).toBe(1);
  });

  it('asks the provider first, so a lost webhook never cancels a paid order', async () => {
    const { c, order } = await unpaid();
    await w.sandbox.pay((await open(c, order.id)).razorpayOrderId);
    await lapse(order.id);
    await w.service(OrdersService).expireStale();
    expect(await show(c, order.id)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
  });

  it('keeps the order open while the provider cannot be asked', async () => {
    const { c, order } = await unpaid();
    await open(c, order.id);
    await lapse(order.id);
    w.sandbox.failNext = 50;
    await w.service(OrdersService).expireStale();
    expect((await show(c, order.id)).status).toBe('PENDING');
    w.sandbox.failNext = 0;
  });

  it('refunds money that arrives after the order was cancelled', async () => {
    const { c, p, order } = await unpaid({ stock: 2 });
    const { razorpayOrderId } = await open(c, order.id);
    await c.post(`/orders/${order.id}/cancel`, { reason: 'Changed my mind' });
    const { payment, response } = await w.sandbox.pay(razorpayOrderId);
    await c.post('/payments/verify', response);
    expect(await show(c, order.id)).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED', refundedTotal: order.total, refunds: [{ status: 'PROCESSED' }] });
    expect(w.sandbox.payments.get(payment.id)!.amount_refunded).toBe(payment.amount);
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 2, reserved: 0 });
  });

  it('refunds a second payment for the same order and keeps the first', async () => {
    const { c, order } = await unpaid();
    const { razorpayOrderId } = await open(c, order.id);
    const [first, second] = [await w.sandbox.pay(razorpayOrderId), await w.sandbox.pay(razorpayOrderId)];
    await c.post('/payments/verify', first.response);
    await post('payment.captured', second.payment);
    await post('payment.captured', second.payment);
    expect(await show(c, order.id)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID', refundedTotal: '0.00' });
    expect([...w.sandbox.refunds.values()].filter((r) => r.payment_id === second.payment.id)).toHaveLength(1);
    expect([...w.sandbox.refunds.values()].filter((r) => r.payment_id === first.payment.id)).toHaveLength(0);
  });
});

describe('refunds', () => {
  const paid = async (price = 5000) => {
    const { c, p, order } = await unpaid({ price });
    const { payment, response } = await w.sandbox.pay((await open(c, order.id)).razorpayOrderId);
    await c.post('/payments/verify', response);
    const staff = await w.user('ORDER_MANAGER');
    await w.stepUp(staff);
    return { c, p, order, payment, staff, refund: (body: object, key = w.key()) => staff.post(`/payments/${order.id}/refund`, body, key) };
  };
  const sent = (paymentId: string) => [...w.sandbox.refunds.values()].filter((r) => r.payment_id === paymentId).map((r) => r.amount);

  it('returns everything when a paid order is cancelled', async () => {
    const { c, p, order, payment } = await paid();
    expect((await c.post(`/orders/${order.id}/cancel`, { reason: 'Changed my mind' })).body).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED', refundedTotal: '5000.00' });
    expect(sent(payment.id)).toEqual([500_000]);
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 5, reserved: 0 });
    expect(await w.emails(c.email, 'refundProcessed')).toBe(1);
  });

  it('pays back in parts but never more than was paid, even in parallel', async () => {
    const { c, order, payment, refund } = await paid();
    const results = await Promise.all(Array.from({ length: 5 }, () => refund({ amount: 2000, reason: 'Goodwill' })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 400, 400, 400]);
    expect(sent(payment.id)).toEqual([200_000, 200_000]);
    expect((await refund({ amount: '1000.01', reason: 'One paisa too many' })).body.fields.amount).toBe('Up to ₹1,000 can be refunded');
    expect((await show(c, order.id))).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PARTIALLY_REFUNDED', refundedTotal: '4000.00' });
  });

  it('sends one refund for one key', async () => {
    const { payment, refund } = await paid();
    const key = w.key();
    const results = await Promise.all(Array.from({ length: 4 }, () => refund({ amount: 500, reason: 'Late delivery' }, key)));
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(sent(payment.id)).toEqual([50_000]);
  });

  it('retries a refund whose answer got lost, without paying twice', async () => {
    const { c, order, payment, refund } = await paid();
    w.sandbox.failNext = 5;
    expect((await refund({ amount: 700, reason: 'Late delivery' })).body.status).toBe('PENDING');
    w.sandbox.failNext = 0;
    await w.db.refund.updateMany({ where: { orderId: order.id }, data: { createdAt: new Date(Date.now() - 120_000) } });
    await w.service(RefundsService).retryPending();
    await w.service(RefundsService).retryPending();
    expect(sent(payment.id)).toEqual([70_000]);
    expect((await show(c, order.id)).refundedTotal).toBe('700.00');
  });

  it('waits for the bank when the provider says pending, and tells staff when it fails', async () => {
    const { c, order, payment, staff, refund } = await paid();
    w.sandbox.holdRefunds = true;
    expect((await refund({ amount: 900, reason: 'Late delivery' })).body.status).toBe('PENDING');
    expect((await show(c, order.id)).refundedTotal).toBe('0.00');
    const [held] = [...w.sandbox.refunds.values()].filter((r) => r.payment_id === payment.id);
    w.sandbox.options.webhookUrl = hook;
    await w.sandbox.finishRefund(held!.id, 'failed');
    const [row] = (await show(c, order.id)).refunds;
    expect(row.status).toBe('FAILED');
    w.sandbox.holdRefunds = false;
    const retried = await staff.post(`/admin/refunds/${row.id}/retry`);
    expect(retried.body).toMatchObject({ refundedTotal: '900.00', paymentStatus: 'PARTIALLY_REFUNDED' });
    expect((await staff.post(`/admin/refunds/${row.id}/retry`)).body.refundedTotal).toBe('900.00');
  });

  it('asks the provider when it hears nothing about a pending refund for an hour', async () => {
    const { c, order, payment, refund } = await paid();
    w.sandbox.holdRefunds = true;
    await refund({ amount: 900, reason: 'Late delivery' });
    const total = async () => (await show(c, order.id)).refundedTotal;
    const hourLater = () => w.db.refund.updateMany({ where: { orderId: order.id }, data: { updatedAt: new Date(Date.now() - 3_700_000) } });
    await hourLater();
    await w.service(RefundsService).retryPending();
    expect(await total()).toBe('0.00');
    // The bank is done, but the webhook got lost.
    [...w.sandbox.refunds.values()].find((r) => r.payment_id === payment.id)!.status = 'processed';
    await w.service(RefundsService).retryPending();
    expect(await total()).toBe('0.00');
    await hourLater();
    await w.service(RefundsService).retryPending();
    expect(await total()).toBe('900.00');
    expect(sent(payment.id)).toEqual([90_000]);
  });

  it('takes over a refund that was made in the Razorpay dashboard, once', async () => {
    const { c, order, payment, refund } = await paid();
    w.sandbox.options.webhookUrl = hook;
    const outside = await fetch(`${w.sandbox.url}/v1/payments/${payment.id}/refund`, { method: 'POST', body: JSON.stringify({ amount: 120_000 }), headers: { authorization: `Basic ${Buffer.from(`${SANDBOX_KEYS.keyId}:${SANDBOX_KEYS.keySecret}`).toString('base64')}` } });
    const entity = (await outside.json()) as { id: string };
    const answers = await Promise.all(Array.from({ length: 3 }, () => post('refund.processed', entity, { kind: 'refund' })));
    expect(answers.map((a) => a.status)).toEqual([200, 200, 200]);
    await until(async () => (await show(c, order.id)).refundedTotal === '1200.00');
    expect(await show(c, order.id)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PARTIALLY_REFUNDED' });
    expect(await w.db.refund.count({ where: { orderId: order.id } })).toBe(1);
    // The rest can be refunded here, and not more.
    expect((await refund({ amount: 3801, reason: 'Goodwill' })).body.fields.amount).toBe('Up to ₹3,800 can be refunded');
  });

  it('is written to the audit log', async () => {
    const { order, staff, refund } = await paid();
    await refund({ amount: 100, reason: 'Goodwill' });
    const row = await w.db.auditLog.findFirstOrThrow({ where: { action: 'payment.refund', entityId: order.id } });
    expect(row).toMatchObject({ actorId: staff.userId, data: { amount: '100.00', reason: 'Goodwill' } });
  });
});
