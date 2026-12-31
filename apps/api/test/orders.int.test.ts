import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OrdersService } from '../src/orders/orders.service.js';
import { ADDRESS, World } from './helpers.js';

let w: World;
beforeAll(async () => void (w = await World.boot()));
afterAll(() => w.close());

describe('placing an order', () => {
  it('prices everything on the server, holds stock and empties the cart', async () => {
    const c = await w.user();
    const p = await w.product({ price: 1180, stock: 5 });
    await c.post('/cart/items', { variantId: p.variant.id, quantity: 2 });
    const quote = (await c.post('/checkout/validate', { shippingMethod: 'express' })).body;
    expect(quote).toMatchObject({ selectedShipping: 'express', total: '2609.00', paymentMethods: [{ method: 'RAZORPAY', available: true }, { method: 'COD', available: true }] });

    const order = (await c.post('/orders', w.checkout({ shippingMethod: 'express', expectedTotal: quote.total, total: '1.00', items: [{ price: 1 }], saveAddress: true }), w.key())).body;
    expect(order).toMatchObject({ status: 'PENDING', paymentStatus: 'COD_DUE', subtotal: '2360.00', shippingFee: '249.00', total: '2609.00', taxIncluded: '360.00', needsCodConfirmation: true, canCancel: true, canPay: false });
    expect(order.number).toMatch(/^LX\d{6}-[0-9A-Z]{6}$/);
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 5, reserved: 2 });
    expect((await c.get('/cart')).body.lines).toEqual([]);
    expect((await c.get('/account/addresses')).body).toMatchObject([{ city: 'Bengaluru', isDefault: true }]);
  });

  it('keeps a snapshot, so later catalogue edits never change an order', async () => {
    const c = await w.user();
    const p = await w.product({ price: 900, name: 'Original Name' });
    const { id } = await w.order(c, [{ variantId: p.variant.id }]);
    await w.db.product.update({ where: { id: p.id }, data: { name: 'Renamed', status: 'ARCHIVED' } });
    await w.db.productVariant.update({ where: { id: p.variant.id }, data: { price: 5, sku: `NEW-${randomUUID()}` } });
    const { items } = (await c.get(`/orders/${id}`)).body;
    expect(items[0]).toMatchObject({ name: 'Original Name', unitPrice: '900.00', sku: p.variant.sku });
  });

  it('creates one order however often the button is pressed', async () => {
    const c = await w.user();
    const p = await w.product({ stock: 10 });
    await c.post('/cart/items', { variantId: p.variant.id });
    const key = w.key();
    const tries = await Promise.all(Array.from({ length: 6 }, () => c.post('/orders', w.checkout(), key)));
    expect(tries.map((t) => t.status)).toEqual(tries.map(() => 201));
    expect(new Set(tries.map((t) => t.body.id)).size).toBe(1);
    expect(await w.db.order.count({ where: { userId: c.userId } })).toBe(1);
    expect((await w.stock(p.variant.id)).reserved).toBe(1);
    // Different keys at the same moment still find only one full cart.
    await c.post('/cart/items', { variantId: p.variant.id });
    const race = await Promise.all(Array.from({ length: 4 }, () => c.post('/orders', w.checkout(), w.key())));
    expect(race.map((t) => t.status).sort()).toEqual([201, 400, 400, 400]);
  });

  it('never sells the last unit twice', async () => {
    const p = await w.product({ stock: 3 });
    const buyers = await Promise.all(Array.from({ length: 8 }, () => w.user()));
    for (const b of buyers) await b.post('/cart/items', { variantId: p.variant.id });
    const results = await Promise.all(buyers.map((b) => b.post('/orders', w.checkout(), w.key())));
    expect(results.filter((r) => r.status === 201)).toHaveLength(3);
    expect(results.filter((r) => r.status === 409)).toHaveLength(5);
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 3, reserved: 3 });
    const listing = await w.db.product.findUniqueOrThrow({ where: { id: p.id } });
    expect(listing.inStock).toBe(false);
  });

  it('does not deadlock when two carts hold the same items in a different order', async () => {
    const [a, b] = [await w.product({ stock: 100 }), await w.product({ stock: 100 })];
    const buyers = await Promise.all(Array.from({ length: 6 }, () => w.user()));
    await Promise.all(buyers.map(async (c, i) => { for (const v of i % 2 ? [a, b] : [b, a]) await c.post('/cart/items', { variantId: v.variant.id }); }));
    const placed = await Promise.all(buyers.map((c) => c.post('/orders', w.checkout(), w.key())));
    expect(placed.every((r) => r.status === 201)).toBe(true);
    const confirmed = await Promise.all(buyers.map((c, i) => c.post(`/orders/${placed[i]!.body.id}/confirm-cod`)));
    expect(confirmed.every((r) => r.status === 200)).toBe(true);
    expect(await w.stock(a.variant.id)).toEqual({ onHand: 94, reserved: 0 });
  });

  it('stops when the price moved after the shopper saw it', async () => {
    const c = await w.user();
    const p = await w.product({ price: 5000 });
    await c.post('/cart/items', { variantId: p.variant.id });
    const seen = (await c.post('/checkout/validate', {})).body.total;
    await w.db.productVariant.update({ where: { id: p.variant.id }, data: { price: 5500 } });
    expect((await c.post('/orders', w.checkout({ expectedTotal: seen }), w.key())).body).toMatchObject({ code: 'TOTAL_CHANGED', message: expect.stringContaining('5,500') });
    expect(await w.db.order.count({ where: { userId: c.userId } })).toBe(0);
    expect((await w.stock(p.variant.id)).reserved).toBe(0);
  });

  it('refuses a bad request without leaving anything behind', async () => {
    const c = await w.user();
    const p = await w.product({ price: 60_000 });
    expect((await c.post('/orders', w.checkout(), w.key())).body.code).toBe('EMPTY_CART');
    await c.post('/cart/items', { variantId: p.variant.id });
    expect((await c.post('/orders', w.checkout())).status).toBe(400);
    expect((await c.post('/orders', w.checkout({ shippingMethod: 'teleport' }), w.key())).body.code).toBe('SHIPPING');
    expect((await c.post('/orders', w.checkout(), w.key())).body.fields.paymentMethod).toMatch(/up to ₹50,000/);
    const bad = await c.post('/orders', w.checkout({ address: { ...ADDRESS, postalCode: 'abc', state: 'Nowhere' }, contact: { name: 'x', email: 'x', phone: '1' } }), w.key());
    expect(Object.keys(bad.body.fields).sort()).toEqual(['address.postalCode', 'address.state', 'contact.email', 'contact.name', 'contact.phone']);
    expect((await w.guest().post('/orders', w.checkout(), w.key())).status).toBe(401);
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 20, reserved: 0 });
  });
});

