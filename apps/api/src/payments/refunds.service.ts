import { Inject, Injectable } from '@nestjs/common';
import type { Payment, Refund } from '@luxora/database';
import type { Logger } from 'pino';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { LOGGER } from '../common/logger.js';
import { businessEvents } from '../common/metrics.js';
import { D, formatInr, fromPaise, toPaise, ZERO, type Dec } from '../common/money.js';
import { PrismaService, type Db } from '../common/prisma.service.js';
import { EmailService } from '../notifications/email.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import { OrderFlow, SYSTEM, type Actor, type FlowOrder } from '../orders/order-flow.service.js';
import { OrderMailer } from '../orders/order-mailer.js';
import { GatewayError, PaymentGateway, type GatewayRefund } from './gateway.js';

/**
 * Refunds happen in three steps so money can never be sent twice: a row is written while the order is
 * locked, the provider is called with that row's id as its idempotency key, and the outcome is applied
 * once, whether it arrives in the answer, by webhook or from the retry job.
 */
@Injectable()
export class RefundsService {
  constructor(
    @Inject(LOGGER) private readonly logger: Logger,
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    private readonly flow: OrderFlow,
    private readonly mailer: OrderMailer,
    private readonly email: EmailService,
    private readonly notifications: NotificationService,
  ) {}

  /** What is left on a payment after refunds that succeeded or are still under way. */
  async refundable(db: Db, payment: Payment): Promise<Dec> {
    if (!payment.capturedAt) return ZERO;
    const sum = await db.refund.aggregate({ where: { paymentId: payment.id, status: { not: 'FAILED' } }, _sum: { amount: true } });
    return payment.amount.minus(sum._sum.amount ?? 0);
  }

  /** Writes the intent. Call inside a transaction that holds the order lock, then `submit` after commit. */
  async open(tx: Db, order: FlowOrder, payment: Payment, input: { amount: Dec; reason: string; key: string; actor: Actor }): Promise<Refund> {
    const left = await this.refundable(tx, payment);
    if (input.amount.greaterThan(left)) throw badRequest('REFUND_AMOUNT', `Up to ${formatInr(left)} can be refunded`, { amount: `Up to ${formatInr(left)} can be refunded` });
    const refund = await tx.refund.create({
      data: { orderId: order.id, paymentId: payment.id, amount: input.amount, reason: input.reason, idempotencyKey: input.key, requestedById: input.actor.id },
    });
    await tx.paymentEvent.create({ data: { paymentId: payment.id, type: 'refund.requested', source: input.actor.type, actorId: input.actor.id, data: { refundId: refund.id, amount: input.amount.toFixed(2), reason: input.reason } } });
    await this.flow.note(tx, order.id, `Refund of ${formatInr(input.amount)} started`, input.actor);
    return refund;
  }

  /** Staff refund. The same key always returns the same refund. */
  async byStaff(orderId: string, input: { amount: string; reason: string }, key: string, staffId: string): Promise<Refund> {
    const refund = await this.prisma.tx(async (tx) => {
      const order = await this.flow.lock(tx, orderId);
      const existing = await tx.refund.findUnique({ where: { idempotencyKey: key } });
      if (existing) {
        if (existing.orderId !== orderId) throw conflict('IDEMPOTENCY_KEY', 'That key was used for another order');
        return existing;
      }
      const amount = D(input.amount);
      for (const payment of order.payments.filter((p) => p.capturedAt)) {
        const left = await this.refundable(tx, payment);
        if (left.greaterThan(0)) return this.open(tx, order, payment, { amount, reason: input.reason, key, actor: { type: 'STAFF', id: staffId } });
      }
      throw conflict('NOTHING_TO_REFUND', 'There is no captured payment left to refund');
    });
    await this.submit(refund.id);
    return this.prisma.refund.findUniqueOrThrow({ where: { id: refund.id } });
  }

  /** Sends one pending refund to the provider. Safe to repeat. */
  async submit(refundId: string): Promise<void> {
    const refund = await this.prisma.refund.findUnique({ where: { id: refundId }, include: { payment: true, order: { select: { number: true } } } });
    if (!refund || refund.status !== 'PENDING' || refund.providerRefundId) return;
    // Cash is handed back outside the system, so recording it is the refund.
    if (refund.payment.provider === 'COD') return this.apply(refund.id, { status: 'processed' });
    if (!refund.payment.providerPaymentId) return this.apply(refund.id, { status: 'failed', reason: 'The payment has no provider reference' });
    try {
      const result = await this.gateway.refund(refund.payment.providerPaymentId, { amount: toPaise(refund.amount), idempotencyKey: refund.id, notes: { order: refund.order.number } });
      await this.apply(refund.id, result);
    } catch (err) {
      if (!(err instanceof GatewayError)) throw err;
      this.logger.warn({ refundId, code: err.code, retryable: err.retryable }, 'refund request failed');
      if (!err.retryable) await this.apply(refund.id, { status: 'failed', reason: err.message });
    }
  }

  /** Finds our row for a provider refund, including one whose answer never reached us. */
  async applyFromWebhook(r: GatewayRefund, receipt: string | null): Promise<boolean> {
    const row =
      (await this.prisma.refund.findUnique({ where: { providerRefundId: r.id } })) ??
      (receipt && /^[0-9a-f-]{36}$/.test(receipt) ? await this.prisma.refund.findUnique({ where: { id: receipt } }) : null) ??
      (await this.adopt(r));
    if (!row) return false;
    await this.apply(row.id, r);
    return true;
  }

