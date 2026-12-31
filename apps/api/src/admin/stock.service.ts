import { Injectable } from '@nestjs/common';
import { Prisma } from '@luxora/database';
import type { InventoryRow, Page, StockMovementRow } from '@luxora/shared-types';
import type { inventoryQuery, movementQuery, stockAdjustSchema } from '@luxora/validation';
import type { z } from 'zod';
import { notFound } from '../common/errors.js';
import { pageArgs, toPage } from '../common/paging.js';
import { PrismaService } from '../common/prisma.service.js';
import { RedisService } from '../common/redis.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { variantLabel } from '../products/product.mapper.js';

const include = {
  inventory: true,
  images: { orderBy: { sortOrder: 'asc' }, take: 1 },
  product: { select: { id: true, name: true, images: { orderBy: { sortOrder: 'asc' }, take: 1 } } },
} satisfies Prisma.ProductVariantInclude;
type Row = Prisma.ProductVariantGetPayload<{ include: typeof include }>;

function toInventory(v: Row): InventoryRow {
  const onHand = v.inventory?.onHand ?? 0;
  const reserved = v.inventory?.reserved ?? 0;
  const available = onHand - reserved;
  const lowStockThreshold = v.inventory?.lowStockThreshold ?? 0;
  return {
    variantId: v.id, productId: v.product.id, productName: v.product.name, variantLabel: variantLabel(v), sku: v.sku, image: v.images[0]?.url ?? v.product.images[0]?.url ?? null,
    onHand, reserved, available, lowStockThreshold, state: available <= 0 ? 'OUT' : available <= lowStockThreshold ? 'LOW' : 'OK',
  };
}

@Injectable()
export class StockService {
  constructor(private readonly prisma: PrismaService, private readonly inventory: InventoryService, private readonly redis: RedisService) {}

  async list(q: z.infer<typeof inventoryQuery>): Promise<Page<InventoryRow>> {
    const free = Prisma.sql`i."onHand" - i."reserved"`;
    const state = q.state === 'OUT' ? Prisma.sql`AND ${free} <= 0` : q.state === 'LOW' ? Prisma.sql`AND ${free} > 0 AND ${free} <= i."lowStockThreshold"` : Prisma.empty;
    const like = `%${(q.q ?? '').replace(/[\\%_]/g, '\\$&')}%`;
    const term = q.q ? Prisma.sql`AND (v."sku" ILIKE ${like} OR p."name" ILIKE ${like})` : Prisma.empty;
    const from = Prisma.sql`FROM "ProductVariant" v JOIN "Product" p ON p."id" = v."productId" JOIN "Inventory" i ON i."variantId" = v."id" WHERE v."isActive" AND p."status" <> 'ARCHIVED' ${state} ${term}`;
    const { skip, take } = pageArgs(q);
    const [ids, [count]] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`SELECT v."id" ${from} ORDER BY (${free} <= i."lowStockThreshold") DESC, p."name", v."sortOrder" LIMIT ${take} OFFSET ${skip}`,
      this.prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n ${from}`,
    ]);
    const rows = await this.prisma.productVariant.findMany({ where: { id: { in: ids.map((x) => x.id) } }, include });
    return toPage(ids.flatMap(({ id }) => rows.filter((r) => r.id === id).map(toInventory)), count!.n, q);
  }

  async adjust(variantId: string, input: z.infer<typeof stockAdjustSchema>, staffId: string): Promise<{ before: number; row: InventoryRow }> {
    const variant = await this.prisma.productVariant.findUnique({ where: { id: variantId }, include });
    if (!variant?.inventory) throw notFound('Variant');
    await this.prisma.tx(async (tx) => {
      if (input.lowStockThreshold !== undefined) await tx.inventory.update({ where: { variantId }, data: { lowStockThreshold: input.lowStockThreshold } });
      if (input.delta) await this.inventory.adjust(tx, variantId, input.delta, { actorId: staffId, reason: input.reason });
    });
    await this.redis.bump('catalog');
    return { before: variant.inventory.onHand, row: toInventory(await this.prisma.productVariant.findUniqueOrThrow({ where: { id: variantId }, include })) };
  }

  async movements(q: z.infer<typeof movementQuery>): Promise<Page<StockMovementRow>> {
    const where = { variantId: q.variantId };
    const [rows, total] = await Promise.all([
      this.prisma.stockMovement.findMany({ where, orderBy: { createdAt: 'desc' }, include: { variant: { select: { sku: true, product: { select: { name: true } } } } }, ...pageArgs(q) }),
      this.prisma.stockMovement.count({ where }),
    ]);
    const present = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))];
    const [orders, people] = await Promise.all([
      this.prisma.order.findMany({ where: { id: { in: present(rows.map((r) => r.orderId)) } }, select: { id: true, number: true } }),
      this.prisma.user.findMany({ where: { id: { in: present(rows.map((r) => r.actorId)) } }, select: { id: true, name: true } }),
    ]);
    const orderOf = new Map(orders.map((o) => [o.id, o.number]));
    const nameOf = new Map(people.map((p) => [p.id, p.name]));
    return toPage(
      rows.map((m) => ({
        id: m.id, type: m.type, onHandDelta: m.onHandDelta, reservedDelta: m.reservedDelta, onHandAfter: m.onHandAfter, reservedAfter: m.reservedAfter, reason: m.reason,
        orderNumber: (m.orderId && orderOf.get(m.orderId)) ?? null, actor: (m.actorId && nameOf.get(m.actorId)) ?? null, sku: m.variant.sku, productName: m.variant.product.name, createdAt: m.createdAt.toISOString(),
      })),
      total,
      q,
    );
  }
}
