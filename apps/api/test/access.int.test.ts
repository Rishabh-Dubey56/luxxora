import type { PermissionKey, RoleKey } from '@luxora/shared-types';
import { ROLE_DEFINITIONS } from '@luxora/shared-types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApi } from '../src/docs/document.js';
import { Client, PASSWORD, World } from './helpers.js';

let w: World;
const STOREFRONT_SECRET = 'shared-only-with-the-storefront-in-tests';
beforeAll(async () => void (w = await World.boot({ STOREFRONT_SECRET })));
afterAll(() => w.close());

const ID = '01890000-0000-7000-8000-000000000000';

describe('back office access', () => {
  it('refuses every admin route to guests and customers', async () => {
    const doc = buildOpenApi(w.app);
    const routes = Object.entries(doc.paths).flatMap(([path, ops]) => Object.keys(ops).map((method) => ({ method: method.toUpperCase(), path: path.replace('/api/v1', '').replace(/\{\w+\}/g, ID) })));
    const admin = routes.filter((r) => r.path.startsWith('/admin') || (r.method !== 'GET' && /^\/(products|categories|brands)(\/[0-9a-f-]+)?$/.test(r.path)) || /^\/(brands|categories)\/all$/.test(r.path) || r.path.endsWith('/refund'));
    expect(admin.length).toBeGreaterThan(55);
    const guest = w.guest();
    const customer = await w.user();
    const wrong: string[] = [];
    for (const { method, path } of admin) {
      const body = method === 'GET' ? undefined : {};
      const [a, b] = [await guest.send(method, path, body), await customer.send(method, path, body)];
      if (a.status !== 401 || b.status !== 403) wrong.push(`${method} ${path}: guest ${a.status}, customer ${b.status}`);
    }
    expect(wrong).toEqual([]);
  });

  const probes: [string, string, PermissionKey][] = [
    ['GET', '/admin/dashboard', 'dashboard:read'], ['GET', '/admin/products', 'products:read'], ['POST', '/products', 'products:write'], ['POST', '/categories', 'categories:write'], ['GET', '/admin/inventory', 'inventory:read'],
    ['PATCH', `/admin/inventory/${ID}`, 'inventory:write'], ['GET', '/admin/orders', 'orders:read'], ['PATCH', `/admin/orders/${ID}/status`, 'orders:write'], ['POST', `/payments/${ID}/refund`, 'orders:refund'], ['GET', '/admin/customers', 'customers:read'],
    ['POST', `/admin/customers/${ID}/suspend`, 'customers:write'], ['POST', '/admin/coupons', 'coupons:write'], ['GET', '/admin/banners', 'content:write'], ['GET', '/admin/reviews', 'reviews:write'], ['GET', '/admin/tickets', 'support:write'], ['GET', '/admin/audit', 'audit:read'], ['GET', '/admin/staff', 'staff:write'],
  ];

  it.each(Object.keys(ROLE_DEFINITIONS).filter((r) => r !== 'CUSTOMER') as RoleKey[])('gives %s exactly its own permissions', async (role) => {
    const staff = await w.user(role);
    for (const [method, path, permission] of probes) {
      const r = await staff.send(method, path, method === 'GET' ? undefined : {});
      const allowed = ROLE_DEFINITIONS[role].permissions.includes(permission);
      // Allowed calls may still fail on the empty body or the step-up check, but never with FORBIDDEN.
      expect([path, r.body.code === 'FORBIDDEN']).toEqual([path, !allowed]);
    }
  });

  it('applies a role change at once', async () => {
    const boss = await w.user('SUPER_ADMIN');
    const person = await w.user();
    expect((await person.get('/admin/orders')).status).toBe(403);
    await w.stepUp(boss);
    expect((await boss.put(`/admin/staff/${person.userId}/roles`, { roles: ['ORDER_MANAGER'] })).status).toBe(200);
    expect((await person.get('/admin/orders')).status).toBe(200);
    await boss.put(`/admin/staff/${person.userId}/roles`, { roles: [] });
    expect((await person.get('/admin/orders')).status).toBe(403);
    const trail = await w.db.auditLog.findMany({ where: { action: 'staff.roles', entityId: person.userId }, orderBy: { createdAt: 'asc' } });
    expect(trail.map((t) => t.data)).toEqual([{ before: ['CUSTOMER'], after: ['CUSTOMER', 'ORDER_MANAGER'] }, { before: expect.any(Array), after: ['CUSTOMER'] }]);
  });

  it('asks for the password again before sensitive actions', async () => {
    const boss = await w.user('SUPER_ADMIN');
    const target = await w.user();
    const suspend = () => boss.post(`/admin/customers/${target.userId}/suspend`, { reason: 'Testing suspension' });
    expect((await suspend()).body.code).toBe('STEP_UP_REQUIRED');
    expect((await boss.post('/auth/step-up', { password: 'wrong-guess-1' })).body.code).toBe('NOT_CONFIRMED');
    await w.stepUp(boss);
    expect((await suspend()).body.status).toBe('SUSPENDED');
    expect((await target.get('/auth/me')).status).toBe(401);
    expect((await target.post('/auth/refresh')).status).toBe(401);
    expect((await boss.post(`/admin/customers/${target.userId}/restore`)).body.status).toBe('ACTIVE');
  });

  it('stops an Admin from acting on staff and protects the last Super Admin', async () => {
    const admin = await w.user('ADMIN');
    const boss = await w.user('SUPER_ADMIN');
    await w.stepUp(admin);
    await w.stepUp(boss);
    expect((await admin.post(`/admin/customers/${boss.userId}/suspend`, { reason: 'Take over' })).body.code).toBe('STAFF_ACCOUNT');
    expect((await admin.put(`/admin/staff/${admin.userId}/roles`, { roles: ['SUPER_ADMIN'] })).status).toBe(403);
    expect((await boss.put(`/admin/staff/${boss.userId}/roles`, { roles: [] })).body.code).toBe('SELF');
  });

  it('lets a Super Admin sign a staff member out everywhere', async () => {
    const [boss, admin, worker] = [await w.user('SUPER_ADMIN'), await w.user('ADMIN'), await w.user('ORDER_MANAGER')];
    const devices = async () => (await boss.get('/admin/staff')).body.find((s: { id: string }) => s.id === worker.userId).activeSessions;
    expect(await devices()).toBe(1);
    expect((await admin.del(`/admin/customers/${worker.userId}/sessions`)).body.code).toBe('STAFF_ACCOUNT');
    expect((await worker.get('/admin/orders')).status).toBe(200);
    expect((await boss.del(`/admin/customers/${worker.userId}/sessions`)).body).toEqual({ ended: 1 });
    expect((await worker.get('/admin/orders')).status).toBe(401);
    expect((await worker.post('/auth/refresh')).status).toBe(401);
    expect(await devices()).toBe(0);
  });

  it('keeps the audit log unchangeable, even for the database user', async () => {
    const row = await w.db.auditLog.create({ data: { action: 'test', entityType: 'Test' } });
    await expect(w.db.auditLog.update({ where: { id: row.id }, data: { action: 'changed' } })).rejects.toThrow();
    await expect(w.db.auditLog.delete({ where: { id: row.id } })).rejects.toThrow();
  });
});