describe('coupons on orders', () => {
  it('counts each use once, even when two buyers race for the last one, and gives it back on cancel', async () => {
    const p = await w.product({ price: 1000 });
    const coupon = await w.db.coupon.create({ data: { code: 'LASTONE', type: 'PERCENT', value: 20, usageLimit: 1 } });
    const [a, b] = [await w.user(), await w.user()];
    for (const c of [a, b]) {
      await c.post('/cart/items', { variantId: p.variant.id });
      expect((await c.post('/cart/coupon', { code: 'LASTONE' })).body.discount).toBe('200.00');
    }
    const results = await Promise.all([a, b].map((c) => c.post('/orders', w.checkout(), w.key())));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const order = results.find((r) => r.status === 201)!.body;
    const winner = results[0]!.status === 201 ? a : b;
    expect(order).toMatchObject({ discountTotal: '200.00', couponCode: 'LASTONE', total: '899.00' });
    expect((await w.db.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).usedCount).toBe(1);
    await winner.post(`/orders/${order.id}/cancel`, { reason: 'Changed my mind' });
    expect((await w.db.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).usedCount).toBe(0);
  });
  it('honours the per-customer limit', async () => {
    const p = await w.product({ price: 1000 });
    await w.db.coupon.create({ data: { code: 'ONCEEACH', type: 'PERCENT', value: 20, perUserLimit: 1 } });
    const c = await w.user();
    await c.post('/cart/items', { variantId: p.variant.id });
    await c.post('/cart/coupon', { code: 'ONCEEACH' });
    await c.post('/orders', w.checkout(), w.key());
    await c.post('/cart/items', { variantId: p.variant.id });
    expect((await c.post('/cart/coupon', { code: 'ONCEEACH' })).body.message).toBe('You have already used that coupon');
  });
});

