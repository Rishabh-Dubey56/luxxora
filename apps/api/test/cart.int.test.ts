import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, World } from './helpers.js';

let w: World;
beforeAll(async () => void (w = await World.boot()));
afterAll(() => w.close());

const missing = '01890000-0000-7000-8000-000000000000';
const coupon = (over: Record<string, unknown> = {}) => w.db.coupon.create({ data: { code: `C${crypto.randomUUID().slice(0, 8)}`.toUpperCase(), type: 'PERCENT', value: 10, ...over } });

describe('cart', () => {
  it('keeps a guest cart in the database and moves it to the account on sign-in', async () => {
    const [a, b] = [await w.product({ price: 500 }), await w.product({ price: 300 })];
    const member = await w.user();
    await member.post('/cart/items', { variantId: a.variant.id, quantity: 2 });

    const guest = w.guest();
    expect((await guest.get('/cart')).body).toMatchObject({ lines: [], itemCount: 0, total: '0.00' });
    await guest.post('/cart/items', { variantId: a.variant.id, quantity: 3 });
    const cart = (await guest.post('/cart/items', { variantId: b.variant.id })).body;
    expect(cart).toMatchObject({ itemCount: 4, subtotal: '1800.00', shipping: '99.00', total: '1899.00' });

    await guest.post('/auth/login', { email: member.email, password: PASSWORD });
    const merged = (await guest.get('/cart')).body;
    expect(Object.fromEntries(merged.lines.map((l: { variantId: string; quantity: number }) => [l.variantId, l.quantity]))).toEqual({ [a.variant.id]: 5, [b.variant.id]: 1 });
    expect(await w.db.cart.count({ where: { userId: member.userId } })).toBe(1);
    // The other device sees the same cart.
    expect((await member.get('/cart')).body.itemCount).toBe(6);
  });

  it('respects stock and the per-item limit', async () => {
    const [few, many, none] = [await w.product({ stock: 3 }), await w.product({ stock: 100 }), await w.product({ stock: 0 })];
    const c = w.guest();
    expect((await c.post('/cart/items', { variantId: few.variant.id, quantity: 4 })).body).toMatchObject({ code: 'OUT_OF_STOCK', message: 'Only 3 left in stock' });
    expect((await c.post('/cart/items', { variantId: none.variant.id })).status).toBe(409);
    expect((await c.post('/cart/items', { variantId: many.variant.id, quantity: 11 })).status).toBe(400);
    await c.post('/cart/items', { variantId: many.variant.id, quantity: 8 });
    expect((await c.post('/cart/items', { variantId: many.variant.id, quantity: 3 })).body.code).toBe('QUANTITY_LIMIT');
    expect((await c.post('/cart/items', { variantId: missing })).status).toBe(404);
    for (const quantity of [0, -1, 1.5, 'x']) expect((await c.post('/cart/items', { variantId: many.variant.id, quantity })).status).toBe(400);
  });

  it('changes and removes lines', async () => {
    const p = await w.product({ price: 250 });
    const c = w.guest();
    const line = (await c.post('/cart/items', { variantId: p.variant.id })).body.lines[0];
    expect((await c.patch(`/cart/items/${line.id}`, { quantity: 4 })).body.subtotal).toBe('1000.00');
    expect((await c.del(`/cart/items/${line.id}`)).body.lines).toEqual([]);
    expect((await c.del(`/cart/items/${line.id}`)).status).toBe(404);
  });

  it('always reprices from the database and says when a price moved', async () => {
    const p = await w.product({ price: 1000 });
    const c = w.guest();
    const added = await c.post('/cart/items', { variantId: p.variant.id, price: 1, unitPrice: '1.00' });
    expect(added.body.subtotal).toBe('1000.00');
    await w.db.productVariant.update({ where: { id: p.variant.id }, data: { price: 1200 } });
    expect((await c.get('/cart')).body.lines[0]).toMatchObject({ unitPrice: '1200.00', previousPrice: '1000.00' });
  });

  it('keeps a line that can no longer be bought, without charging for it', async () => {
    const [gone, fine] = [await w.product({ price: 700 }), await w.product({ price: 100 })];
    const c = w.guest();
    await c.post('/cart/items', { variantId: gone.variant.id });
    await c.post('/cart/items', { variantId: fine.variant.id });
    await w.db.product.update({ where: { id: gone.id }, data: { status: 'ARCHIVED' } });
    expect((await c.get('/cart')).body).toMatchObject({ hasIssues: true, subtotal: '100.00', lines: [{ issue: 'UNAVAILABLE' }, { issue: null }] });
  });

  it('waives delivery above the threshold', async () => {
    const p = await w.product({ price: 1000 });
    const c = w.guest();
    expect((await c.post('/cart/items', { variantId: p.variant.id })).body).toMatchObject({ shipping: '99.00', freeShippingGap: '999.00' });
    expect((await c.post('/cart/items', { variantId: p.variant.id })).body).toMatchObject({ shipping: '0.00', freeShippingGap: null });
  });
});