describe('private data', () => {
  it("never shows one customer another's orders, addresses or cart", async () => {
    const owner = await w.user();
    const product = await w.product();
    const order = await w.order(owner, [{ variantId: product.variant.id }]);
    const address = (await owner.post('/account/addresses', { fullName: 'Asha Verma', phone: '9876543210', line1: '12 Residency Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560025' })).body;
    await owner.post('/cart/items', { variantId: product.variant.id });
    const line = (await owner.get('/cart')).body.lines[0];
    const thief: Client = await w.user();
    const tries = await Promise.all([
      thief.get(`/orders/${order.id}`), thief.post(`/orders/${order.id}/cancel`, { reason: 'Not mine' }), thief.get(`/orders/${order.id}/invoice`), thief.post(`/orders/${order.id}/confirm-cod`), thief.post('/payments/create', { orderId: order.id }),
      thief.patch(`/account/addresses/${address.id}`, { fullName: 'Thief', phone: '9876543210', line1: '1 Other Road', city: 'Pune', state: 'Maharashtra', postalCode: '411001' }), thief.del(`/account/addresses/${address.id}`), thief.patch(`/cart/items/${line.id}`, { quantity: 9 }), thief.del(`/cart/items/${line.id}`),
    ]);
    expect(tries.map((t) => t.status)).toEqual(tries.map(() => 404));
  });

  it('hides metrics without the token', async () => {
    expect((await w.guest().get('/metrics')).status).toBe(404);
    const r = await w.guest().send('GET', '/metrics', undefined, { authorization: 'Bearer test-metrics-token' });
    expect(r.status).toBe(200);
    expect(r.body.toString()).toContain('http_request_duration_seconds_bucket');
  });
});

describe('the address of a visitor', () => {
  const throughStorefront = (secret: string) => new Client(w.base.replace('/api/v1', `/storefront/${secret}/api/v1`));

  it('is believed from the storefront only with the shared secret', async () => {
    const { email } = await w.user();
    const seenBy = async (c: Client) => {
      c.ip = '198.51.100.7, 10.0.0.1, 10.0.0.2';
      await c.post('/auth/login', { email, password: PASSWORD });
      return (await c.get('/account/sessions')).body.find((s: { current: boolean }) => s.current).ip;
    };
    expect(await seenBy(throughStorefront(STOREFRONT_SECRET))).toBe('198.51.100.7');
    // Everyone else counts as the last proxy, whatever they claim to be.
    expect(await seenBy(w.guest())).toBe('10.0.0.2');
    expect((await throughStorefront('x'.repeat(40)).get('/products')).status).toBe(404);
  });

  it('has its own allowance, and answers tell what is left of it', async () => {
    const left = async (c: Client) => Number((await c.get('/content/config')).headers.get('ratelimit-remaining'));
    const one = w.guest();
    const start = await left(one);
    expect([await left(one), await left(one)]).toEqual([start - 1, start - 2]);
    expect(await left(w.guest())).toBe(start);
  });
});
