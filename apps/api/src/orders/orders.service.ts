import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@luxora/database';
import {
  ACTIVE_STATUSES, CANCELLABLE_ON_REQUEST, CUSTOMER_CANCELLABLE, ORDER_STATUS_LABELS, STAFF_STATUS_STEPS, type AdminOrderDetail, type AdminOrderRow, type OrderDetail, type OrderSummary, type Page, type PaymentMethod,
} from '@luxora/shared-types';
import type { adminOrderQuery, CheckoutInput, OrderStatusInput } from '@luxora/validation';
import type { Logger } from 'pino';
import type { z } from 'zod';
import { CartService } from '../cart/cart.service.js';
import { openValue, readableCode } from '../common/crypto.js';
import { badRequest, conflict, notFound } from '../common/errors.js';
import type { AuthContext } from '../common/http.js';
import { LOGGER } from '../common/logger.js';
import { businessEvents } from '../common/metrics.js';
import { formatInr, str, ZERO, type Dec } from '../common/money.js';
import { pageArgs, toPage } from '../common/paging.js';
import { PrismaService, type Db } from '../common/prisma.service.js';
import { ENV, type Env } from '../config/env.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { EmailService } from '../notifications/email.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import { PaymentGateway } from '../payments/gateway.js';
import { PaymentsService } from '../payments/payments.service.js';
import { RefundsService } from '../payments/refunds.service.js';
import { variantLabel } from '../products/product.mapper.js';
import { ShippingService } from '../shipping/shipping.service.js';
import { UsersService } from '../users/users.service.js';
import { OrderFlow, SYSTEM, type Actor, type FlowOrder } from './order-flow.service.js';
import { COD_PURPOSE, OrderMailer } from './order-mailer.js';
import { detailInclude, summaryInclude, toDetail, toSummary, wantsToCancel, wantsToCancelWhere, type DetailRow } from './order.mapper.js';

const ISSUE_TEXT = { OUT_OF_STOCK: 'is sold out', NOT_ENOUGH_STOCK: 'has less stock than you asked for', UNAVAILABLE: 'is no longer available' } as const;

