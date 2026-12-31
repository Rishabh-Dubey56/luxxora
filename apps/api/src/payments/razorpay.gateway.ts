import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { hmac, safeEqual } from '../common/crypto.js';
import { ENV, razorpayMode, type Env } from '../config/env.js';
import { GatewayError, PaymentGateway, type GatewayPayment, type GatewayRefund } from './gateway.js';

export const paymentEntity = z.object({
  id: z.string(),
  order_id: z.string().nullish(),
  amount: z.number().int(),
  currency: z.string(),
  status: z.enum(['created', 'authorized', 'captured', 'refunded', 'failed']),
  method: z.string().nullish(),
  error_code: z.string().nullish(),
  error_description: z.string().nullish(),
});
export const refundEntity = z.object({
  id: z.string(),
  payment_id: z.string(),
  amount: z.number().int(),
  status: z.enum(['pending', 'processed', 'failed']),
});

export const toPayment = (e: z.infer<typeof paymentEntity>): GatewayPayment => ({
  id: e.id,
  orderId: e.order_id ?? null,
  amount: e.amount,
  currency: e.currency,
  status: e.status,
  method: e.method ?? null,
  errorCode: e.error_code ?? null,
  errorDescription: e.error_description ?? null,
});
export const toRefund = (e: z.infer<typeof refundEntity>): GatewayRefund => ({ id: e.id, paymentId: e.payment_id, amount: e.amount, status: e.status });

/** Razorpay's REST API over fetch. The key secret stays in this class and is never logged. */
@Injectable()
export class RazorpayGateway extends PaymentGateway {
  readonly mode: PaymentGateway['mode'];
  readonly keyId: string;
  private readonly secret: string;
  private readonly webhookSecret: string;
  private readonly base: string;

  constructor(@Inject(ENV) env: Env) {
    super();
    this.mode = razorpayMode(env);
    this.keyId = env.RAZORPAY_KEY_ID ?? '';
    this.secret = env.RAZORPAY_KEY_SECRET ?? '';
    this.webhookSecret = env.RAZORPAY_WEBHOOK_SECRET ?? '';
    this.base = `${env.RAZORPAY_API_URL}/v1`;
  }

  private async call<T>(schema: z.ZodType<T>, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    if (this.mode === 'off') throw new GatewayError('Online payment is not configured', 'NOT_CONFIGURED', false);
    let response: Response;
    let json: unknown;
    try {
      response = await fetch(this.base + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          authorization: `Basic ${Buffer.from(`${this.keyId}:${this.secret}`).toString('base64')}`,
          ...(body ? { 'content-type': 'application/json' } : {}),
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
      json = await response.json();
    } catch (err) {
      throw new GatewayError(err instanceof Error ? err.message : 'Network error', 'NETWORK', true);
    }
    if (!response.ok) {
      const error = (json as { error?: { code?: string; description?: string } }).error;
      throw new GatewayError(error?.description ?? `Razorpay answered ${response.status}`, error?.code ?? String(response.status), response.status >= 500 || response.status === 429);
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new GatewayError('Unexpected answer from Razorpay', 'BAD_RESPONSE', true);
    return parsed.data;
  }

  createOrder(input: { amount: number; currency: string; receipt: string; notes: Record<string, string> }) {
    return this.call(z.object({ id: z.string() }), '/orders', input);
  }

  async payment(id: string) {
    return toPayment(await this.call(paymentEntity, `/payments/${encodeURIComponent(id)}`));
  }

  async paymentsForOrder(orderId: string) {
    const list = await this.call(z.object({ items: z.array(paymentEntity) }), `/orders/${encodeURIComponent(orderId)}/payments`);
    return list.items.map(toPayment);
  }

  async capture(id: string, amount: number, currency: string) {
    return toPayment(await this.call(paymentEntity, `/payments/${encodeURIComponent(id)}/capture`, { amount, currency }));
  }

  async refund(paymentId: string, input: { amount: number; idempotencyKey: string; notes: Record<string, string> }) {
    const body = { amount: input.amount, speed: 'normal', receipt: input.idempotencyKey, notes: input.notes };
    return toRefund(await this.call(refundEntity, `/payments/${encodeURIComponent(paymentId)}/refund`, body, { 'X-Refund-Idempotency': input.idempotencyKey }));
  }

  async refundById(id: string) {
    return toRefund(await this.call(refundEntity, `/refunds/${encodeURIComponent(id)}`));
  }

  isCheckoutSignature(orderId: string, paymentId: string, signature: string) {
    return !!this.secret && safeEqual(hmac(this.secret, `${orderId}|${paymentId}`), signature);
  }

  isWebhookSignature(raw: Buffer, signature: string) {
    return !!this.webhookSecret && safeEqual(hmac(this.webhookSecret, raw), signature);
  }
}
