import { Injectable } from '@nestjs/common';
import type { ActorType, Prisma } from '@luxora/database';
import { canTransition, ORDER_STATUS_LABELS, type OrderStatus } from '@luxora/shared-types';
import { conflict, notFound } from '../common/errors.js';
import { businessEvents } from '../common/metrics.js';
import type { Dec } from '../common/money.js';
import type { Db } from '../common/prisma.service.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { InventoryService, type StockLine } from '../inventory/inventory.service.js';
import { OrderMailer } from './order-mailer.js';

const include = {
  items: { orderBy: { id: 'asc' } },
  payments: { orderBy: { createdAt: 'asc' } },
  user: { select: { emailOrderUpdates: true } },
} satisfies Prisma.OrderInclude;
export type FlowOrder = Prisma.OrderGetPayload<{ include: typeof include }>;

export interface Actor {
  type: ActorType;
  id?: string;
}
export const SYSTEM: Actor = { type: 'SYSTEM' };

const stockLines = (o: FlowOrder): StockLine[] => o.items.filter((i) => i.variantId).map((i) => ({ variantId: i.variantId!, quantity: i.quantity, label: i.productName }));

/**
 * The steps every order change is built from. All of them expect the order row to be locked by `lock`
 * in the caller's transaction, so a webhook, a customer and a staff member can never interleave.
 */
@Injectable()
export class OrderFlow {
  constructor(
    private readonly inventory: InventoryService,
    private readonly coupons: CouponsService,
    private readonly mailer: OrderMailer,
  ) {}

  async lock(tx: Db, id: string): Promise<FlowOrder> {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Order" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!rows.length) throw notFound('Order');
    return tx.order.findUniqueOrThrow({ where: { id }, include });
  }

  async note(tx: Db, orderId: string, message: string, actor: Actor, opts: { from?: OrderStatus; to?: OrderStatus; isPublic?: boolean } = {}): Promise<void> {
    await tx.orderEvent.create({ data: { orderId, message, fromStatus: opts.from, toStatus: opts.to, isPublic: opts.isPublic ?? true, actorType: actor.type, actorId: actor.id } });
  }

  /** The one place an order's status changes. */
  async move(tx: Db, order: FlowOrder, to: OrderStatus, actor: Actor, message: string, data: Prisma.OrderUncheckedUpdateInput = {}): Promise<void> {
    if (!canTransition(order.status, to))
      throw conflict('BAD_TRANSITION', `An order that is ${ORDER_STATUS_LABELS[order.status].toLowerCase()} cannot become ${ORDER_STATUS_LABELS[to].toLowerCase()}`);
    await tx.order.update({ where: { id: order.id }, data: { ...data, status: to } });
    await this.note(tx, order.id, message, actor, { from: order.status, to });
    order.status = to;
  }

  /** Turns the reservation into a sale once the order is paid, or its cash on delivery is confirmed. */
  async confirm(tx: Db, order: FlowOrder, actor: Actor, message: string, data: Prisma.OrderUncheckedUpdateInput = {}): Promise<void> {
    await this.inventory.commit(tx, stockLines(order), { orderId: order.id, actorId: actor.id });
    await this.countSales(tx, order, 1);
    await this.move(tx, order, 'CONFIRMED', actor, message, { ...data, stockState: 'COMMITTED', confirmedAt: new Date(), reservationExpiresAt: null });
    await this.mailer.confirmed(tx, order);
    businessEvents.inc({ event: 'order_confirmed' });
  }

  /** Ends the order, returns its stock and coupon, and closes unpaid payments. Refunds are the caller's job. */
  async cancel(tx: Db, order: FlowOrder, reason: string, actor: Actor, refund: Dec | null): Promise<void> {
    const wasSold = order.stockState === 'COMMITTED';
    const ctx = { orderId: order.id, actorId: actor.id, reason };
    if (wasSold) {
      await this.inventory.restock(tx, stockLines(order), ctx);
      await this.countSales(tx, order, -1);
    } else if (order.stockState === 'RESERVED') await this.inventory.release(tx, stockLines(order), ctx);
    await this.coupons.release(tx, order.id);
    await tx.payment.updateMany({ where: { orderId: order.id, status: { in: ['CREATED', 'FAILED'] } }, data: { status: 'CANCELLED' } });
    await this.move(tx, order, 'CANCELLED', actor, `Cancelled: ${reason}`, { stockState: 'RELEASED', cancelReason: reason, cancelledAt: new Date(), reservationExpiresAt: null });
    await this.mailer.cancelled(tx, order, reason, refund);
    businessEvents.inc({ event: 'order_cancelled' });
  }

  private async countSales(tx: Db, order: FlowOrder, sign: 1 | -1) {
    const byProduct = new Map<string, number>();
    for (const i of order.items) if (i.productId) byProduct.set(i.productId, (byProduct.get(i.productId) ?? 0) + i.quantity);
    // Sorted so concurrent confirmations take the product rows in the same order.
    for (const [id, quantity] of [...byProduct].sort(([a], [b]) => a.localeCompare(b)))
      await tx.$executeRaw`UPDATE "Product" SET "soldCount" = greatest(0, "soldCount" + ${sign * quantity}) WHERE "id" = ${id}::uuid`;
  }
}
