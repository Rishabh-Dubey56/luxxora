import { Injectable } from '@nestjs/common';
import type { Prisma } from '@luxora/database';
import type { AdminReturnRow, OrderDetail, Page } from '@luxora/shared-types';
import type { adminReturnQuery, ReturnDecisionInput, ReturnRequestInput } from '@luxora/validation';
import type { z } from 'zod';
import { badRequest, conflict, notFound } from '../common/errors.js';
import type { AuthContext } from '../common/http.js';
import { formatInr, ZERO } from '../common/money.js';
import { pageArgs, toPage } from '../common/paging.js';
import { PrismaService } from '../common/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { EmailService } from '../notifications/email.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import { effectivePrice } from '../products/pricing.js';
import { OrderFlow, type Actor } from './order-flow.service.js';
import { OrderMailer } from './order-mailer.js';
import { detailInclude, returnDeadline, returnedQuantity, returnInclude, toReturn } from './order.mapper.js';
import { OrdersService } from './orders.service.js';

/** What each step may follow. A refund, not a click, completes a RETURN. */
const NEXT = { REQUESTED: ['APPROVED', 'REJECTED'], APPROVED: ['RECEIVED', 'REJECTED'], RECEIVED: ['COMPLETED'], REJECTED: [], COMPLETED: [] } as const;

