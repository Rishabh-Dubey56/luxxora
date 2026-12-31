import { randomUUID } from 'node:crypto';
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import type { OrderDetail, ProductDetail } from '@luxora/shared-types';
import { ADDRESS, PASSWORD } from './people.ts';

/** Messages the browser prints for answers a test asked for on purpose, such as a wrong password. */
const EXPECTED = [/Failed to load resource/, /THREE\.THREE\.Clock/, /GPU stall due to ReadPixels/];

/** three.js signs the canvases it draws on. The moving light behind the page is a separate, much lighter one. */
export const LIVE_3D = 'canvas[data-engine]';

export class Shop {
  readonly page: Page;
  private email = 'riya@e2e.test';
  constructor(page: Page) {
    this.page = page;
  }

  /** Opens a page and waits until React answers clicks. */
  async open(path: string) {
    await this.page.goto(path);
    await this.ready();
  }
  async ready() {
    await this.page.waitForFunction(() => {
      const el = document.querySelector('main button, main a, form button');
      return !!el && Object.keys(el).some((k) => k.startsWith('__reactProps'));
    });
  }

  /** Calls the API with this browser's cookies, the way the storefront does. */
  async call<T = any>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, data?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: T }> {
    const request = this.page.context().request;
    if (method !== 'GET') {
      await request.get('/api/v1/auth/csrf');
      const csrf = (await this.page.context().cookies()).find((c) => c.name === 'lx_csrf');
      headers['x-csrf-token'] = decodeURIComponent(csrf?.value ?? '');
    }
    const response = await request.fetch(`/api/v1${path}`, { method, data, headers });
    const text = await response.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // Some answers have no body.
    }
    return { status: response.status(), body: body as T };
  }

  /** Signs in without the form. Tests about signing in use the form. */
  async signIn(email: string, password = PASSWORD) {
    const r = await this.call('POST', '/auth/login', { email, password });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    this.email = email;
  }

  async product(slug: string): Promise<ProductDetail> {
    const r = await this.call<ProductDetail>('GET', `/products/${slug}`);
    expect(r.status).toBe(200);
    return r.body;
  }

  /** Places an order through the API, for tests about what happens afterwards. */
  async placeOrder(slug: string, over: Record<string, unknown> = {}, variantId?: string): Promise<OrderDetail> {
    const product = await this.product(slug);
    const added = await this.call('POST', '/cart/items', { variantId: variantId ?? product.variants.find((v) => v.available > 0)!.id, quantity: 1 });
    expect(added.status, JSON.stringify(added.body)).toBe(200);
    const placed = await this.call<OrderDetail>('POST', '/orders', { contact: { name: ADDRESS.fullName, email: this.email, phone: ADDRESS.phone }, address: ADDRESS, shippingMethod: 'standard', paymentMethod: 'COD', ...over }, { 'idempotency-key': randomUUID() });
    expect(placed.status, JSON.stringify(placed.body)).toBe(201);
    return placed.body;
  }

  alert = () => this.page.getByRole('alert').filter({ hasText: /\S/ });
  dialog = () => this.page.getByRole('dialog');
}

interface Fixtures {
  shop: Shop;
  /** A second person in a separate browser, for example staff next to a customer. */
  another: () => Promise<Shop>;
}

export const test = base.extend<Fixtures>({
  shop: async ({ page }, use, info) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !EXPECTED.some((r) => r.test(m.text())) && problems.push(m.text()));
    await use(new Shop(page));
    if (info.status === 'passed') expect(problems, 'the browser console stays clean').toEqual([]);
  },
  another: async ({ browser, baseURL }, use) => {
    const open: BrowserContext[] = [];
    await use(async () => {
      const context = await browser.newContext({ baseURL });
      open.push(context);
      return new Shop(await context.newPage());
    });
    await Promise.all(open.map((c) => c.close()));
  },
});
export { expect };