describe('cash on delivery', () => {
  it('waits for the signed link in the email, then confirms once', async () => {
    const c = await w.user();
    const p = await w.product({ stock: 4 });
    const order = await w.order(c, [{ variantId: p.variant.id, quantity: 2 }], { contact: { name: 'Asha Verma', email: c.email, phone: '9876543210' } });
    const { confirmUrl } = await w.email(c.email, 'codConfirm');
    const token = new URL(confirmUrl).searchParams.get('token')!;
    const visitor = w.guest();
    expect((await visitor.post('/orders/confirm-cod', { token: `${token}x` })).body.code).toBe('LINK_EXPIRED');
    expect((await visitor.post('/orders/confirm-cod', { token })).body).toEqual({ number: order.number, orderId: order.id });
    expect((await visitor.post('/orders/confirm-cod', { token })).status).toBe(200);
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 2, reserved: 0 });
    expect(await w.emails(c.email, 'orderConfirmed')).toBe(1);
    expect((await c.get(`/orders/${order.id}`)).body).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'COD_DUE' });
    expect((await w.db.product.findUniqueOrThrow({ where: { id: p.id } })).soldCount).toBe(2);
  });

  it('is only paid once staff say the cash was collected', async () => {
    const [c, staff] = [await w.user(), await w.user('ORDER_MANAGER')];
    const p = await w.product();
    const { id } = await w.order(c, [{ variantId: p.variant.id }]);
    await w.advance(staff, id, 'OUT_FOR_DELIVERY');
    expect((await staff.patch(`/admin/orders/${id}/status`, { status: 'DELIVERED' })).body.fields).toHaveProperty('codCollected');
    expect((await c.get(`/orders/${id}`)).body.paymentStatus).toBe('COD_DUE');
    expect((await staff.patch(`/admin/orders/${id}/status`, { status: 'DELIVERED', codCollected: true })).body).toMatchObject({ status: 'DELIVERED', paymentStatus: 'PAID' });
  });

  it('closes an order nobody confirmed and gives the items back', async () => {
    const c = await w.user();
    const p = await w.product({ stock: 2 });
    const { id } = await w.order(c, [{ variantId: p.variant.id, quantity: 2 }]);
    await w.service(OrdersService).expireStale();
    expect((await c.get(`/orders/${id}`)).body.status).toBe('PENDING');
    await w.db.order.update({ where: { id }, data: { reservationExpiresAt: new Date(Date.now() - 1000) } });
    await w.service(OrdersService).expireStale();
    expect((await c.get(`/orders/${id}`)).body).toMatchObject({ status: 'CANCELLED', cancelReason: 'Cash on delivery was not confirmed in time' });
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 2, reserved: 0 });
    expect((await c.get('/cart')).body.itemCount).toBe(2);
  });
});