  /** Writes down a refund that someone made in the provider's own dashboard, so the order shows it too. */
  private adopt(r: GatewayRefund): Promise<Refund | null> {
    return this.prisma.tx(async (tx) => {
      const found = await tx.payment.findUnique({ where: { providerPaymentId: r.paymentId } });
      if (!found) return null;
      const order = await this.flow.lock(tx, found.orderId);
      const key = `provider-${r.id}`;
      const before = await tx.refund.findUnique({ where: { idempotencyKey: key } });
      return before ?? this.open(tx, order, order.payments.find((p) => p.id === found.id)!, { amount: fromPaise(r.amount), reason: 'Made in the Razorpay dashboard', key, actor: SYSTEM });
    });
  }

  private async apply(refundId: string, outcome: { id?: string; status: GatewayRefund['status']; reason?: string }): Promise<void> {
    await this.prisma.tx(async (tx) => {
      const found = await tx.refund.findUniqueOrThrow({ where: { id: refundId } });
      const order = await this.flow.lock(tx, found.orderId);
      const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, include: { payment: true } });
      if (refund.status !== 'PENDING') return;
      if (outcome.status === 'pending') {
        await tx.refund.update({ where: { id: refundId }, data: { providerRefundId: outcome.id } });
        return;
      }
      if (outcome.status === 'failed') {
        await tx.refund.update({ where: { id: refundId }, data: { status: 'FAILED', providerRefundId: outcome.id, failureReason: outcome.reason ?? 'Declined by the provider' } });
        await tx.paymentEvent.create({ data: { paymentId: refund.paymentId, type: 'refund.failed', source: 'PROVIDER', data: { refundId, reason: outcome.reason ?? null } } });
        await tx.orderEvent.create({ data: { orderId: order.id, message: `Refund of ${formatInr(refund.amount)} failed: ${outcome.reason ?? 'declined by the provider'}`, isPublic: false } });
        await this.notifications.notifyStaff(tx, 'orders:refund', { type: 'refund', title: `Refund failed for ${order.number}`, body: outcome.reason ?? 'The provider declined it.', link: `/admin/orders/${order.id}` });
        businessEvents.inc({ event: 'refund_failed' });
        return;
      }
      await tx.refund.update({ where: { id: refundId }, data: { status: 'PROCESSED', providerRefundId: outcome.id, processedAt: new Date() } });
      const back = refund.payment.refundedAmount.plus(refund.amount);
      await tx.payment.update({ where: { id: refund.paymentId }, data: { refundedAmount: back, status: back.equals(refund.payment.amount) ? 'REFUNDED' : 'PARTIALLY_REFUNDED' } });
      await tx.paymentEvent.create({ data: { paymentId: refund.paymentId, type: 'refund.processed', source: 'PROVIDER', data: { refundId, amount: refund.amount.toFixed(2) } } });

      // An accidental second charge is paid back in full without touching the order's own balance.
      const isExtra = order.payments.find((p) => p.capturedAt)?.id !== refund.paymentId;
      if (!isExtra) {
        const total = order.refundedTotal.plus(refund.amount);
        const full = total.greaterThanOrEqualTo(order.total);
        const paymentStatus = full ? ('REFUNDED' as const) : ('PARTIALLY_REFUNDED' as const);
        const message = `${formatInr(refund.amount)} refunded`;
        const closes = (order.status === 'CANCELLED' && full) || order.status === 'RETURNED';
        if (closes) {
          await this.flow.move(tx, order, 'REFUNDED', SYSTEM, message, { refundedTotal: total, paymentStatus });
          await tx.returnRequest.updateMany({ where: { orderId: order.id, type: 'RETURN', status: 'RECEIVED' }, data: { status: 'COMPLETED', resolvedAt: new Date() } });
        } else {
          await tx.order.update({ where: { id: order.id }, data: { refundedTotal: total, paymentStatus } });
          await this.flow.note(tx, order.id, message, SYSTEM);
        }
      } else await this.flow.note(tx, order.id, `Duplicate payment of ${formatInr(refund.amount)} refunded`, SYSTEM);
      await this.mailer.refunded(tx, order, refundId, refund.amount);
      businessEvents.inc({ event: 'refund_processed' });
    });
    this.email.kick();
  }

  /** Retry job: repeats requests that never got an answer, and asks once an hour about refunds the bank still holds. */
  async retryPending(): Promise<void> {
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const rows = await this.prisma.refund.findMany({
      where: { status: 'PENDING', OR: [{ providerRefundId: null, createdAt: { lt: ago(1) } }, { providerRefundId: { not: null }, updatedAt: { lt: ago(60) } }] },
      select: { id: true, providerRefundId: true },
      orderBy: { updatedAt: 'asc' },
      take: 20,
    });
    for (const r of rows) await (r.providerRefundId ? this.ask(r.id, r.providerRefundId) : this.submit(r.id));
  }

  /** For the day a webhook gets lost. */
  private async ask(refundId: string, providerRefundId: string): Promise<void> {
    try {
      await this.apply(refundId, await this.gateway.refundById(providerRefundId));
    } catch (err) {
      if (!(err instanceof GatewayError)) throw err;
      this.logger.warn({ refundId, code: err.code }, 'refund could not be checked');
    }
  }

  async retryFailed(refundId: string, staffId: string): Promise<Refund> {
    const refund = await this.prisma.refund.findUnique({ where: { id: refundId } });
    if (!refund) throw notFound('Refund');
    if (refund.status !== 'FAILED') throw conflict('REFUND_STATE', 'Only a failed refund can be tried again');
    return this.byStaff(refund.orderId, { amount: refund.amount.toFixed(2), reason: refund.reason }, `retry-${refund.id}`, staffId);
  }
}
