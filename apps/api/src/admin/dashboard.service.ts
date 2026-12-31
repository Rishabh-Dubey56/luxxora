import { Injectable } from '@nestjs/common';
import { Prisma } from '@luxora/database';
import type { DashboardDto } from '@luxora/shared-types';
import { str, ZERO, type Dec } from '../common/money.js';
import { PrismaService } from '../common/prisma.service.js';
import { wantsToCancelWhere } from '../orders/order.mapper.js';
import { variantLabel } from '../products/product.mapper.js';

const DAY = 86_400_000;
/** Days are counted in the store's own time zone, India, which has no daylight saving. */
const IST = 5.5 * 3_600_000;
const startOfDay = (t: number) => new Date(Math.floor((t + IST) / DAY) * DAY - IST);

/** Revenue is money actually captured, less refunds, counted on the day it arrived. Nothing here is estimated. */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  private async window(from: Date, to: Date): Promise<{ revenue: Dec; orders: number; cancelled: number; paidOrders: number }> {
    const [money, orders, cancelled] = await Promise.all([
      this.prisma.payment.aggregate({ where: { capturedAt: { gte: from, lt: to } }, _sum: { amount: true, refundedAmount: true }, _count: true }),
      this.prisma.order.count({ where: { createdAt: { gte: from, lt: to } } }),
      this.prisma.order.count({ where: { cancelledAt: { gte: from, lt: to } } }),
    ]);
    return { revenue: (money._sum.amount ?? ZERO).minus(money._sum.refundedAmount ?? ZERO), orders, cancelled, paidOrders: money._count };
  }

  async overview(days: number): Promise<DashboardDto> {
    const to = new Date();
    const from = startOfDay(to.getTime() - (days - 1) * DAY);
    const before = new Date(from.getTime() - days * DAY);
    const sold = Prisma.sql`o."confirmedAt" >= ${from} AND o."status" NOT IN ('CANCELLED', 'REFUNDED')`;

    const [now, previous, customers, newCustomers, products, active, pendingOrders, series, byCategory, byStatus, best, recent, low, attention] = await Promise.all([
      this.window(from, to),
      this.window(before, from),
      this.prisma.user.count({ where: { roles: { some: { role: { key: 'CUSTOMER' } } } } }),
      this.prisma.user.count({ where: { createdAt: { gte: from }, roles: { some: { role: { key: 'CUSTOMER' } } } } }),
      this.prisma.product.count(),
      this.prisma.product.count({ where: { status: 'ACTIVE' } }),
      this.prisma.order.count({ where: { status: 'PENDING' } }),
      this.prisma.$queryRaw<{ date: string; revenue: Dec; orders: number }[]>`
        SELECT to_char(d.day, 'YYYY-MM-DD') AS "date",
          coalesce((SELECT sum(p."amount" - p."refundedAmount") FROM "Payment" p WHERE p."capturedAt" + interval '330 minutes' >= d.day AND p."capturedAt" + interval '330 minutes' < d.day + interval '1 day'), 0) AS "revenue",
          (SELECT count(*)::int FROM "Order" o WHERE o."createdAt" + interval '330 minutes' >= d.day AND o."createdAt" + interval '330 minutes' < d.day + interval '1 day') AS "orders"
        FROM generate_series(${from}::timestamp + interval '330 minutes', ${to}::timestamp + interval '330 minutes', interval '1 day') AS d(day) ORDER BY 1`,
      this.prisma.$queryRaw<{ name: string; revenue: Dec }[]>`
        SELECT coalesce(parent."name", c."name", 'Removed products') AS "name", sum(i."lineTotal") AS "revenue"
        FROM "OrderItem" i JOIN "Order" o ON o."id" = i."orderId"
        LEFT JOIN "Product" p ON p."id" = i."productId" LEFT JOIN "Category" c ON c."id" = p."categoryId" LEFT JOIN "Category" parent ON parent."id" = c."parentId"
        WHERE ${sold} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
      this.prisma.order.groupBy({ by: ['status'], where: { createdAt: { gte: from } }, _count: true }),
      this.prisma.$queryRaw<{ productId: string | null; name: string; image: string | null; units: number; revenue: Dec }[]>`
        SELECT i."productId", max(i."productName") AS "name", max(i."imageUrl") AS "image", sum(i."quantity")::int AS "units", sum(i."lineTotal") AS "revenue"
        FROM "OrderItem" i JOIN "Order" o ON o."id" = i."orderId" WHERE ${sold}
        GROUP BY i."productId", CASE WHEN i."productId" IS NULL THEN i."productName" END ORDER BY 4 DESC, 5 DESC LIMIT 5`,
      this.prisma.payment.findMany({ orderBy: { createdAt: 'desc' }, take: 8, include: { order: { select: { number: true, customerName: true } } } }),
      this.prisma.$queryRaw<{ variantId: string }[]>`
        SELECT i."variantId" FROM "Inventory" i JOIN "ProductVariant" v ON v."id" = i."variantId" JOIN "Product" p ON p."id" = v."productId"
        WHERE v."isActive" AND p."status" = 'ACTIVE' AND i."onHand" - i."reserved" <= i."lowStockThreshold" ORDER BY i."onHand" - i."reserved", v."sku" LIMIT 8`,
      Promise.all([
        this.prisma.order.count({ where: wantsToCancelWhere }),
        this.prisma.returnRequest.count({ where: { status: { in: ['REQUESTED', 'APPROVED', 'RECEIVED'] } } }),
        this.prisma.supportTicket.count({ where: { status: 'OPEN' } }),
        this.prisma.review.count({ where: { status: 'PENDING' } }),
        this.prisma.order.count({ where: { status: 'PENDING', paymentMethod: 'COD' } }),
        this.prisma.refund.count({ where: { status: 'FAILED' } }),
      ]),
    ]);
    const variants = await this.prisma.productVariant.findMany({ where: { id: { in: low.map((l) => l.variantId) } }, include: { product: { select: { name: true } }, inventory: true } });
    const [cancelRequests, returns, tickets, reviews, codToConfirm, failedRefunds] = attention;
    return {
      range: { from: from.toISOString(), to: to.toISOString(), days },
      revenue: { current: str(now.revenue), previous: str(previous.revenue) },
      orders: { current: now.orders, previous: previous.orders },
      customers: { total: customers, new: newCustomers },
      products: { total: products, active },
      pendingOrders,
      cancelledOrders: now.cancelled,
      averageOrderValue: str(now.paidOrders ? now.revenue.dividedBy(now.paidOrders) : ZERO),
      series: series.map((s) => ({ date: s.date, revenue: Number(s.revenue), orders: s.orders })),
      byCategory: byCategory.map((c) => ({ name: c.name, revenue: Number(c.revenue) })),
      byStatus: byStatus.map((s) => ({ status: s.status, count: s._count })),
      bestSellers: best.map((b) => ({ ...b, revenue: str(b.revenue) })),
      recentTransactions: recent.map((p) => ({ id: p.id, orderId: p.orderId, orderNumber: p.order.number, customer: p.order.customerName, amount: str(p.amount), provider: p.provider, status: p.status, createdAt: p.createdAt.toISOString() })),
      lowStock: low.flatMap(({ variantId }) => {
        const v = variants.find((x) => x.id === variantId);
        return v ? [{ variantId, productName: v.product.name, variantLabel: variantLabel(v), sku: v.sku, available: (v.inventory?.onHand ?? 0) - (v.inventory?.reserved ?? 0) }] : [];
      }),
      attention: { cancelRequests, returns, tickets, reviews, codToConfirm, failedRefunds },
    };
  }
}