@Injectable()
export class OrdersService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(LOGGER) private readonly logger: Logger,
    private readonly prisma: PrismaService,
    private readonly cart: CartService,
    private readonly coupons: CouponsService,
    private readonly shipping: ShippingService,
    private readonly inventory: InventoryService,
    private readonly users: UsersService,
    private readonly flow: OrderFlow,
    private readonly gateway: PaymentGateway,
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly mailer: OrderMailer,
    private readonly email: EmailService,
    private readonly notifications: NotificationService,
  ) {}

  /** Why a payment method cannot be used for this total, or null when it can. */
  methodProblem(method: PaymentMethod, total: Dec): string | null {
    if (method === 'RAZORPAY') return this.gateway.mode === 'off' ? 'Online payment is not set up on this store yet' : null;
    if (!this.env.COD_ENABLED) return 'Cash on delivery is not offered right now';
    return total.greaterThan(this.env.COD_MAX_AMOUNT) ? `Cash on delivery is available up to ${formatInr(this.env.COD_MAX_AMOUNT)}` : null;
  }

  // ───────────── placing an order

  /**
   * Everything that must agree happens in one transaction: the cart is locked, prices are read again,
   * stock is held, the coupon is spent and the order is written. The key makes a double click harmless.
   */
  async place(auth: AuthContext, input: CheckoutInput, idempotencyKey: string): Promise<OrderDetail> {
    const mine = { userId_idempotencyKey: { userId: auth.userId, idempotencyKey } };
    try {
      const id = await this.prisma.tx(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Cart" WHERE "userId" = ${auth.userId}::uuid FOR UPDATE`;
        const before = await tx.order.findUnique({ where: mine, select: { id: true } });
        return before ? before.id : this.write(tx, auth, input, idempotencyKey);
      });
      this.email.kick();
      return this.detail(auth.userId, id);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const existing = await this.prisma.order.findUnique({ where: mine, select: { id: true } });
        if (existing) return this.detail(auth.userId, existing.id);
      }
      throw err;
    }
  }

  private async write(tx: Db, auth: AuthContext, input: CheckoutInput, idempotencyKey: string): Promise<string> {
    const methods = await this.shipping.active(tx);
    const method = methods.find((m) => m.code === input.shippingMethod);
    if (!method) throw badRequest('SHIPPING', 'Choose a delivery option', { shippingMethod: 'Choose a delivery option' });
    const built = await this.cart.build({ userId: auth.userId }, method.code, tx);
    if (!built.lines.length) throw badRequest('EMPTY_CART', 'Your cart is empty');
    const broken = built.lines.find((l) => l.issue);
    if (broken) throw conflict('CART_CHANGED', `${broken.name} ${ISSUE_TEXT[broken.issue!]}. Update your cart to continue.`);
    if (built.couponIssue) throw conflict('COUPON', `${built.couponIssue}. Remove the coupon to continue.`);
    const { priced } = built;
    if (input.expectedTotal && input.expectedTotal !== str(priced.total)) throw conflict('TOTAL_CHANGED', `The total is now ${formatInr(priced.total)}. Review your order and place it again.`);
    const refusal = this.methodProblem(input.paymentMethod, priced.total);
    if (refusal) throw badRequest('PAYMENT_METHOD', refusal, { paymentMethod: refusal });

    const cod = input.paymentMethod === 'COD';
    const now = Date.now();
    const number = `LX${new Date(now).toISOString().slice(2, 10).replaceAll('-', '')}-${readableCode(6)}`;
    const dates = this.shipping.window(method);
    const order = await tx.order.create({
      data: {
        number,
        userId: auth.userId,
        paymentMethod: input.paymentMethod,
        paymentStatus: cod ? 'COD_DUE' : 'PENDING',
        subtotal: priced.subtotal,
        discountTotal: priced.discount,
        shippingFee: priced.shipping,
        taxIncluded: priced.tax,
        total: priced.total,
        couponCode: built.coupon?.code,
        customerName: input.contact.name,
        customerEmail: input.contact.email,
        customerPhone: input.contact.phone,
        shippingAddress: { ...input.address, line2: input.address.line2 || null, landmark: input.address.landmark || null },
        shippingMethodCode: method.code,
        shippingMethodName: method.name,
        estimatedFrom: dates.from,
        estimatedTo: dates.to,
        idempotencyKey,
        reservationExpiresAt: new Date(now + (cod ? this.env.COD_CONFIRM_HOURS * 60 : this.env.PAYMENT_WINDOW_MINUTES) * 60_000),
        items: {
          create: built.items.map(({ row, line, compareAt }, i) => ({
            productId: line.productId,
            variantId: row.variantId,
            productName: row.variant.product.name,
            productSlug: row.variant.product.slug,
            brandName: row.variant.product.brand.name,
            variantLabel: variantLabel(row.variant),
            sku: row.variant.sku,
            imageUrl: row.variant.images[0]?.url ?? row.variant.product.images[0]?.url,
            unitPrice: line.unitPrice,
            compareAtPrice: compareAt,
            quantity: line.quantity,
            discount: priced.lines[i]!.discount,
            taxRate: line.taxRate,
            taxIncluded: priced.lines[i]!.tax,
            lineTotal: priced.lines[i]!.net,
            hsnCode: row.variant.product.hsnCode,
            isReturnable: row.variant.product.isReturnable,
          })),
        },
        payments: { create: { provider: input.paymentMethod, amount: priced.total, receipt: number } },
        events: { create: { message: cod ? 'Order placed. Waiting for you to confirm cash on delivery.' : 'Order placed. Waiting for payment.', toStatus: 'PENDING', actorType: 'CUSTOMER', actorId: auth.userId } },
      },
      include: { items: true, payments: true },
    });
    await this.inventory.reserve(tx, built.items.map((i) => ({ variantId: i.row.variantId, quantity: i.line.quantity, label: i.row.variant.product.name })), { orderId: order.id, actorId: auth.userId });
    if (built.coupon) await this.coupons.redeem(tx, built.coupon.id, auth.userId, order.id);
    await tx.paymentEvent.create({ data: { paymentId: order.payments[0]!.id, type: 'created', source: 'CUSTOMER', actorId: auth.userId, data: { amount: str(priced.total), method: input.paymentMethod } } });
    await tx.cartItem.deleteMany({ where: { cartId: built.cartId! } });
    await tx.cart.update({ where: { id: built.cartId! }, data: { couponId: null } });
    if (input.saveAddress) await this.users.saveCheckoutAddress(tx, auth.userId, input.address);
    if (cod) await this.mailer.codPlaced(tx, order);
    businessEvents.inc({ event: 'order_placed' });
    return order.id;
  }

  // ───────────── customer reads and actions

  async list(userId: string, q: { page: number; pageSize: number; active?: boolean }): Promise<Page<OrderSummary>> {
    const where: Prisma.OrderWhereInput = { userId, ...(q.active && { status: { in: [...ACTIVE_STATUSES] } }) };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({ where, include: summaryInclude, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.order.count({ where }),
    ]);
    return toPage(rows.map(toSummary), total, q);
  }

  /** `userId` is part of the lookup, so another customer's order reads as "not found". */
  async detail(userId: string, id: string): Promise<OrderDetail> {
    const row = await this.prisma.order.findFirst({ where: { id, userId }, include: detailInclude });
    if (!row) throw notFound('Order');
    return this.toDetail(row);
  }

  private async toDetail(row: DetailRow): Promise<OrderDetail> {
    const productIds = row.items.map((i) => i.productId).filter((x): x is string => !!x);
    const reviews = await this.prisma.review.findMany({ where: { userId: row.userId, productId: { in: productIds } }, select: { productId: true } });
    return toDetail(row, new Set(reviews.map((r) => r.productId)));
  }

  /** Cancels at once until the order is packed. From then on the same call asks staff to stop the parcel. */
  async cancelByCustomer(auth: AuthContext, id: string, reason: string): Promise<OrderDetail> {
    const actor: Actor = { type: 'CUSTOMER', id: auth.userId };
    await this.changeAndRefund(id, async (tx, order) => {
      if (order.userId !== auth.userId) throw notFound('Order');
      if (CUSTOMER_CANCELLABLE.includes(order.status)) return this.cancelLocked(tx, order, reason, actor);
      if (!CANCELLABLE_ON_REQUEST.includes(order.status)) throw conflict('CANNOT_CANCEL', `This order is already ${ORDER_STATUS_LABELS[order.status].toLowerCase()} and can no longer be cancelled`);
      if (order.cancelRequestedAt) throw conflict('ALREADY_ASKED', order.cancelRequestAnswer ? 'We could not cancel this order. Our answer is on the order page.' : 'You already asked us to cancel this order. We will answer soon.');
      await tx.order.update({ where: { id }, data: { cancelRequestedAt: new Date(), cancelRequestReason: reason } });
      await this.flow.note(tx, id, `Cancellation requested: ${reason}`, actor);
      await this.notifications.notifyStaff(tx, 'orders:write', { type: 'order', title: `${order.number}: the customer wants to cancel`, body: reason, link: `/admin/orders/${id}` });
      return null;
    });
    return this.detail(auth.userId, id);
  }

  /** Runs a change on the locked order and, when it opened a refund, sends the money back afterwards. */
  private async changeAndRefund(id: string, change: (tx: Db, order: FlowOrder) => Promise<string | null>): Promise<void> {
    const refundId = await this.prisma.tx(async (tx) => change(tx, await this.flow.lock(tx, id)));
    if (refundId) await this.refunds.submit(refundId);
    this.email.kick();
  }

  /** Cancels and, when money was taken, opens a refund of all of it. */
  private async cancelLocked(tx: Db, order: FlowOrder, reason: string, actor: Actor): Promise<string | null> {
    const paid = order.payments.find((p) => p.capturedAt);
    const due = paid ? await this.refunds.refundable(tx, paid) : ZERO;
    const owes = due.greaterThan(0);
    await this.flow.cancel(tx, order, reason, actor, owes ? due : null);
    return paid && owes ? (await this.refunds.open(tx, order, paid, { amount: due, reason: `Order cancelled: ${reason}`, key: `cancel-${order.id}`, actor })).id : null;
  }

  /** The link in the cash on delivery email. Works without signing in, because the link itself is signed. */
  async confirmCod(token: string): Promise<{ number: string; orderId: string }> {
    const id = openValue(this.env.CSRF_SECRET, COD_PURPOSE, token);
    if (!id) throw badRequest('LINK_EXPIRED', 'This confirmation link has expired or is not valid');
    const number = await this.prisma.tx(async (tx) => {
      const order = await this.flow.lock(tx, id);
      if (order.status === 'CANCELLED') throw conflict('ORDER_CLOSED', 'This order was cancelled');
      if (order.status === 'PENDING') await this.flow.confirm(tx, order, { type: 'CUSTOMER', id: order.userId }, 'Cash on delivery confirmed');
      return order.number;
    });
    this.email.kick();
    return { number, orderId: id };
  }

  /** The same confirmation from the signed-in order page. */
  async confirmCodSignedIn(auth: AuthContext, id: string): Promise<OrderDetail> {
    await this.prisma.tx(async (tx) => {
      const order = await this.flow.lock(tx, id);
      if (order.userId !== auth.userId) throw notFound('Order');
      if (order.paymentMethod !== 'COD' || order.status !== 'PENDING') throw conflict('NOT_WAITING', 'This order does not need confirming');
      await this.flow.confirm(tx, order, { type: 'CUSTOMER', id: auth.userId }, 'Cash on delivery confirmed');
    });
    this.email.kick();
    return this.detail(auth.userId, id);
  }

  // ───────────── back office

  async adminList(q: z.infer<typeof adminOrderQuery>): Promise<Page<AdminOrderRow>> {
    const where: Prisma.OrderWhereInput = {
      ...(q.status === 'CANCEL_REQUESTED' ? wantsToCancelWhere : { status: q.status }),
      paymentMethod: q.paymentMethod,
      ...((q.from || q.to) && { createdAt: { gte: q.from, lte: q.to } }),
      ...(q.q && {
        OR: [
          { number: { contains: q.q.toUpperCase() } },
          { customerEmail: { contains: q.q.toLowerCase() } },
          { customerName: { contains: q.q, mode: 'insensitive' } },
          { customerPhone: { contains: q.q.replace(/\s/g, '') } },
        ],
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: { ...summaryInclude, _count: { select: { returnRequests: { where: { status: { in: ['REQUESTED', 'APPROVED', 'RECEIVED'] } } } } } },
        orderBy: { createdAt: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.order.count({ where }),
    ]);
    return toPage(
      rows.map((o) => ({ ...toSummary(o), customer: { id: o.userId, name: o.customerName, email: o.customerEmail }, hasOpenReturn: o._count.returnRequests > 0, wantsToCancel: wantsToCancel(o) })),
      total,
      q,
    );
  }

  async adminDetail(id: string): Promise<AdminOrderDetail> {
    const row = await this.prisma.order.findUnique({
      where: { id },
      include: { ...detailInclude, payments: { orderBy: { createdAt: 'asc' }, include: { events: { orderBy: { createdAt: 'asc' } } } } },
    });
    if (!row) throw notFound('Order');
    const actorIds = [...new Set(row.events.map((e) => e.actorId).filter((x): x is string => !!x))];
    const [names, left, detail] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } }),
      Promise.all(row.payments.map((p) => this.refunds.refundable(this.prisma, p))),
      this.toDetail(row),
    ]);
    const nameOf = new Map(names.map((n) => [n.id, n.name]));
    const next = STAFF_STATUS_STEPS[row.status] ?? null;
    return {
      ...detail,
      userId: row.userId,
      internalEvents: row.events.map((e) => ({
        id: e.id,
        message: e.message,
        status: e.toStatus,
        actor: e.actorType === 'SYSTEM' ? 'System' : ((e.actorId && nameOf.get(e.actorId)) ?? 'Unknown'),
        isPublic: e.isPublic,
        at: e.createdAt.toISOString(),
      })),
      payments: row.payments.map((p) => ({
        id: p.id,
        provider: p.provider,
        status: p.status,
        amount: str(p.amount),
        refundedAmount: str(p.refundedAmount),
        providerOrderId: p.providerOrderId,
        providerPaymentId: p.providerPaymentId,
        instrument: p.instrument,
        errorMessage: p.errorMessage,
        createdAt: p.createdAt.toISOString(),
        capturedAt: p.capturedAt?.toISOString() ?? null,
        events: p.events.map((e) => ({ id: e.id, type: e.type, source: e.source, at: e.createdAt.toISOString() })),
      })),
      // Only a verified payment can confirm an online order, and a parcel does not leave while its customer
      // waits for an answer about cancelling. Staff get no button for either.
      nextStatus: (row.status === 'PENDING' && row.paymentMethod === 'RAZORPAY') || (row.status === 'PACKED' && wantsToCancel(row)) ? null : next,
      canStaffCancel: [...CUSTOMER_CANCELLABLE, ...CANCELLABLE_ON_REQUEST].includes(row.status),
      refundable: str(left.reduce((s, x) => s.plus(x), ZERO)),
    };
  }

  async advance(id: string, input: OrderStatusInput, staffId: string): Promise<AdminOrderDetail> {
    const actor: Actor = { type: 'STAFF', id: staffId };
    if (input.status === 'CANCELLED') {
      if (!input.note) throw badRequest('REASON', 'Give a reason for the cancellation', { note: 'Give a reason for the cancellation' });
      const reason = input.note;
      await this.changeAndRefund(id, (tx, order) => this.cancelLocked(tx, order, reason, actor));
      return this.adminDetail(id);
    }
    await this.prisma.tx(async (tx) => {
      const order = await this.flow.lock(tx, id);
      if (STAFF_STATUS_STEPS[order.status] !== input.status)
        throw conflict('BAD_TRANSITION', `An order that is ${ORDER_STATUS_LABELS[order.status].toLowerCase()} cannot become ${ORDER_STATUS_LABELS[input.status].toLowerCase()}`);
      const note = input.note ? ` ${input.note}` : '';
      switch (input.status) {
        case 'CONFIRMED':
          if (order.paymentMethod !== 'COD') throw conflict('NEEDS_PAYMENT', 'An online order is confirmed by its payment');
          return this.flow.confirm(tx, order, actor, `Cash on delivery confirmed by our team.${note}`);
        case 'SHIPPED': {
          if (wantsToCancel(order)) throw conflict('CANCEL_REQUESTED', 'The customer asked to cancel this order. Cancel it or answer the request first.');
          const shipment = await tx.shipment.create({ data: { orderId: id, carrier: input.carrier!, trackingNumber: input.trackingNumber!, trackingUrl: input.trackingUrl } });
          await this.flow.move(tx, order, 'SHIPPED', actor, `Shipped with ${shipment.carrier}, tracking ${shipment.trackingNumber}.${note}`);
          return this.mailer.shipped(tx, order, shipment);
        }
        case 'OUT_FOR_DELIVERY':
          await this.flow.move(tx, order, 'OUT_FOR_DELIVERY', actor, `Out for delivery.${note}`);
          return this.mailer.outForDelivery(tx, order);
        case 'DELIVERED':
          return this.deliver(tx, order, actor, input, note);
        default:
          return this.flow.move(tx, order, input.status, actor, `${ORDER_STATUS_LABELS[input.status]}.${note}`);
      }
    });
    this.email.kick();
    return this.adminDetail(id);
  }

  private async deliver(tx: Db, order: FlowOrder, actor: Actor, input: OrderStatusInput, note: string) {
    const now = new Date();
    const cash = order.payments.find((p) => p.provider === 'COD' && !p.capturedAt);
    if (cash) {
      if (!input.codCollected) throw badRequest('COD_COLLECTION', `Confirm that ${formatInr(order.total)} was collected`, { codCollected: `Confirm that ${formatInr(order.total)} was collected` });
      await tx.payment.update({ where: { id: cash.id }, data: { status: 'CAPTURED', capturedAt: now, instrument: 'cash' } });
      await tx.paymentEvent.create({ data: { paymentId: cash.id, type: 'captured', source: 'STAFF', actorId: actor.id, data: { amount: str(cash.amount) } } });
    }
    await tx.shipment.updateMany({ where: { orderId: order.id, deliveredAt: null }, data: { deliveredAt: now } });
    await this.flow.move(tx, order, 'DELIVERED', actor, `Delivered.${note}`, { deliveredAt: now, ...(cash && { paymentStatus: 'PAID' }) });
    await this.mailer.delivered(tx, order);
  }

  /** Tells a customer who asked to cancel that the parcel cannot be stopped. Agreeing is cancelling the order. */
  async declineCancel(id: string, answer: string, staffId: string): Promise<AdminOrderDetail> {
    await this.prisma.tx(async (tx) => {
      const order = await this.flow.lock(tx, id);
      if (!wantsToCancel(order)) throw conflict('NO_REQUEST', 'There is no open request to cancel this order');
      await tx.order.update({ where: { id }, data: { cancelRequestAnswer: answer } });
      await this.flow.note(tx, id, `Cancellation not possible: ${answer}`, { type: 'STAFF', id: staffId });
      await this.mailer.cancelDeclined(tx, order, answer);
    });
    this.email.kick();
    return this.adminDetail(id);
  }

  async addNote(id: string, note: string, staffId: string): Promise<AdminOrderDetail> {
    if (!(await this.prisma.order.findUnique({ where: { id }, select: { id: true } }))) throw notFound('Order');
    await this.flow.note(this.prisma, id, note, { type: 'STAFF', id: staffId }, { isPublic: false });
    return this.adminDetail(id);
  }

  // ───────────── abandoned orders

  /** Closes orders nobody paid for or confirmed, and hands the items back to the cart. */
  async expireStale(): Promise<number> {
    const due = await this.prisma.order.findMany({
      where: { status: 'PENDING', reservationExpiresAt: { lte: new Date() } },
      select: { id: true, paymentMethod: true },
      orderBy: { reservationExpiresAt: 'asc' },
      take: 50,
    });
    let closed = 0;
    for (const { id, paymentMethod } of due) {
      try {
        if (paymentMethod === 'RAZORPAY' && (await this.payments.reconcile(id))) continue;
        const expired = await this.prisma.tx(async (tx) => {
          const order = await this.flow.lock(tx, id);
          if (order.status !== 'PENDING' || !order.reservationExpiresAt || order.reservationExpiresAt > new Date()) return false;
          await this.cancelLocked(tx, order, paymentMethod === 'COD' ? 'Cash on delivery was not confirmed in time' : 'Payment was not completed in time', SYSTEM);
          await this.cart.restore(tx, order.userId, order.items);
          return true;
        });
        if (expired) closed++;
      } catch (err) {
        // The provider may be down. The order stays open and is tried again on the next run.
        this.logger.warn({ orderId: id, err: err instanceof Error ? err.message : err }, 'could not expire order');
      }
    }
    if (closed) this.email.kick();
    return closed;
  }
}