@Injectable()
export class ReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly flow: OrderFlow,
    private readonly inventory: InventoryService,
    private readonly mailer: OrderMailer,
    private readonly email: EmailService,
    private readonly notifications: NotificationService,
  ) {}

  async request(auth: AuthContext, orderId: string, input: ReturnRequestInput): Promise<OrderDetail> {
    await this.prisma.tx(async (tx) => {
      const order = await this.flow.lock(tx, orderId);
      if (order.userId !== auth.userId) throw notFound('Order');
      const deadline = returnDeadline(order.deliveredAt);
      if (order.status !== 'DELIVERED' || !deadline) throw conflict('NOT_RETURNABLE', 'Only a delivered order can be returned');
      if (deadline <= new Date()) throw conflict('RETURN_WINDOW', 'The return window for this order has closed');
      const { items } = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: detailInclude.items } });
      if (new Set(input.items.map((i) => i.orderItemId)).size !== input.items.length) throw badRequest('ITEMS', 'List each item once');
      for (const wanted of input.items) {
        const item = items.find((i) => i.id === wanted.orderItemId);
        if (!item) throw badRequest('ITEMS', 'That item is not part of this order');
        if (!item.isReturnable) throw badRequest('ITEMS', `${item.productName} cannot be returned`);
        const left = item.quantity - returnedQuantity(item);
        if (wanted.quantity > left) throw badRequest('ITEMS', left ? `Only ${left} of ${item.productName} can still be returned` : `${item.productName} was already returned`);
        if (input.type === 'EXCHANGE') {
          if (!wanted.exchangeVariantId) throw badRequest('EXCHANGE', `Choose what to swap ${item.productName} for`);
          const swap = await tx.productVariant.findUnique({ where: { id: wanted.exchangeVariantId }, include: { inventory: true } });
          if (!swap?.isActive || swap.productId !== item.productId) throw badRequest('EXCHANGE', 'Choose another option of the same product');
          if (swap.id !== item.variantId && !effectivePrice(swap).price.equals(item.unitPrice)) throw badRequest('EXCHANGE', 'Exchanges are for the same price. Return this item and order the other one instead.');
          if ((swap.inventory?.onHand ?? 0) - (swap.inventory?.reserved ?? 0) < wanted.quantity) throw conflict('OUT_OF_STOCK', 'That option is out of stock');
        }
      }
      const request = await tx.returnRequest.create({
        data: {
          orderId, userId: auth.userId, type: input.type, reason: input.reason, details: input.details,
          items: { create: input.items.map((i) => ({ orderItemId: i.orderItemId, quantity: i.quantity, exchangeVariantId: input.type === 'EXCHANGE' ? i.exchangeVariantId : null })) },
        },
      });
      const word = input.type === 'RETURN' ? 'Return' : 'Exchange';
      await this.flow.move(tx, order, 'RETURN_REQUESTED', { type: 'CUSTOMER', id: auth.userId }, `${word} requested: ${input.reason}`);
      await this.mailer.returnUpdate(tx, order, `${request.id}:requested`, `${word} requested`, 'We got your request and will answer within one working day.');
      await this.notifications.notifyStaff(tx, 'orders:write', { type: 'return', title: `${word} requested for ${order.number}`, body: input.reason, link: `/admin/orders/${order.id}` });
    });
    this.email.kick();
    return this.orders.detail(auth.userId, orderId);
  }

  async list(q: z.infer<typeof adminReturnQuery>): Promise<Page<AdminReturnRow>> {
    const where: Prisma.ReturnRequestWhereInput = { status: q.status };
    const [rows, total] = await Promise.all([
      this.prisma.returnRequest.findMany({ where, include: { ...returnInclude, order: { select: { number: true, customerName: true } } }, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.returnRequest.count({ where }),
    ]);
    return toPage(rows.map((r) => ({ ...toReturn(r), orderId: r.orderId, orderNumber: r.order.number, customer: r.order.customerName })), total, q);
  }

  async decide(id: string, input: ReturnDecisionInput, staffId: string): Promise<{ orderId: string }> {
    const actor: Actor = { type: 'STAFF', id: staffId };
    const { orderId } = (await this.prisma.returnRequest.findUnique({ where: { id }, select: { orderId: true } })) ?? {};
    if (!orderId) throw notFound('Return');
    await this.prisma.tx(async (tx) => {
      const order = await this.flow.lock(tx, orderId);
      const request = await tx.returnRequest.findUniqueOrThrow({ where: { id }, include: returnInclude });
      const allowed: readonly string[] = NEXT[request.status];
      if (!allowed.includes(input.status)) throw conflict('BAD_TRANSITION', `This request is already ${request.status.toLowerCase()}`);
      const exchange = request.type === 'EXCHANGE';
      const word = exchange ? 'Exchange' : 'Return';
      const stock = { orderId, actorId: staffId, reason: `${word} ${order.number}` };
      const save = (data: Prisma.ReturnRequestUpdateInput = {}) => tx.returnRequest.update({ where: { id }, data: { ...data, status: input.status, staffNote: input.note ?? request.staffNote } });
      const tell = (headline: string, detail: string) => this.mailer.returnUpdate(tx, order, `${id}:${input.status}`, headline, detail);

      if (input.status === 'APPROVED') {
        await save();
        await this.flow.note(tx, orderId, `${word} approved. Pickup will be arranged.`, actor);
        return tell(`${word} approved`, `your ${word.toLowerCase()} is approved. Keep the item in its original packaging and our courier will collect it.${input.note ? ` ${input.note}` : ''}`);
      }
      if (input.status === 'REJECTED') {
        if (!input.note) throw badRequest('REASON', 'Tell the customer why', { note: 'Tell the customer why' });
        await save({ resolvedAt: new Date() });
        await this.flow.move(tx, order, 'DELIVERED', actor, `${word} declined: ${input.note}`);
        return tell(`${word} declined`, `we could not accept this ${word.toLowerCase()}. ${input.note}`);
      }
      if (input.status === 'RECEIVED') {
        await save();
        const back = request.items.filter((i) => i.orderItem.variantId).map((i) => ({ variantId: i.orderItem.variantId!, quantity: i.quantity }));
        if (input.restock) await this.inventory.restock(tx, back, stock);
        if (exchange) {
          await this.flow.note(tx, orderId, 'We received your item and are preparing the replacement.', actor);
          return tell('We received your item', 'your item arrived and we are preparing the replacement.');
        }
        await this.flow.move(tx, order, 'RETURNED', actor, 'Returned items received.');
        const due = request.items.reduce((s, i) => s.plus(i.orderItem.lineTotal.times(i.quantity).dividedBy(i.orderItem.quantity)), ZERO);
        return tell('We received your return', `your items arrived. We will refund ${formatInr(due.toDecimalPlaces(2))} next.`);
      }
      // COMPLETED
      if (!exchange) throw conflict('NEEDS_REFUND', 'A return completes when its refund is processed');
      if (!input.carrier || !input.trackingNumber) throw badRequest('SHIPMENT', 'Enter the replacement shipment', { carrier: 'Enter the carrier', trackingNumber: 'Enter the tracking number' });
      await this.inventory.takeForExchange(tx, request.items.filter((i) => i.exchangeVariantId).map((i) => ({ variantId: i.exchangeVariantId!, quantity: i.quantity, label: i.orderItem.productName })), stock);
      const shipment = await tx.shipment.create({ data: { orderId, kind: 'REPLACEMENT', carrier: input.carrier, trackingNumber: input.trackingNumber } });
      await save({ resolvedAt: new Date() });
      await this.flow.move(tx, order, 'DELIVERED', actor, `Replacement shipped with ${shipment.carrier}, tracking ${shipment.trackingNumber}.`);
      return tell('Your replacement is on its way', `we shipped it with ${shipment.carrier}, tracking number ${shipment.trackingNumber}.`);
    });
    this.email.kick();
    return { orderId };
  }
}
