import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { RoleKey } from '@luxora/shared-types';
import { RazorpaySandbox } from '@luxora/razorpay-sandbox';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.js';
import { ARGON } from '../src/auth/auth.service.js';
import { decrypt } from '../src/common/crypto.js';
import { PrismaService } from '../src/common/prisma.service.js';
import { RedisService } from '../src/common/redis.service.js';
import argon2 from 'argon2';
import { SANDBOX_KEYS } from './env.js';

export const PASSWORD = 'Correct-horse-42';
export const ADDRESS = { fullName: 'Asha Verma', phone: '9876543210', line1: '12 Residency Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560025', country: 'IN' };
const CONTACT = { name: 'Asha Verma', email: 'asha@example.com', phone: '9876543210' };

interface Reply<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

/** A small browser: keeps cookies, sends the CSRF token and nothing else. */
export class Client {
  readonly cookies = new Map<string, string>();
  ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  constructor(private readonly base: string) {}

  async send<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply<T>> {
    if (method !== 'GET' && !this.cookies.has('lx_csrf')) await this.send('GET', '/auth/csrf');
    const form = body instanceof FormData;
    const response = await fetch(`${this.base}${path}`, {
      method,
      redirect: 'manual',
      headers: {
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        'x-forwarded-for': this.ip,
        ...(method !== 'GET' && { 'x-csrf-token': decodeURIComponent(this.cookies.get('lx_csrf') ?? '') }),
        ...(body !== undefined && !form && { 'content-type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair = ''] = line.split(';');
      const at = pair.indexOf('=');
      const value = pair.slice(at + 1);
      if (value && !/expires=Thu, 01 Jan 1970/i.test(line)) this.cookies.set(pair.slice(0, at), value);
      else this.cookies.delete(pair.slice(0, at));
    }
    const json = response.headers.get('content-type')?.includes('json');
    return { status: response.status, headers: response.headers, body: (json ? await response.json() : Buffer.from(await response.arrayBuffer())) as T };
  }
  get = <T = any>(path: string) => this.send<T>('GET', path);
  post = <T = any>(path: string, body: unknown = {}, headers?: Record<string, string>) => this.send<T>('POST', path, body, headers);
  patch = <T = any>(path: string, body: unknown) => this.send<T>('PATCH', path, body);
  put = <T = any>(path: string, body: unknown) => this.send<T>('PUT', path, body);
  del = <T = any>(path: string) => this.send<T>('DELETE', path);
}

export class World {
  private constructor(
    readonly app: NestExpressApplication,
    readonly base: string,
    readonly sandbox: RazorpaySandbox,
  ) {}
  private readonly hash = argon2.hash(PASSWORD, ARGON);

  static async boot(env: Record<string, string> = {}): Promise<World> {
    const sandbox = await new RazorpaySandbox({ ...SANDBOX_KEYS }).start();
    Object.assign(process.env, { RAZORPAY_API_URL: sandbox.url, ...env });
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = module.createNestApplication<NestExpressApplication>({ rawBody: true, logger: false });
    configureApp(app);
    await app.listen(0);
    const base = `${(await app.getUrl()).replace('[::1]', 'localhost')}/api/v1`;
    sandbox.options.webhookUrl = `${base}/payments/webhook`;
    return new World(app, base, sandbox);
  }

  async close() {
    await this.app.close();
    await this.sandbox.stop();
  }

  get db() {
    return this.app.get(PrismaService);
  }
  get redis() {
    return this.app.get(RedisService);
  }
  service<T>(type: abstract new (...args: any[]) => T): T {
    return this.app.get<T>(type);
  }
  guest() {
    return new Client(this.base);
  }

  /** A verified account, already signed in. */
  async user(...roles: RoleKey[]): Promise<Client & { userId: string; email: string }> {
    const email = `user-${randomUUID().slice(0, 12)}@example.com`;
    const rows = await this.db.role.findMany({ where: { key: { in: ['CUSTOMER', ...roles] } } });
    const user = await this.db.user.create({ data: { email, name: 'Test Person', passwordHash: await this.hash, emailVerifiedAt: new Date(), roles: { create: rows.map((r) => ({ roleId: r.id })) } } });
    const client = new Client(this.base);
    const login = await client.post('/auth/login', { email, password: PASSWORD });
    if (login.status !== 200) throw new Error(`login failed: ${JSON.stringify(login.body)}`);
    return Object.assign(client, { userId: user.id, email });
  }

  /** The data of the newest email of a kind sent to an address, read from the encrypted outbox. */
  async email<T = Record<string, any>>(to: string, template: string): Promise<T> {
    const row = await this.db.emailMessage.findFirst({ where: { to, template }, orderBy: { createdAt: 'desc' } });
    if (!row?.payloadEnc) throw new Error(`no ${template} email for ${to}`);
    return JSON.parse(decrypt(process.env.DATA_ENCRYPTION_KEY!, row.payloadEnc)) as T;
  }
  emails(to: string, template: string) {
    return this.db.emailMessage.count({ where: { to, template } });
  }

  async product(opts: { price?: number; stock?: number; categoryId?: string; variants?: { price?: number; stock?: number; size?: string }[]; name?: string; compareAt?: number } = {}) {
    const key = randomUUID().slice(0, 8);
    const brand = await this.db.brand.upsert({ where: { slug: 'test-brand' }, create: { slug: 'test-brand', name: 'Test Brand' }, update: {} });
    const category = opts.categoryId ? { id: opts.categoryId } : await this.db.category.upsert({ where: { slug: 'test-category' }, create: { slug: 'test-category', name: 'Test Category' }, update: {} });
    const list = opts.variants ?? [{}];
    const product = await this.db.product.create({
      data: {
        slug: `product-${key}`, name: opts.name ?? `Product ${key}`, description: 'A product made for a test.', brandId: brand.id, categoryId: category.id, status: 'ACTIVE', publishedAt: new Date(), minPrice: list[0]!.price ?? opts.price ?? 1000, inStock: true,
        variants: {
          create: list.map((v, i) => ({
            sku: `SKU-${key}-${i}`.toUpperCase(), color: 'Black', size: v.size ?? (list.length > 1 ? `Size ${i}` : null), price: v.price ?? opts.price ?? 1000, compareAtPrice: opts.compareAt, sortOrder: i, inventory: { create: { onHand: v.stock ?? opts.stock ?? 20, lowStockThreshold: 2 } },
          })),
        },
      },
      include: { variants: { orderBy: { sortOrder: 'asc' } } },
    });
    return { ...product, variant: product.variants[0]! };
  }

  stock(variantId: string) {
    return this.db.inventory.findUniqueOrThrow({ where: { variantId }, select: { onHand: true, reserved: true } });
  }

  checkout(over: Record<string, unknown> = {}) {
    return { contact: CONTACT, address: ADDRESS, shippingMethod: 'standard', paymentMethod: 'COD', ...over };
  }
  key = () => ({ 'idempotency-key': randomUUID() });

  /** Fills the cart and places an order. */
  async order(client: Client, lines: { variantId: string; quantity?: number }[], over: Record<string, unknown> = {}) {
    for (const l of lines) {
      const added = await client.post('/cart/items', { variantId: l.variantId, quantity: l.quantity ?? 1 });
      if (added.status !== 200) throw new Error(`cart: ${JSON.stringify(added.body)}`);
    }
    const placed = await client.post('/orders', this.checkout(over), this.key());
    if (placed.status !== 201) throw new Error(`order: ${JSON.stringify(placed.body)}`);
    return placed.body;
  }

  async stepUp(client: Client) {
    const r = await client.post('/auth/step-up', { password: PASSWORD });
    if (r.status !== 200) throw new Error('step-up failed');
  }

  /** Walks an order to a later status as staff. */
  async advance(staff: Client, orderId: string, to: string) {
    const path = ['CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'];
    const now = (await staff.get(`/admin/orders/${orderId}`)).body.status as string;
    for (const status of path.slice(path.indexOf(now) + 1, path.indexOf(to) + 1)) {
      const r = await staff.patch(`/admin/orders/${orderId}/status`, { status, carrier: 'BlueRoute', trackingNumber: 'BR123', codCollected: true });
      if (r.status !== 200) throw new Error(`${status}: ${JSON.stringify(r.body)}`);
    }
  }
}

/** The one-time token in an emailed link. */
export const tokenIn = (url: string) => new URL(url).searchParams.get('token')!;

/** Waits for something that happens in the background, such as a webhook. */
export async function until<T>(check: () => Promise<T | false | null | undefined>, ms = 5000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 40));
  }
}
