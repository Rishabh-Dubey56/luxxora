import { Inject, Injectable } from '@nestjs/common';
import type { Payment, PaymentWebhookEvent, Prisma } from '@luxora/database';
import type { PaymentOutcome, RazorpayCheckout } from '@luxora/shared-types';
import type { verifyPaymentSchema } from '@luxora/validation';
import type { Logger } from 'pino';
import { z } from 'zod';
import { sha256 } from '../common/crypto.js';
import { badRequest, conflict, notFound, unavailable } from '../common/errors.js';
import type { AuthContext } from '../common/http.js';
import { LOGGER } from '../common/logger.js';
import { businessEvents } from '../common/metrics.js';
import { formatInr, toPaise } from '../common/money.js';
import { PrismaService } from '../common/prisma.service.js';
import { ENV, type Env } from '../config/env.js';
import { EmailService } from '../notifications/email.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import { OrderFlow, SYSTEM } from '../orders/order-flow.service.js';
import { OrderMailer } from '../orders/order-mailer.js';
import { GatewayError, PaymentGateway, type GatewayPayment } from './gateway.js';
import { paymentEntity, refundEntity, toPayment, toRefund } from './razorpay.gateway.js';
import { RefundsService } from './refunds.service.js';

type Source = 'VERIFY' | 'WEBHOOK' | 'RECONCILE';

/** Only the fields we act on are kept, so contact details and card fingerprints never reach the database. */
const webhookBody = z.object({
  event: z.string().max(80),
  payload: z.object({
    payment: z.object({ entity: paymentEntity }).optional(),
    refund: z.object({ entity: refundEntity.extend({ receipt: z.string().nullish() }) }).optional(),
  }),
});
type WebhookBody = z.infer<typeof webhookBody>;

const MAX_WEBHOOK_ATTEMPTS = 12;