describe('order status', () => {
  it('moves one step at a time and keeps the customer informed', async () => {
    const [c, staff] = [await w.user(), await w.user('ORDER_MANAGER')];
    const p = await w.product();
    const { id } = await w.order(c, [{ variantId: p.variant.id }], { contact: { name: 'Asha Verma', email: c.email, phone: '9876543210' } });
    const set = (body: object) => staff.patch(`/admin/orders/${id}/status`, body);
    for (const status of ['SHIPPED', 'DELIVERED', 'REFUNDED', 'RETURNED', 'PENDING']) expect((await set({ status, carrier: 'X', trackingNumber: '1' })).status).toBe(409);
    await w.advance(staff, id, 'PACKED');
    expect(Object.keys((await set({ status: 'SHIPPED' })).body.fields).sort()).toEqual(['carrier', 'trackingNumber']);
    expect((await set({ status: 'SHIPPED', carrier: 'BlueRoute', trackingNumber: 'BR-1', trackingUrl: 'https://track.example/BR-1' })).body.nextStatus).toBe('OUT_FOR_DELIVERY');
    await w.advance(staff, id, 'DELIVERED');
    const seen = (await c.get(`/orders/${id}`)).body;
    expect(seen.events.map((e: { status: string | null }) => e.status).filter(Boolean)).toEqual(['PENDING', 'CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    expect(seen.shipments).toMatchObject([{ carrier: 'BlueRoute', trackingNumber: 'BR-1', deliveredAt: expect.any(String) }]);
    for (const t of ['orderConfirmed', 'orderShipped', 'orderDelivered']) expect([t, await w.emails(c.email, t)]).toEqual([t, 1]);
    expect((await c.get('/notifications')).body.unread).toBeGreaterThan(2);
  });

  it('cancels while it still can, and restocks', async () => {
    const [c, staff] = [await w.user(), await w.user('ORDER_MANAGER')];
    const p = await w.product({ stock: 5 });
    const { id } = await w.order(c, [{ variantId: p.variant.id, quantity: 3 }]);
    await w.advance(staff, id, 'PROCESSING');
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 2, reserved: 0 });
    expect((await c.post(`/orders/${id}/cancel`, { reason: 'Found it elsewhere' })).body).toMatchObject({ status: 'CANCELLED', canCancel: false });
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 5, reserved: 0 });
    expect((await c.post(`/orders/${id}/cancel`, { reason: 'Again please' })).status).toBe(409);
    expect((await w.db.product.findUniqueOrThrow({ where: { id: p.id } })).soldCount).toBe(0);

    const second = await w.order(c, [{ variantId: p.variant.id }]);
    await w.advance(staff, second.id, 'OUT_FOR_DELIVERY');
    expect((await staff.patch(`/admin/orders/${second.id}/status`, { status: 'CANCELLED' })).body.fields).toHaveProperty('note');
    expect((await staff.patch(`/admin/orders/${second.id}/status`, { status: 'CANCELLED', note: 'Address unreachable' })).body.status).toBe('CANCELLED');

    const third = await w.order(c, [{ variantId: p.variant.id }]);
    await w.advance(staff, third.id, 'DELIVERED');
    expect((await c.post(`/orders/${third.id}/cancel`, { reason: 'Too late now' })).body.code).toBe('CANNOT_CANCEL');
  });

  it('turns a late cancellation into a request that staff answer', async () => {
    const [c, stranger, staff, support] = [await w.user(), await w.user(), await w.user('ORDER_MANAGER'), await w.user('SUPPORT_MANAGER')];
    const p = await w.product({ stock: 5 });
    const waiting = async () => (await staff.get('/admin/orders?status=CANCEL_REQUESTED&pageSize=50')).body.items.map((o: { id: string }) => o.id);
    const { id, number } = await w.order(c, [{ variantId: p.variant.id }], { contact: { name: 'Asha Verma', email: c.email, phone: '9876543210' } });
    expect((await c.get(`/orders/${id}`)).body).toMatchObject({ canCancel: true, canRequestCancel: false, cancelRequest: null });
    await w.advance(staff, id, 'PACKED');
    expect((await c.get(`/orders/${id}`)).body).toMatchObject({ canCancel: false, canRequestCancel: true });
    expect((await staff.post(`/admin/orders/${id}/decline-cancel`, { answer: 'Nobody asked' })).body.code).toBe('NO_REQUEST');

    expect((await stranger.post(`/orders/${id}/cancel`, { reason: 'Not mine' })).status).toBe(404);
    const asked = (await c.post(`/orders/${id}/cancel`, { reason: 'Wrong colour' })).body;
    expect(asked).toMatchObject({ status: 'PACKED', canRequestCancel: false, cancelRequest: { reason: 'Wrong colour', answer: null, open: true } });
    expect((await c.post(`/orders/${id}/cancel`, { reason: 'Wrong colour' })).body.code).toBe('ALREADY_ASKED');
    expect(await w.stock(p.variant.id)).toEqual({ onHand: 4, reserved: 0 });
    expect((await staff.get('/notifications')).body.items[0]).toMatchObject({ title: `${number}: the customer wants to cancel`, body: 'Wrong colour', link: `/admin/orders/${id}` });
    expect(await waiting()).toContain(id);

    // The parcel stays until someone answers, and only staff who handle orders may.
    expect((await staff.get(`/admin/orders/${id}`)).body).toMatchObject({ nextStatus: null, canStaffCancel: true });
    expect((await staff.patch(`/admin/orders/${id}/status`, { status: 'SHIPPED', carrier: 'BlueRoute', trackingNumber: 'BR-2' })).body.code).toBe('CANCEL_REQUESTED');
    expect((await support.post(`/admin/orders/${id}/decline-cancel`, { answer: 'Let me try' })).status).toBe(403);
    expect((await staff.post(`/admin/orders/${id}/decline-cancel`, { answer: '' })).body.fields).toHaveProperty('answer');
    const declined = (await staff.post(`/admin/orders/${id}/decline-cancel`, { answer: 'The courier has already collected it.' })).body;
    expect(declined).toMatchObject({ status: 'PACKED', nextStatus: 'SHIPPED', cancelRequest: { open: false, answer: 'The courier has already collected it.' } });
    expect((await w.email(c.email, 'orderUpdate')).detail).toBe('The courier has already collected it.');
    expect((await c.get('/notifications')).body.items[0].title).toBe('We could not cancel your order');
    expect((await c.get(`/orders/${id}`)).body.events.map((e: { message: string }) => e.message)).toEqual(expect.arrayContaining(['Cancellation requested: Wrong colour', 'Cancellation not possible: The courier has already collected it.']));
    expect((await c.post(`/orders/${id}/cancel`, { reason: 'Please' })).body.code).toBe('ALREADY_ASKED');
    expect(await waiting()).not.toContain(id);
    expect(await w.db.auditLog.count({ where: { entityId: id, action: 'order.cancel_declined' } })).toBe(1);

    // Agreeing is an ordinary cancellation. A parcel that arrives first settles the question as well.
    const [agreed, arrived] = [await w.order(c, [{ variantId: p.variant.id }]), await w.order(c, [{ variantId: p.variant.id }])];
    for (const o of [agreed, arrived]) {
      await w.advance(staff, o.id, 'SHIPPED');
      await c.post(`/orders/${o.id}/cancel`, { reason: 'Changed my mind' });
    }
    expect((await staff.get('/admin/dashboard')).body.attention.cancelRequests).toBeGreaterThanOrEqual(2);
    expect((await staff.patch(`/admin/orders/${agreed.id}/status`, { status: 'CANCELLED', note: 'Cancelled at your request' })).body).toMatchObject({ status: 'CANCELLED', cancelRequest: { open: false } });
    await w.advance(staff, arrived.id, 'DELIVERED');
    expect((await c.get(`/orders/${arrived.id}`)).body).toMatchObject({ canReturn: true, canRequestCancel: false, cancelRequest: { open: false, answer: null } });
    const left = await waiting();
    expect(left).not.toContain(agreed.id);
    expect(left).not.toContain(arrived.id);
  });

  it('explains every stock movement', async () => {
    const [c, staff, keeper] = [await w.user(), await w.user('ORDER_MANAGER'), await w.user('INVENTORY_MANAGER')];
    const p = await w.product({ stock: 5 });
    const { id, number } = await w.order(c, [{ variantId: p.variant.id }]);
    await w.advance(staff, id, 'CONFIRMED');
    await keeper.patch(`/admin/inventory/${p.variant.id}`, { delta: 10, reason: 'Delivery from supplier' });
    expect((await keeper.patch(`/admin/inventory/${p.variant.id}`, { delta: -500, reason: 'Typo' })).status).toBe(409);
    const { items } = (await keeper.get(`/admin/inventory/movements?variantId=${p.variant.id}`)).body;
    expect(items.map((m: Record<string, unknown>) => [m.type, m.onHandAfter, m.reservedAfter, m.orderNumber])).toEqual([['RECEIPT', 14, 0, null], ['SALE', 4, 0, number], ['RESERVATION', 5, 1, number]]);
  });

  it('writes an invoice PDF once the order is confirmed', async () => {
    const [c, staff] = [await w.user(), await w.user('ORDER_MANAGER')];
    const p = await w.product();
    const { id, number } = await w.order(c, [{ variantId: p.variant.id }]);
    expect((await c.get(`/orders/${id}/invoice`)).status).toBe(409);
    await w.advance(staff, id, 'CONFIRMED');
    const pdf = await c.get<Buffer>(`/orders/${id}/invoice`);
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect(pdf.headers.get('content-disposition')).toContain(number);
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await staff.get(`/admin/orders/${id}/invoice`)).status).toBe(200);
  });
});

