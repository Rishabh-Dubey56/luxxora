import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { checkoutScript } from './checkout-script.ts';

/**
 * A local stand-in for the parts of Razorpay that LUXORA uses, for development and automated tests.
 * It follows the public API: basic auth, paise amounts, HMAC signatures, webhooks with event ids and
 * idempotent refunds. No money moves and nothing here talks to Razorpay. The LUXORA API refuses to
 * start against it when NODE_ENV is production.
 */
export interface SandboxOptions {
  port?: number;
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  /** Where to deliver webhooks. Leave out to deliver none. */
  webhookUrl?: string;
}

interface Payment {
  id: string;
  entity: 'payment';
  order_id: string;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  method: string;
  amount_refunded: number;
  error_code: string | null;
  error_description: string | null;
  created_at: number;
}
interface Order {
  id: string;
  entity: 'order';
  amount: number;
  currency: string;
  receipt: string;
  status: 'created' | 'attempted' | 'paid';
  notes: Record<string, string>;
  created_at: number;
}
interface Refund {
  id: string;
  entity: 'refund';
  payment_id: string;
  amount: number;
  currency: string;
  status: 'pending' | 'processed' | 'failed';
  receipt: string | null;
  created_at: number;
}

export type Outcome = 'capture' | 'authorize' | 'fail';

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const id = (prefix: string) => `${prefix}_${Array.from(randomBytes(14), (b) => BASE62[b % 62]).join('')}`;
const seconds = () => Math.floor(Date.now() / 1000);

class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const bad = (message: string) => new ApiError(400, 'BAD_REQUEST_ERROR', message);

export class RazorpaySandbox {
  readonly orders = new Map<string, Order>();
  readonly payments = new Map<string, Payment>();
  readonly refunds = new Map<string, Refund>();
  private readonly refundKeys = new Map<string, string>();
  /** Test switch: the next N API calls answer 503. */
  failNext = 0;
  /** Test switch: refunds stay pending until `finishRefund` is called. */
  holdRefunds = false;
  /** Every webhook delivery with the status it got. */
  readonly deliveries: { event: string; id: string; status: number }[] = [];
  private server: Server | null = null;
  url = '';
  readonly options: SandboxOptions;

  constructor(options: SandboxOptions) {
    this.options = options;
  }

  async start(): Promise<this> {
    this.server = createServer((req, res) => void this.route(req, res));
    await new Promise<void>((resolve) => this.server!.listen(this.options.port ?? 0, resolve));
    const address = this.server.address();
    this.url = `http://localhost:${typeof address === 'object' && address ? address.port : this.options.port}`;
    return this;
  }

  async stop(): Promise<void> {
    this.server?.closeAllConnections();
    await new Promise((resolve) => (this.server ? this.server.close(resolve) : resolve(undefined)));
  }

  // ───────────── what a shopper does in the payment sheet

  /** Pays (or fails to pay) an order and returns what Checkout hands to the page. */
  async pay(orderId: string, outcome: Outcome = 'capture', method = 'upi') {
    const order = this.orders.get(orderId);
    if (!order) throw bad('The id provided does not exist');
    const failed = outcome === 'fail';
    const payment: Payment = {
      id: id('pay'), entity: 'payment', order_id: orderId, amount: order.amount, currency: order.currency, method,
      status: failed ? 'failed' : outcome === 'authorize' ? 'authorized' : 'captured', amount_refunded: 0,
      error_code: failed ? 'BAD_REQUEST_ERROR' : null, error_description: failed ? 'The payment was declined by the sandbox bank' : null, created_at: seconds(),
    };
    this.payments.set(payment.id, payment);
    if (order.status !== 'paid') order.status = failed ? 'attempted' : 'paid';
    void this.deliver(failed ? 'payment.failed' : payment.status === 'authorized' ? 'payment.authorized' : 'payment.captured', { payment: { entity: payment } });
    return { payment, response: { razorpay_order_id: orderId, razorpay_payment_id: payment.id, razorpay_signature: this.sign(`${orderId}|${payment.id}`) } };
  }

  sign(text: string, secret = this.options.keySecret): string {
    return createHmac('sha256', secret).update(text).digest('hex');
  }

  finishRefund(refundId: string, status: 'processed' | 'failed'): Promise<number | null> {
    const refund = this.refunds.get(refundId);
    if (!refund) throw bad('The id provided does not exist');
    refund.status = status;
    return this.deliver(`refund.${status}`, { refund: { entity: refund } });
  }