@Injectable()
export class PaymentsService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(LOGGER) private readonly logger: Logger,
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    private readonly flow: OrderFlow,
    private readonly refunds: RefundsService,
    private readonly mailer: OrderMailer,
    private readonly email: EmailService,
    private readonly notifications: NotificationService,
  ) {}

  /** Opens (or reopens) Razorpay Checkout for an unpaid order. The amount comes from the order row. */
  async create(auth: AuthContext, orderId: string): Promise<RazorpayCheckout> {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, userId: auth.userId }, include: { payments: { orderBy: { createdAt: 'asc' } } } });
    if (!order) throw notFound('Order');
    if (order.paymentMethod !== 'RAZORPAY') throw conflict('NOT_ONLINE', 'This order is cash on delivery');
    if (order.paymentStatus === 'PAID') throw conflict('ALREADY_PAID', 'This order is already paid');
    if (order.status !== 'PENDING' || !order.reservationExpiresAt || order.reservationExpiresAt <= new Date()) throw conflict('ORDER_CLOSED', 'The time to pay for this order has passed. Your items are back in your cart.');
    const payment = order.payments[0];
    if (!payment) throw notFound('Payment');

    let providerOrderId = payment.providerOrderId;
    if (!providerOrderId) {
      const created = await this.guard(() => this.gateway.createOrder({ amount: toPaise(payment.amount), currency: payment.currency, receipt: payment.receipt, notes: { order: order.number } }));
      // Two tabs may get here together. The first write wins and both use that reference.
      const claimed = await this.prisma.payment.updateMany({ where: { id: payment.id, providerOrderId: null }, data: { providerOrderId: created.id } });
      providerOrderId = claimed.count ? created.id : (await this.prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).providerOrderId!;
      if (claimed.count) await this.log(payment.id, 'order.created', 'CUSTOMER', { providerOrderId }, auth.userId);
    }

    // Reaching the payment sheet earns a little more time, but never more than twice the normal window.
    const cap = order.createdAt.getTime() + 2 * this.env.PAYMENT_WINDOW_MINUTES * 60_000;
    const until = new Date(Math.min(Math.max(order.reservationExpiresAt.getTime(), Date.now() + 15 * 60_000), Math.max(cap, order.reservationExpiresAt.getTime())));
    await this.prisma.order.updateMany({ where: { id: order.id, status: 'PENDING' }, data: { reservationExpiresAt: until } });
    return {
      paymentId: payment.id,
      keyId: this.gateway.keyId,
      razorpayOrderId: providerOrderId,
      amountPaise: toPaise(payment.amount),
      currency: payment.currency,
      orderNumber: order.number,
      timeoutSeconds: Math.max(60, Math.floor((until.getTime() - Date.now()) / 1000) - 30),
      customer: { name: order.customerName, email: order.customerEmail, phone: order.customerPhone },
    };
  }

  /**
   * Called by the browser after Checkout closes. The browser's word is never enough: the signature is
   * checked, then the payment is read back from Razorpay and compared with our own order.
   */
  async verify(auth: AuthContext, body: z.infer<typeof verifyPaymentSchema>): Promise<PaymentOutcome> {
    const payment = await this.prisma.payment.findFirst({ where: { providerOrderId: body.razorpay_order_id, order: { userId: auth.userId } } });
    if (!payment) throw notFound('Payment');
    if (!this.gateway.isCheckoutSignature(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature)) {
      await this.log(payment.id, 'signature.rejected', 'VERIFY', { providerPaymentId: body.razorpay_payment_id }, auth.userId);
      businessEvents.inc({ event: 'payment_signature_rejected' });
      throw badRequest('PAYMENT_NOT_VERIFIED', 'We could not verify this payment. If money left your account it will be returned automatically.');
    }
    await this.settle(payment, await this.guard(() => this.gateway.payment(body.razorpay_payment_id)), 'VERIFY');
    return this.outcome(payment.orderId);
  }

  private async outcome(orderId: string): Promise<PaymentOutcome> {
    const order = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    return { orderId: order.id, orderNumber: order.number, paymentStatus: order.paymentStatus };
  }

  /** Brings our records in line with a payment the provider vouches for. Every path to "paid" ends here. */
  private async settle(row: Payment, paid: GatewayPayment, source: Source): Promise<void> {
    // This payment is in our books. Repeated and late notices have nothing to add.
    if (await this.prisma.payment.count({ where: { providerPaymentId: paid.id } })) return;
    if (paid.orderId !== row.providerOrderId || paid.amount !== toPaise(row.amount) || paid.currency !== row.currency) {
      await this.log(row.id, 'mismatch', source, { providerPaymentId: paid.id, amount: paid.amount, currency: paid.currency });
      this.logger.error({ paymentId: row.id, providerPaymentId: paid.id }, 'payment does not match its order');
      await this.notifications.notifyStaff(this.prisma, 'orders:refund', { type: 'payment', title: 'A payment does not match its order', body: `Check ${paid.id} in the Razorpay dashboard.`, link: `/admin/orders/${row.orderId}` });
      if (source === 'WEBHOOK') return;
      throw badRequest('PAYMENT_NOT_VERIFIED', 'We could not verify this payment. If money left your account it will be returned automatically.');
    }
    if (paid.status === 'authorized') paid = await this.guard(() => this.capture(paid));
    if (paid.status === 'failed') return this.markFailed(row, paid, source);
    if (paid.status === 'refunded') {
      // The provider sent the money back before it reached us, so the order stays unpaid.
      if (source === 'WEBHOOK') return;
      throw badRequest('PAYMENT_NOT_VERIFIED', 'This payment was returned to you. Try again to pay for the order.');
    }
    if (paid.status !== 'captured') throw conflict('PAYMENT_PENDING', 'Your bank has not confirmed the payment yet. We will update the order as soon as it does.');

    const refundId = await this.prisma.tx(async (tx) => {
      const order = await this.flow.lock(tx, row.orderId);
      if (order.payments.some((p) => p.providerPaymentId === paid.id)) return null;
      const mine = order.payments.find((p) => p.id === row.id)!;
      const captured = { status: 'CAPTURED' as const, providerPaymentId: paid.id, instrument: paid.method, capturedAt: new Date(), errorCode: null, errorMessage: null };

      if (mine.capturedAt) {
        // The same order was paid twice. Keep a record of the second payment and send it straight back.
        const extra = await tx.payment.create({ data: { orderId: order.id, provider: 'RAZORPAY', amount: row.amount, currency: row.currency, receipt: `${row.receipt}-${paid.id}`.slice(0, 80), ...captured } });
        await tx.paymentEvent.create({ data: { paymentId: extra.id, type: 'captured.duplicate', source, data: { providerPaymentId: paid.id } } });
        return (await this.refunds.open(tx, order, extra, { amount: extra.amount, reason: 'Duplicate payment', key: `duplicate-${paid.id}`, actor: SYSTEM })).id;
      }

      const payment = await tx.payment.update({ where: { id: row.id }, data: captured });
      await tx.paymentEvent.create({ data: { paymentId: row.id, type: 'captured', source, data: { providerPaymentId: paid.id, method: paid.method } } });
      businessEvents.inc({ event: 'payment_captured' });
      if (order.status === 'PENDING') {
        await this.flow.confirm(tx, order, SYSTEM, `Payment of ${formatInr(row.amount)} received`, { paymentStatus: 'PAID' });
        await this.mailer.paid(tx, order, row.amount, paid.id);
        return null;
      }
      // The money arrived after the order was closed and its stock released.
      await tx.order.update({ where: { id: order.id }, data: { paymentStatus: 'PAID' } });
      return (await this.refunds.open(tx, order, payment, { amount: payment.amount, reason: 'Payment arrived after the order was cancelled', key: `late-${paid.id}`, actor: SYSTEM })).id;
    });
    if (refundId) await this.refunds.submit(refundId);
    this.email.kick();
  }

  /**
   * The provider refuses a second capture, which happens when the browser and a webhook arrive together or
   * when the account captures by itself. The payment then tells what became of it.
   */
  private async capture(paid: GatewayPayment): Promise<GatewayPayment> {
    try {
      return await this.gateway.capture(paid.id, paid.amount, paid.currency);
    } catch (err) {
      const now = await this.gateway.payment(paid.id);
      if (now.status === 'authorized') throw err;
      return now;
    }
  }

  private async markFailed(row: Payment, failed: GatewayPayment, source: Source): Promise<void> {
    await this.prisma.tx(async (tx) => {
      const order = await this.flow.lock(tx, row.orderId);
      const mine = order.payments.find((p) => p.id === row.id)!;
      // A late failure notice must not undo a payment that has since gone through.
      if (mine.capturedAt || order.status !== 'PENDING') return;
      const seen = await tx.paymentEvent.findFirst({ where: { paymentId: row.id, type: 'failed', data: { path: ['providerPaymentId'], equals: failed.id } } });
      if (seen) return;
      await tx.payment.update({ where: { id: row.id }, data: { status: 'FAILED', errorCode: failed.errorCode, errorMessage: failed.errorDescription } });
      await tx.paymentEvent.create({ data: { paymentId: row.id, type: 'failed', source, data: { providerPaymentId: failed.id, code: failed.errorCode, description: failed.errorDescription } } });
      await tx.order.update({ where: { id: order.id }, data: { paymentStatus: 'FAILED' } });
      await this.flow.note(tx, order.id, 'A payment attempt did not go through', SYSTEM);
      await this.mailer.paymentFailed(tx, order);
      businessEvents.inc({ event: 'payment_failed' });
    });
  }

  // ───────────── webhooks

  /** Stores the event once by its id, then processes it. A repeat delivery answers 200 without redoing work. */
  async webhook(raw: Buffer | undefined, signature: string | undefined, eventId: string | undefined): Promise<{ status: string }> {
    if (!raw || !signature || !this.gateway.isWebhookSignature(raw, signature)) {
      businessEvents.inc({ event: 'webhook_rejected' });
      throw badRequest('BAD_SIGNATURE', 'Signature check failed');
    }
    const parsed = webhookBody.safeParse(JSON.parse(raw.toString('utf8')));
    if (!parsed.success) return { status: 'ignored' };
    const id = eventId?.slice(0, 120) || sha256(raw.toString('utf8'));
    await this.prisma.paymentWebhookEvent.createMany({
      data: [{ provider: 'RAZORPAY', eventId: id, type: parsed.data.event, payload: parsed.data }],
      skipDuplicates: true,
    });
    const row = await this.prisma.paymentWebhookEvent.findUniqueOrThrow({ where: { provider_eventId: { provider: 'RAZORPAY', eventId: id } } });
    if (row.status === 'PROCESSED' || row.status === 'IGNORED') return { status: 'duplicate' };
    const done = await this.process(row);
    // Anything but 2xx makes Razorpay deliver the event again.
    if (done === 'FAILED') throw unavailable('WEBHOOK_RETRY', 'Try again later');
    return { status: done.toLowerCase() };
  }

  private async process(row: PaymentWebhookEvent): Promise<'PROCESSED' | 'IGNORED' | 'FAILED'> {
    let status: 'PROCESSED' | 'IGNORED' | 'FAILED';
    let error: string | null = null;
    try {
      status = (await this.handle(webhookBody.parse(row.payload))) ? 'PROCESSED' : 'IGNORED';
    } catch (err) {
      status = 'FAILED';
      error = err instanceof Error ? err.message.slice(0, 300) : 'unknown';
      this.logger.error({ eventId: row.eventId, type: row.type, error }, 'webhook processing failed');
    }
    await this.prisma.paymentWebhookEvent.update({ where: { id: row.id }, data: { status, error, attempts: { increment: 1 }, processedAt: status === 'FAILED' ? null : new Date() } });
    businessEvents.inc({ event: `webhook_${status.toLowerCase()}` });
    return status;
  }

  private async handle(body: WebhookBody): Promise<boolean> {
    const payment = body.payload.payment?.entity;
    const refund = body.payload.refund?.entity;
    switch (body.event) {
      case 'payment.authorized':
      case 'payment.captured':
      case 'payment.failed':
      case 'order.paid': {
        if (!payment?.order_id) return false;
        const row = await this.prisma.payment.findUnique({ where: { providerOrderId: payment.order_id } });
        if (!row) return false;
        await this.settle(row, toPayment(payment), 'WEBHOOK');
        return true;
      }
      case 'refund.created':
      case 'refund.processed':
      case 'refund.failed':
        return refund ? this.refunds.applyFromWebhook(toRefund(refund), refund.receipt ?? null) : false;
      default:
        return false;
    }
  }

  /** Retry job for events that failed while the database or provider was unavailable. */
  async retryWebhooks(): Promise<void> {
    const rows = await this.prisma.paymentWebhookEvent.findMany({
      where: { status: { in: ['FAILED', 'RECEIVED'] }, attempts: { lt: MAX_WEBHOOK_ATTEMPTS }, receivedAt: { lt: new Date(Date.now() - 30_000) } },
      orderBy: { receivedAt: 'asc' },
      take: 20,
    });
    for (const row of rows) await this.process(row);
  }

  // ───────────── abandoned payments

  /**
   * Asks the provider about an unpaid order before it is cancelled, in case a webhook got lost.
   * Returns true when the order turned out to be paid.
   */
  async reconcile(orderId: string): Promise<boolean> {
    const rows = await this.prisma.payment.findMany({ where: { orderId, providerOrderId: { not: null }, capturedAt: null } });
    for (const row of rows) {
      const attempts = await this.gateway.paymentsForOrder(row.providerOrderId!);
      const good = attempts.find((a) => a.status === 'captured') ?? attempts.find((a) => a.status === 'authorized');
      if (!good) continue;
      await this.settle(row, good, 'RECONCILE');
      return true;
    }
    return false;
  }

  private async log(paymentId: string, type: string, source: string, data: Prisma.InputJsonObject, actorId?: string) {
    await this.prisma.paymentEvent.create({ data: { paymentId, type, source, data, actorId } });
  }

  private async guard<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (err) {
      if (!(err instanceof GatewayError)) throw err;
      this.logger.error({ code: err.code, message: err.message }, 'payment provider error');
      throw unavailable('PAYMENT_PROVIDER', 'The payment service is not answering. Nothing was charged. Try again in a minute.');
    }
  }
}
