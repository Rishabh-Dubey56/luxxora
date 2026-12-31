import { readdir, readFile, rm } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EmailService } from '../src/notifications/email.service.js';
import { World } from './helpers.js';

let w: World;
beforeAll(async () => void (w = await World.boot()));
afterAll(() => w.close());

const review = { rating: 5, title: 'Lovely sound', body: 'Clear and comfortable for a whole working day.' };

describe('reviews', () => {
  it('come from people who received the product, once, and wait for approval', async () => {
    const [c, stranger, staff, orders] = [await w.user(), await w.user(), await w.user('SUPPORT_MANAGER'), await w.user('ORDER_MANAGER')];
    const p = await w.product();
    const path = `/products/${p.slug}/reviews`;
    expect((await w.guest().get(`${path}/eligibility`)).body.reason).toBe('SIGN_IN');
    expect((await stranger.get(`${path}/eligibility`)).body.reason).toBe('NOT_PURCHASED');
    expect((await stranger.post(path, review)).status).toBe(403);
    const { id } = await w.order(c, [{ variantId: p.variant.id }]);
    expect((await c.get(`${path}/eligibility`)).body.reason).toBe('NOT_DELIVERED');
    await w.advance(orders, id, 'DELIVERED');
    expect((await c.post(path, { rating: 6, title: '', body: 'short' })).status).toBe(400);
    for (const url of ['https://evil.example/reviews/x.png', '/media/catalog/x.webp', '/media/reviews/../catalog/x.webp']) expect((await c.post(path, { ...review, images: [url] })).body.code).toBe('IMAGES');
    expect((await c.post(path, { ...review, isVerifiedPurchase: true, status: 'APPROVED' })).body).toEqual({ status: 'PENDING' });
    expect((await c.post(path, review)).body.code).toBe('ALREADY_REVIEWED');
    expect((await w.guest().get(path)).body).toMatchObject({ total: 0, summary: { count: 0 } });

    const [row] = (await staff.get('/admin/reviews?status=PENDING')).body.items.filter((r: { product: { id: string } }) => r.product.id === p.id);
    expect((await staff.patch(`/admin/reviews/${row.id}`, { isFeatured: true })).body.code).toBe('NOT_APPROVED');
    await staff.patch(`/admin/reviews/${row.id}`, { status: 'APPROVED' });
    expect((await w.guest().get(path)).body).toMatchObject({ items: [{ author: 'Test P.', isVerifiedPurchase: true }], summary: { average: 5, count: 1, distribution: [0, 0, 0, 0, 1] } });
    expect((await w.guest().get(`/products/${p.slug}`)).body).toMatchObject({ ratingAvg: 5, ratingCount: 1 });

    expect((await stranger.post(`/reviews/${row.id}/helpful`)).body).toEqual({ helpfulCount: 1, votedHelpful: true });
    expect((await stranger.post(`/reviews/${row.id}/helpful`)).body).toEqual({ helpfulCount: 0, votedHelpful: false });
    expect((await c.post(`/reviews/${row.id}/helpful`)).body.code).toBe('OWN_REVIEW');
    expect((await w.guest().post(`/reviews/${row.id}/helpful`)).status).toBe(401);

    await staff.patch(`/admin/reviews/${row.id}`, { status: 'REJECTED', note: 'Off topic' });
    expect((await w.guest().get(`/products/${p.slug}`)).body).toMatchObject({ ratingAvg: 0, ratingCount: 0 });
  });
});

describe('newsletter', () => {
  it('needs a confirmed address and can be left with one link', async () => {
    const g = w.guest();
    const email = 'reader@example.com';
    for (let i = 0; i < 3; i++) expect((await g.post('/newsletter/subscribe', { email })).body).toEqual({ ok: true });
    expect(await w.emails(email, 'newsletterConfirm')).toBe(1);
    const token = new URL((await w.email(email, 'newsletterConfirm')).url).searchParams.get('token')!;
    expect((await g.post('/newsletter/confirm', { token: `${token.slice(0, -4)}aaaa` })).status).toBe(400);
    const { unsubscribeToken } = (await g.post('/newsletter/confirm', { token })).body;
    const editor = await w.user('ADMIN');
    expect((await editor.get('/admin/subscribers?q=reader')).body.items).toMatchObject([{ email, status: 'SUBSCRIBED' }]);
    const csv = (await editor.get('/admin/subscribers/export')).body.toString();
    expect(csv).toContain(email);
    // A confirm link cannot be used to leave, and the other way round.
    expect((await g.post('/newsletter/unsubscribe', { token })).status).toBe(400);
    expect((await g.post('/newsletter/unsubscribe', { token: unsubscribeToken })).status).toBe(200);
    expect((await editor.get('/admin/subscribers/export')).body.toString()).not.toContain(email);
  });
});

describe('support', () => {
  it('opens a request and answers by email', async () => {
    const [g, staff] = [w.guest(), await w.user('SUPPORT_MANAGER')];
    const ask = { name: 'Asha', email: 'asha.asks@example.com', topic: 'Payment', subject: 'Charged twice?', message: 'I think I was charged twice for one order.' };
    expect((await g.post('/support/tickets', { ...ask, message: 'short' })).body.fields).toHaveProperty('message');
    const { number } = (await g.post('/support/tickets', ask)).body;
    expect(await w.emails(ask.email, 'ticketReceived')).toBe(1);
    const [row] = (await staff.get(`/admin/tickets?q=${number}`)).body.items;
    const t = (await staff.post(`/admin/tickets/${row.id}/reply`, { body: 'We looked, and only one payment was taken.', resolve: true })).body;
    expect(t).toMatchObject({ status: 'RESOLVED', messages: [{ author: 'CUSTOMER' }, { author: 'STAFF' }] });
    expect((await w.email(ask.email, 'ticketReply')).body).toContain('only one payment');
  });
});