  /** Sends a signed webhook. Returns the HTTP status, or null when no address is set. */
  async deliver(event: string, payload: Record<string, { entity: unknown }>, eventId = id('evt')): Promise<number | null> {
    if (!this.options.webhookUrl) return null;
    const body = JSON.stringify({ entity: 'event', account_id: 'acc_sandbox', event, contains: Object.keys(payload), payload, created_at: seconds() });
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const response = await fetch(this.options.webhookUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-razorpay-signature': this.sign(body, this.options.webhookSecret), 'x-razorpay-event-id': eventId },
          body,
        });
        this.deliveries.push({ event, id: eventId, status: response.status });
        if (response.ok) return response.status;
      } catch {
        this.deliveries.push({ event, id: eventId, status: 0 });
      }
      await new Promise((resolve) => setTimeout(resolve, 200 * 2 ** attempt));
    }
    return 0;
  }

  // ───────────── HTTP

  private async route(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://sandbox');
    const send = (status: number, body: unknown, type = 'application/json') => {
      res.writeHead(status, { 'content-type': type, 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'cache-control': 'no-store' });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    try {
      if (req.method === 'OPTIONS') return send(204, '');
      if (url.pathname === '/health') return send(200, { status: 'ok' });
      if (url.pathname === '/v1/checkout.js') return send(200, checkoutScript(this.url), 'text/javascript');
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const raw = Buffer.concat(chunks).toString('utf8');
      const body = (raw ? JSON.parse(raw) : {}) as Record<string, unknown>;
      if (url.pathname === '/sandbox/pay') {
        const result = await this.pay(body.order_id as string, body.outcome as Outcome, (body.method as string | undefined) ?? 'upi');
        return send(200, result);
      }
      this.authorize(req);
      if (this.failNext > 0) {
        this.failNext--;
        throw new ApiError(503, 'SERVER_ERROR', 'The sandbox is pretending to be down');
      }
      return send(200, this.api(req.method ?? 'GET', url.pathname, body, String(req.headers['x-refund-idempotency'] ?? '')));
    } catch (err) {
      if (err instanceof ApiError) return send(err.status, { error: { code: err.code, description: err.message, source: 'business' } });
      return send(500, { error: { code: 'SERVER_ERROR', description: err instanceof Error ? err.message : 'unknown' } });
    }
  }

  private authorize(req: IncomingMessage) {
    const given = Buffer.from(req.headers.authorization ?? '');
    const wanted = Buffer.from(`Basic ${Buffer.from(`${this.options.keyId}:${this.options.keySecret}`).toString('base64')}`);
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) throw new ApiError(401, 'BAD_REQUEST_ERROR', 'Authentication failed');
  }

  private api(method: string, path: string, body: Record<string, unknown>, refundKey: string): unknown {
    const [, , kind, itemId, action] = path.split('/');
    if (method === 'POST' && path === '/v1/orders') {
      const amount = Number(body.amount);
      if (!Number.isInteger(amount) || amount < 100) throw bad('Order amount less than minimum amount allowed');
      if (body.currency !== 'INR') throw bad('Currency is not supported');
      if (typeof body.receipt === 'string' && body.receipt.length > 40) throw bad('receipt: the length must be no more than 40.');
      const order: Order = { id: id('order'), entity: 'order', amount, currency: 'INR', receipt: (body.receipt as string | undefined) ?? '', status: 'created', notes: (body.notes ?? {}) as Record<string, string>, created_at: seconds() };
      this.orders.set(order.id, order);
      return order;
    }
    if (method === 'GET' && kind === 'orders' && action === 'payments') return { entity: 'collection', items: [...this.payments.values()].filter((p) => p.order_id === itemId) };
    if (method === 'GET' && kind === 'refunds' && itemId && !action) {
      const refund = this.refunds.get(itemId);
      if (!refund) throw bad('The id provided does not exist');
      return refund;
    }
    if (kind === 'payments' && itemId) {
      const payment = this.payments.get(itemId);
      if (!payment) throw bad('The id provided does not exist');
      if (method === 'GET' && !action) return payment;
      if (method === 'POST' && action === 'capture') {
        if (payment.status !== 'authorized') throw bad('This payment has already been captured');
        if (Number(body.amount) !== payment.amount) throw bad('Capture amount must be equal to the amount authorized');
        payment.status = 'captured';
        void this.deliver('payment.captured', { payment: { entity: payment } });
        return payment;
      }
      if (method === 'POST' && action === 'refund') return this.refund(payment, body, refundKey);
    }
    throw new ApiError(404, 'BAD_REQUEST_ERROR', 'The requested URL was not found on the server.');
  }

  private refund(payment: Payment, body: Record<string, unknown>, key: string): Refund {
    if (key && !/^[\w-]{10,}$/.test(key)) throw bad('The idempotency key is not valid');
    const before = key ? this.refundKeys.get(key) : undefined;
    if (before) return this.refunds.get(before)!;
    const amount = Number(body.amount ?? payment.amount - payment.amount_refunded);
    if (payment.status !== 'captured') throw bad('The payment has not been captured or is already fully refunded');
    if (!Number.isInteger(amount) || amount < 100 || amount > payment.amount - payment.amount_refunded) throw bad('The total refund amount is greater than the refund payment amount');
    const refund: Refund = { id: id('rfnd'), entity: 'refund', payment_id: payment.id, amount, currency: payment.currency, status: this.holdRefunds ? 'pending' : 'processed', receipt: typeof body.receipt === 'string' ? body.receipt : null, created_at: seconds() };
    payment.amount_refunded += amount;
    if (payment.amount_refunded === payment.amount) payment.status = 'refunded';
    this.refunds.set(refund.id, refund);
    if (key) this.refundKeys.set(key, refund.id);
    if (!this.holdRefunds) void this.deliver('refund.processed', { refund: { entity: refund } });
    return refund;
  }
}