describe('coupons in the cart', () => {
  it('applies, explains and removes', async () => {
    const p = await w.product({ price: 1000 });
    const c = w.guest();
    const ten = await coupon({ minOrderAmount: 1500 });
    expect((await c.post('/cart/coupon', { code: ten.code })).body.code).toBe('EMPTY_CART');
    await c.post('/cart/items', { variantId: p.variant.id });
    expect((await c.post('/cart/coupon', { code: ten.code })).body.fields.code).toMatch(/Spend ₹1,500/);
    await c.post('/cart/items', { variantId: p.variant.id });
    expect((await c.post('/cart/coupon', { code: ten.code.toLowerCase() })).body).toMatchObject({ discount: '200.00', coupon: { code: ten.code } });
    // Dropping below the minimum keeps the code but stops the discount and says why.
    const line = (await c.get('/cart')).body.lines[0];
    expect((await c.patch(`/cart/items/${line.id}`, { quantity: 1 })).body).toMatchObject({ discount: '0.00', coupon: null, couponIssue: expect.stringContaining('1,500') });
    expect((await c.del('/cart/coupon')).body).toMatchObject({ coupon: null, couponIssue: null });
  });

  it('refuses unknown, inactive, future, expired and used-up codes', async () => {
    const p = await w.product();
    const c = w.guest();
    await c.post('/cart/items', { variantId: p.variant.id });
    const day = 86_400_000;
    const bad = await Promise.all([coupon({ isActive: false }), coupon({ startsAt: new Date(Date.now() + day) }), coupon({ expiresAt: new Date(Date.now() - day) }), coupon({ usageLimit: 1, usedCount: 1 }), coupon({ products: { connect: { id: (await w.product()).id } } })]);
    for (const code of ['NOPE99', ...bad.map((b) => b.code)]) expect((await c.post('/cart/coupon', { code })).status).toBe(400);
  });
});

describe('wishlist', () => {
  it('saves products for guests, merges on sign-in and shows stock', async () => {
    const [a, b] = [await w.product(), await w.product({ stock: 0 })];
    await w.db.product.update({ where: { id: b.id }, data: { inStock: false } });
    const member = await w.user();
    await member.post('/wishlist', { productId: a.id });
    const guest = w.guest();
    await guest.post('/wishlist', { productId: a.id });
    await guest.post('/wishlist', { productId: b.id });
    expect((await guest.post('/wishlist', { productId: b.id })).body.productIds).toHaveLength(2);
    await guest.post('/auth/login', { email: member.email, password: PASSWORD });
    const list = (await member.get('/wishlist')).body;
    expect(list.productIds.sort()).toEqual([a.id, b.id].sort());
    expect(list.items.find((i: { id: string }) => i.id === b.id).inStock).toBe(false);
    expect((await member.del(`/wishlist/${a.id}`)).body.productIds).toEqual([b.id]);
    expect((await member.post('/wishlist', { productId: missing })).status).toBe(404);
  });
});