describe('homepage content', () => {
  it('shows what staff set, within its dates', async () => {
    const editor = await w.user('ADMIN');
    const p = await w.product();
    const banner = { placement: 'HERO', title: 'Hero headline', productId: p.id };
    const live = (await editor.post('/admin/banners', banner)).body;
    await editor.post('/admin/banners', { ...banner, title: 'Not yet', startsAt: new Date(Date.now() + 86_400_000) });
    expect((await editor.post('/admin/banners', { ...banner, ctaHref: 'javascript:alert(1)' })).status).toBe(400);
    const home = (await w.guest().get('/content/home')).body;
    expect(home.hero.map((h: { title: string }) => h.title)).toEqual(['Hero headline']);
    expect(home.hero[0].product.slug).toBe(p.slug);
    await editor.del(`/admin/banners/${live.id}`);
    expect((await w.guest().get('/content/home')).body.hero).toEqual([]);

    const sections = (await editor.get('/admin/home-sections')).body;
    const trending = sections.find((s: { type: string }) => s.type === 'TRENDING');
    await editor.patch(`/admin/home-sections/${trending.id}`, { title: 'Hot right now', isActive: true, sortOrder: 0, config: { productIds: [p.id] } });
    const first = (await w.guest().get('/content/home')).body.sections.find((s: { type: string }) => s.type === 'TRENDING');
    expect(first).toMatchObject({ title: 'Hot right now', products: [{ id: p.id }] });
  });
});

describe('dashboard', () => {
  it('adds up real payments, orders and refunds', async () => {
    const [c, staff] = [await w.user(), await w.user('ADMIN')];
    const before = (await staff.get('/admin/dashboard')).body;
    const p = await w.product({ price: 3000, stock: 9 });
    // The list holds the eight scarcest variants, then by SKU, and other tests sell out products as well.
    await w.db.productVariant.update({ where: { id: p.variant.id }, data: { sku: `00-${p.variant.id}` } });
    const paid = await w.order(c, [{ variantId: p.variant.id, quantity: 9 }]);
    await w.advance(staff, paid.id, 'DELIVERED');
    const other = await w.product({ price: 100 });
    const gone = await w.order(c, [{ variantId: other.variant.id }]);
    await c.post(`/orders/${gone.id}/cancel`, { reason: 'Changed my mind' });
    await w.stepUp(staff);
    await staff.post(`/payments/${paid.id}/refund`, { amount: 500, reason: 'Goodwill' }, w.key());
    const after = (await staff.get('/admin/dashboard')).body;
    expect(Number(after.revenue.current) - Number(before.revenue.current)).toBe(26_500);
    expect(after.orders.current - before.orders.current).toBe(2);
    expect(after.cancelledOrders - before.cancelledOrders).toBe(1);
    expect(after.series).toHaveLength(30);
    expect(after.series.reduce((s: number, d: { revenue: number }) => s + d.revenue, 0)).toBe(Number(after.revenue.current));
    expect(after.bestSellers[0]).toMatchObject({ productId: p.id, units: 9, revenue: '27000.00' });
    expect(after.lowStock.map((l: { variantId: string }) => l.variantId)).toContain(p.variant.id);
    const row = (await staff.get(`/admin/customers?q=${c.email}`)).body.items[0];
    expect(row).toMatchObject({ orderCount: 2, totalSpent: '26500.00' });
  });
});

describe('email delivery', () => {
  it('sends each message once, even with two workers, and forgets its contents', async () => {
    const dir = process.env.MAIL_FILE_DIR!;
    await rm(dir, { recursive: true, force: true });
    const { email } = await w.user();
    const mail = w.service(EmailService);
    for (let i = 0; i < 3; i++) await mail.enqueue(w.db, { to: email, template: 'welcome', data: { name: '<b>Asha</b>', url: 'http://shop.test/shop' }, dedupeKey: `once:${email}` });
    const second = new EmailService((mail as unknown as { env: never }).env, (mail as unknown as { logger: never }).logger, w.db);
    await Promise.all([mail.drain(), second.drain()]);
    await mail.drain();
    const files = (await readdir(dir)).filter((f) => f.includes(email) && f.endsWith('.html'));
    expect(files).toHaveLength(1);
    const html = await readFile(`${dir}/${files[0]}`, 'utf8');
    expect(html).toContain('&lt;b&gt;Asha&lt;/b&gt;');
    expect(html).toContain('/brand/logo-email.png');
    expect(await w.db.emailMessage.findFirstOrThrow({ where: { to: email } })).toMatchObject({ status: 'SENT', payloadEnc: null, attempts: 1 });
  });

  it('retries later after a failure and gives up in the end', async () => {
    const { email } = await w.user();
    const mail = w.service(EmailService);
    await mail.enqueue(w.db, { to: email, template: 'welcome', data: { name: 'Asha', url: 'x' } });
    const row = await w.db.emailMessage.findFirstOrThrow({ where: { to: email } });
    await w.db.emailMessage.update({ where: { id: row.id }, data: { payloadEnc: 'broken' } });
    await mail.drain();
    const failed = await w.db.emailMessage.findUniqueOrThrow({ where: { id: row.id } });
    expect(failed.status).toBe('PENDING');
    expect(failed.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 30_000);
    await w.db.emailMessage.update({ where: { id: row.id }, data: { attempts: 5, nextAttemptAt: new Date(0) } });
    await mail.drain();
    expect((await w.db.emailMessage.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('FAILED');
  });
});