describe('returns and exchanges', () => {
  const delivered = async (over: { price?: number; quantity?: number } = {}) => {
    const [c, staff] = [await w.user(), await w.user('ORDER_MANAGER')];
    const p = await w.product({ stock: 10, variants: [{ size: 'S', price: over.price ?? 1000, stock: 10 }, { size: 'M', price: over.price ?? 1000, stock: 10 }, { size: 'XL', price: 1500, stock: 10 }] });
    const order = await w.order(c, [{ variantId: p.variant.id, quantity: over.quantity ?? 2 }]);
    await w.advance(staff, order.id, 'DELIVERED');
    return { c, staff, p, order: (await c.get(`/orders/${order.id}`)).body };
  };
  const ask = (item: { id: string }, over: object = {}) => ({ type: 'RETURN', reason: 'Not as described', items: [{ orderItemId: item.id, quantity: 1 }], ...over });

  it('takes a return from request to refund', async () => {
    const { c, staff, p, order } = await delivered();
    expect(order.canReturn).toBe(true);
    const item = order.items[0];
    expect((await c.post(`/orders/${order.id}/returns`, ask(item, { items: [{ orderItemId: item.id, quantity: 3 }] }))).status).toBe(400);
    expect((await c.post(`/orders/${order.id}/returns`, ask(item))).body).toMatchObject({ status: 'RETURN_REQUESTED', canReturn: false, returns: [{ status: 'REQUESTED' }] });
    const request = (await staff.get('/admin/returns?status=REQUESTED')).body.items.find((r: { orderId: string }) => r.orderId === order.id);
    const decide = (body: object) => staff.patch(`/admin/returns/${request.id}`, body);
    expect((await decide({ status: 'RECEIVED' })).status).toBe(409);
    await decide({ status: 'APPROVED' });
    expect((await decide({ status: 'RECEIVED' })).body.status).toBe('RETURNED');
    expect((await w.stock(p.variant.id)).onHand).toBe(9);
    expect((await decide({ status: 'COMPLETED' })).body.code).toBe('NEEDS_REFUND');

    const refund = (body: object, key = w.key()) => staff.post(`/payments/${order.id}/refund`, body, key);
    expect((await refund({ amount: 1000, reason: 'Returned' })).body.code).toBe('STEP_UP_REQUIRED');
    await w.stepUp(staff);
    expect((await refund({ amount: 99_999, reason: 'Returned' })).body.code).toBe('REFUND_AMOUNT');
    const key = w.key();
    const [one, two] = [await refund({ amount: 1000, reason: 'Returned' }, key), await refund({ amount: 1000, reason: 'Returned' }, key)];
    expect(one.body).toMatchObject({ status: 'PROCESSED', amount: '1000.00' });
    expect(two.body.id).toBe(one.body.id);
    expect((await c.get(`/orders/${order.id}`)).body).toMatchObject({ status: 'REFUNDED', paymentStatus: 'PARTIALLY_REFUNDED', refundedTotal: '1000.00', returns: [{ status: 'COMPLETED' }] });
  });

  it('swaps for another size of the same price', async () => {
    const { c, staff, p, order } = await delivered();
    const item = order.items[0];
    const swap = (variant: { id: string } | undefined) => ask(item, { type: 'EXCHANGE', reason: 'Size or fit', items: [{ orderItemId: item.id, quantity: 1, exchangeVariantId: variant?.id }] });
    expect((await c.post(`/orders/${order.id}/returns`, swap(undefined))).body.code).toBe('EXCHANGE');
    expect((await c.post(`/orders/${order.id}/returns`, swap(p.variants[2]))).body.message).toMatch(/same price/);
    expect((await c.post(`/orders/${order.id}/returns`, swap((await w.product()).variant))).body.code).toBe('EXCHANGE');
    const { returns } = (await c.post(`/orders/${order.id}/returns`, swap(p.variants[1]))).body;
    const decide = (body: object) => staff.patch(`/admin/returns/${returns[0].id}`, body);
    await decide({ status: 'APPROVED' });
    await decide({ status: 'RECEIVED', restock: false });
    expect((await w.stock(p.variant.id)).onHand).toBe(8);
    expect(Object.keys((await decide({ status: 'COMPLETED' })).body.fields).sort()).toEqual(['carrier', 'trackingNumber']);
    expect((await decide({ status: 'COMPLETED', carrier: 'BlueRoute', trackingNumber: 'BR-2' })).body).toMatchObject({ status: 'DELIVERED' });
    expect((await w.stock(p.variants[1]!.id)).onHand).toBe(9);
    expect((await c.get(`/orders/${order.id}`)).body.shipments.map((s: { kind: string }) => s.kind)).toEqual(['OUTBOUND', 'REPLACEMENT']);
  });

  it('refuses late requests and needs a reason to decline', async () => {
    const { c, staff, order } = await delivered();
    const { returns } = (await c.post(`/orders/${order.id}/returns`, ask(order.items[0]))).body;
    expect((await staff.patch(`/admin/returns/${returns[0].id}`, { status: 'REJECTED' })).body.fields).toHaveProperty('note');
    expect((await staff.patch(`/admin/returns/${returns[0].id}`, { status: 'REJECTED', note: 'Seal was broken' })).body.status).toBe('DELIVERED');
    await w.db.order.update({ where: { id: order.id }, data: { deliveredAt: new Date(Date.now() - 8 * 86_400_000) } });
    expect((await c.post(`/orders/${order.id}/returns`, ask(order.items[0]))).body.code).toBe('RETURN_WINDOW');
  });
});
