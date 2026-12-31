import { Injectable } from '@nestjs/common';
import type { Prisma } from '@luxora/database';
import type { AdminCoupon, Page } from '@luxora/shared-types';
import type { CouponInput } from '@luxora/validation';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { formatInr, str, strOrNull } from '../common/money.js';
import { pageArgs, toPage } from '../common/paging.js';
import { PrismaService, type Db } from '../common/prisma.service.js';
import { couponProblem, type CouponRule, type Line } from '../products/pricing.js';

const include = { products: { select: { id: true, name: true } }, categories: { select: { id: true, name: true } } } satisfies Prisma.CouponInclude;
export type CouponWithScope = Prisma.CouponGetPayload<{ include: typeof include }>;

export const toRule = (c: CouponWithScope): CouponRule => ({
  type: c.type,
  value: c.value,
  minOrderAmount: c.minOrderAmount,
  maxDiscount: c.maxDiscount,
  productIds: c.products.map((p) => p.id),
  categoryIds: c.categories.map((x) => x.id),
});

@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService) {}

  byCode(code: string, db: Db = this.prisma) {
    return db.coupon.findUnique({ where: { code }, include });
  }
  byId(id: string, db: Db = this.prisma) {
    return db.coupon.findUnique({ where: { id }, include });
  }

  /** A message the shopper can act on, or null when the coupon applies. */
  async problem(c: CouponWithScope | null, lines: Line[], userId: string | null, db: Db = this.prisma): Promise<string | null> {
    const now = new Date();
    if (!c || !c.isActive || (c.startsAt && c.startsAt > now)) return 'That coupon code is not valid';
    if (c.expiresAt && c.expiresAt <= now) return 'That coupon has expired';
    if (c.usageLimit !== null && c.usedCount >= c.usageLimit) return 'That coupon has been fully used';
    if (userId && c.perUserLimit !== null && (await db.couponUsage.count({ where: { couponId: c.id, userId } })) >= c.perUserLimit) return 'You have already used that coupon';
    const p = couponProblem(toRule(c), lines);
    if (p === 'MIN_ORDER') return `Spend ${formatInr(c.minOrderAmount!)} or more to use ${c.code}`;
    if (p === 'NOT_ELIGIBLE') return `${c.code} does not apply to the items in your cart`;
    return null;
  }

  /**
   * Counts one use inside the order transaction. The row lock taken here serialises buyers of the same
   * coupon, so neither the global nor the per-person limit can be passed by racing.
   */
  async redeem(tx: Db, couponId: string, userId: string, orderId: string): Promise<void> {
    const claimed = await tx.$executeRaw`
      UPDATE "Coupon" SET "usedCount" = "usedCount" + 1, "updatedAt" = timezone('utc', now())
      WHERE "id" = ${couponId}::uuid AND "isActive" AND ("usageLimit" IS NULL OR "usedCount" < "usageLimit")`;
    if (!claimed) throw conflict('COUPON', 'That coupon has just been fully used');
    const coupon = await tx.coupon.findUniqueOrThrow({ where: { id: couponId } });
    if (coupon.perUserLimit !== null && (await tx.couponUsage.count({ where: { couponId, userId } })) >= coupon.perUserLimit) throw conflict('COUPON', 'You have already used that coupon');
    await tx.couponUsage.create({ data: { couponId, userId, orderId } });
  }

  /** Gives the use back when an order is cancelled. */
  async release(tx: Db, orderId: string): Promise<void> {
    const usage = await tx.couponUsage.findUnique({ where: { orderId } });
    if (!usage) return;
    await tx.couponUsage.delete({ where: { id: usage.id } });
    await tx.coupon.update({ where: { id: usage.couponId }, data: { usedCount: { decrement: 1 } } });
  }

  // ───────────── back office

  async list(q: { page: number; pageSize: number }): Promise<Page<AdminCoupon>> {
    const [rows, total] = await Promise.all([this.prisma.coupon.findMany({ include, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }), this.prisma.coupon.count()]);
    return toPage(rows.map((c) => this.toAdmin(c)), total, q);
  }

  private toAdmin(c: CouponWithScope): AdminCoupon {
    return {
      id: c.id, code: c.code, description: c.description, type: c.type, value: str(c.value),
      minOrderAmount: strOrNull(c.minOrderAmount), maxDiscount: strOrNull(c.maxDiscount),
      startsAt: c.startsAt?.toISOString() ?? null, expiresAt: c.expiresAt?.toISOString() ?? null,
      usageLimit: c.usageLimit, perUserLimit: c.perUserLimit, usedCount: c.usedCount, isActive: c.isActive,
      productIds: c.products.map((p) => p.id), categoryIds: c.categories.map((x) => x.id), products: c.products, categories: c.categories,
    };
  }

  async create(input: CouponInput): Promise<AdminCoupon> {
    const { productIds, categoryIds, ...data } = input;
    if (await this.prisma.coupon.findUnique({ where: { code: input.code } })) throw conflict('CODE_TAKEN', 'That code already exists', { code: 'That code already exists' });
    const row = await this.prisma.coupon.create({
      data: { ...data, products: { connect: productIds.map((id) => ({ id })) }, categories: { connect: categoryIds.map((id) => ({ id })) } },
      include,
    });
    return this.toAdmin(row);
  }

  async update(id: string, input: CouponInput): Promise<AdminCoupon> {
    const before = await this.prisma.coupon.findUnique({ where: { id } });
    if (!before) throw notFound('Coupon');
    if (input.usageLimit !== null && input.usageLimit < before.usedCount)
      throw badRequest('USAGE', `Already used ${before.usedCount} times`, { usageLimit: `Already used ${before.usedCount} times` });
    const { productIds, categoryIds, ...data } = input;
    const row = await this.prisma.coupon.update({
      where: { id },
      data: { ...data, products: { set: productIds.map((x) => ({ id: x })) }, categories: { set: categoryIds.map((x) => ({ id: x })) } },
      include,
    });
    return this.toAdmin(row);
  }

  async remove(id: string): Promise<{ outcome: 'deleted' | 'deactivated' }> {
    const used = await this.prisma.couponUsage.count({ where: { couponId: id } });
    if (used) await this.prisma.coupon.update({ where: { id }, data: { isActive: false } });
    else await this.prisma.coupon.delete({ where: { id } });
    return { outcome: used ? 'deactivated' : 'deleted' };
  }
}
