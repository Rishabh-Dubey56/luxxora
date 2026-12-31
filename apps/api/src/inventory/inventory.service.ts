import { Injectable } from '@nestjs/common';
import { Prisma, type StockMovementType } from '@luxora/database';
import { conflict } from '../common/errors.js';
import type { Db } from '../common/prisma.service.js';
import { NotificationService } from '../notifications/notification.service.js';

export interface StockLine {
  variantId: string;
  quantity: number;
  label?: string;
}
interface Context {
  orderId?: string;
  actorId?: string;
  reason?: string;
}
interface Row {
  onHand: number;
  reserved: number;
  lowStockThreshold: number;
}

/**
 * The only code that changes stock. Every change is one conditional UPDATE, so two buyers racing for the
 * last unit are settled by PostgreSQL's row lock: one wins, the other gets a clear error.
 */
@Injectable()
export class InventoryService {
  constructor(private readonly notifications: NotificationService) {}

  /** Holds stock for an unpaid order. */
  reserve(tx: Db, lines: StockLine[], ctx: Context) {
    return this.apply(tx, lines, 'RESERVATION', 0, 1, ctx);
  }
  /** Turns a hold into a sale. */
  commit(tx: Db, lines: StockLine[], ctx: Context) {
    return this.apply(tx, lines, 'SALE', -1, -1, ctx);
  }
  /** Lets go of a hold. */
  release(tx: Db, lines: StockLine[], ctx: Context) {
    return this.apply(tx, lines, 'RELEASE', 0, -1, ctx);
  }
  /** Puts sold units back on the shelf. */
  restock(tx: Db, lines: StockLine[], ctx: Context) {
    return this.apply(tx, lines, 'RESTOCK', 1, 0, ctx);
  }
  /** Takes replacement units for an exchange straight from free stock. */
  takeForExchange(tx: Db, lines: StockLine[], ctx: Context) {
    return this.apply(tx, lines, 'EXCHANGE', -1, 0, ctx);
  }

  async adjust(tx: Db, variantId: string, delta: number, ctx: Context) {
    await this.move(tx, { variantId, quantity: 1 }, delta > 0 ? 'RECEIPT' : 'ADJUSTMENT', delta, 0, ctx);
    await this.syncAvailability(tx, [variantId]);
  }

  private async apply(tx: Db, lines: StockLine[], type: StockMovementType, onHand: number, reserved: number, ctx: Context) {
    // One lock order for everybody means two carts with the same items cannot deadlock.
    const sorted = [...lines].sort((a, b) => a.variantId.localeCompare(b.variantId));
    for (const line of sorted) await this.move(tx, line, type, onHand * line.quantity, reserved * line.quantity, ctx);
    await this.syncAvailability(tx, sorted.map((l) => l.variantId));
  }

  private async move(tx: Db, line: StockLine, type: StockMovementType, onHandDelta: number, reservedDelta: number, ctx: Context) {
    const rows = await tx.$queryRaw<Row[]>`
      UPDATE "Inventory" SET "onHand" = "onHand" + ${onHandDelta}, "reserved" = "reserved" + ${reservedDelta}, "updatedAt" = timezone('utc', now())
      WHERE "variantId" = ${line.variantId}::uuid
        AND "onHand" + ${onHandDelta} >= "reserved" + ${reservedDelta}
        AND "reserved" + ${reservedDelta} >= 0
      RETURNING "onHand", "reserved", "lowStockThreshold"`;
    const row = rows[0];
    if (!row) throw conflict('OUT_OF_STOCK', line.label ? `${line.label} does not have enough stock left` : 'There is not enough stock for this change');
    await tx.stockMovement.create({
      data: { variantId: line.variantId, type, onHandDelta, reservedDelta, onHandAfter: row.onHand, reservedAfter: row.reserved, reason: ctx.reason, orderId: ctx.orderId, actorId: ctx.actorId },
    });
    const after = row.onHand - row.reserved;
    const before = after - onHandDelta + reservedDelta;
    if (after <= row.lowStockThreshold && before > row.lowStockThreshold) await this.alertLowStock(tx, line.variantId, after);
  }

  private async alertLowStock(tx: Db, variantId: string, left: number) {
    const v = await tx.productVariant.findUniqueOrThrow({ where: { id: variantId }, include: { product: { select: { name: true } } } });
    await this.notifications.notifyStaff(tx, 'inventory:write', {
      type: 'stock',
      title: left === 0 ? `${v.product.name} is out of stock` : `${v.product.name} is running low`,
      body: `${v.sku} has ${left} left.`,
      link: `/admin/inventory?q=${encodeURIComponent(v.sku)}`,
    });
  }

  /** Keeps Product.inStock true only while some active variant can be bought. Touches a row only when it flips. */
  private async syncAvailability(tx: Db, variantIds: string[]) {
    await tx.$executeRaw`
      UPDATE "Product" p SET "inStock" = s."inStock" FROM (
        SELECT v."productId", bool_or(v."isActive" AND i."onHand" > i."reserved") AS "inStock"
        FROM "ProductVariant" v JOIN "Inventory" i ON i."variantId" = v."id"
        WHERE v."productId" IN (SELECT "productId" FROM "ProductVariant" WHERE "id" = ANY(${variantIds}::uuid[]))
        GROUP BY v."productId") s
      WHERE p."id" = s."productId" AND p."inStock" IS DISTINCT FROM s."inStock"`;
  }

  /** Recomputes the listing price, discount and availability copied onto Product. */
  async refreshListing(tx: Db, productIds?: string[]) {
    const only = productIds ? Prisma.sql`WHERE v."productId" = ANY(${productIds}::uuid[])` : Prisma.empty;
    return tx.$executeRaw`
      UPDATE "Product" p SET "minPrice" = s."minPrice", "maxDiscountPct" = s."pct", "inStock" = s."inStock"
      FROM (
        SELECT x."productId", coalesce(min(x.eff) FILTER (WHERE x."isActive"), 0) AS "minPrice",
          coalesce(max(CASE WHEN x.ref > x.eff THEN floor((x.ref - x.eff) / x.ref * 100) ELSE 0 END) FILTER (WHERE x."isActive"), 0)::int AS "pct",
          coalesce(bool_or(x."isActive" AND x.free > 0), false) AS "inStock"
        FROM (
          SELECT v."productId", v."isActive", coalesce(i."onHand" - i."reserved", 0) AS free,
            CASE WHEN sale.live THEN v."salePrice" ELSE v."price" END AS eff,
            coalesce(v."compareAtPrice", CASE WHEN sale.live THEN v."price" END) AS ref
          FROM "ProductVariant" v LEFT JOIN "Inventory" i ON i."variantId" = v."id"
          CROSS JOIN LATERAL (SELECT v."salePrice" IS NOT NULL AND coalesce(v."saleStartsAt" <= timezone('utc', now()), true) AND v."saleEndsAt" > timezone('utc', now()) AS live) sale
          ${only}
        ) x GROUP BY x."productId") s
      WHERE p."id" = s."productId" AND (p."minPrice", p."maxDiscountPct", p."inStock") IS DISTINCT FROM (s."minPrice", s."pct", s."inStock")`;
  }
}
