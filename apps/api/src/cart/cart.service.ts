import { Injectable } from '@nestjs/common';
import type { Prisma } from '@luxora/database';
import { MAX_QTY_PER_LINE, type CartDto, type CartLine } from '@luxora/shared-types';
import type { Owner } from '../auth/guest.service.js';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { str, strOrNull, ZERO, type Dec } from '../common/money.js';
import { PrismaService, type Db } from '../common/prisma.service.js';
import { CouponsService, toRule, type CouponWithScope } from '../coupons/coupons.service.js';
import { variantLabel } from '../products/product.mapper.js';
import { effectivePrice, priceOrder, type Line, type PricedOrder } from '../products/pricing.js';
import { ShippingService } from '../shipping/shipping.service.js';

const include = {
  items: {
    orderBy: { createdAt: 'asc' },
    include: {
      variant: {
        include: {
          inventory: true,
          images: { orderBy: { sortOrder: 'asc' }, take: 1 },
          product: { include: { brand: true, category: true, images: { orderBy: { sortOrder: 'asc' }, take: 1 } } },
        },
      },
    },
  },
} satisfies Prisma.CartInclude;
type CartRow = Prisma.CartGetPayload<{ include: typeof include }>;
type CartRowItem = CartRow['items'][number];

interface BuiltCart {
  cartId: string | null;
  /** Lines that can be bought right now, with the pricing input they produce. */
  items: { row: CartRowItem; line: Line; compareAt: Dec | null }[];
  lines: CartLine[];
  coupon: CouponWithScope | null;
  couponIssue: string | null;
  priced: PricedOrder;
}

const MAX_LINES = 50;

@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coupons: CouponsService,
    private readonly shipping: ShippingService,
  ) {}

  /**
   * Prices a cart from current database values. Nothing sent by a browser is used except which
   * variants and how many. Lines that cannot be bought stay visible but add nothing to the total.
   */
  async build(owner: Owner | null, shippingCode?: string, db: Db = this.prisma): Promise<BuiltCart> {
    const cart = owner ? await db.cart.findUnique({ where: owner, include }) : null;
    const now = new Date();
    const items: BuiltCart['items'] = [];
    const lines: CartLine[] = [];
    for (const row of cart?.items ?? []) {
      const { variant } = row;
      const { product } = variant;
      const price = effectivePrice(variant, now);
      const free = Math.max(0, (variant.inventory?.onHand ?? 0) - (variant.inventory?.reserved ?? 0));
      const listed = variant.isActive && product.status === 'ACTIVE' && product.brand.isActive && product.category.isActive;
      const issue = !listed ? 'UNAVAILABLE' : free === 0 ? 'OUT_OF_STOCK' : row.quantity > free ? 'NOT_ENOUGH_STOCK' : null;
      const maxQuantity = Math.min(MAX_QTY_PER_LINE, free);
      lines.push({
        id: row.id,
        variantId: variant.id,
        productId: product.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand.name,
        variantLabel: variantLabel(variant),
        image: variant.images[0]?.url ?? product.images[0]?.url ?? null,
        quantity: row.quantity,
        available: maxQuantity,
        maxQuantity,
        unitPrice: str(price.price),
        compareAtPrice: strOrNull(price.compareAt),
        lineTotal: str(price.price.times(row.quantity)),
        issue,
        previousPrice: row.priceAtAdd.equals(price.price) ? null : str(row.priceAtAdd),
      });
      if (!issue)
        items.push({
          row,
          compareAt: price.compareAt,
          line: {
            productId: product.id,
            categoryIds: [product.categoryId, product.category.parentId].filter((x): x is string => !!x),
            unitPrice: price.price,
            quantity: row.quantity,
            taxRate: product.taxRate,
          },
        });
    }
    const input = items.map((i) => i.line);
    const coupon = cart?.couponId ? await this.coupons.byId(cart.couponId, db) : null;
    const couponIssue = cart?.couponId && input.length ? await this.coupons.problem(coupon, input, cart.userId, db) : null;
    const rule = coupon && !couponIssue ? toRule(coupon) : null;
    const before = priceOrder(input, rule, ZERO);
    const methods = await this.shipping.active(db);
    const method = methods.find((m) => m.code === shippingCode) ?? methods[0];
    const fee = method ? this.shipping.fee(method, before.total) : ZERO;
    return { cartId: cart?.id ?? null, items, lines, coupon, couponIssue, priced: priceOrder(input, rule, fee) };
  }

  async view(owner: Owner | null, shippingCode?: string): Promise<CartDto> {
    const built = await this.build(owner, shippingCode);
    const [method] = await this.shipping.active();
    const { priced, coupon, couponIssue, lines, items } = built;
    const net = priced.subtotal.minus(priced.discount);
    const gap = method?.freeAbove && !net.isZero() ? method.freeAbove.minus(net) : null;
    const savings = items.reduce((s, i) => (i.compareAt ? s.plus(i.compareAt.minus(i.line.unitPrice).times(i.line.quantity)) : s), ZERO);
    return {
      id: built.cartId,
      lines,
      itemCount: lines.reduce((s, l) => s + l.quantity, 0),
      subtotal: str(priced.subtotal),
      savings: str(savings),
      coupon: coupon && !couponIssue ? { code: coupon.code, description: coupon.description, discount: str(priced.discount) } : null,
      couponIssue,
      discount: str(priced.discount),
      shipping: str(priced.shipping),
      freeShippingGap: gap?.greaterThan(0) ? str(gap) : null,
      total: str(priced.total),
      taxIncluded: str(priced.tax),
      hasIssues: lines.some((l) => l.issue !== null),
    };
  }

  private cartFor(owner: Owner) {
    return this.prisma.cart.upsert({ where: owner, create: owner, update: { updatedAt: new Date() }, include: { items: true } });
  }

  async add(owner: Owner, variantId: string, quantity: number): Promise<void> {
    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, isActive: true, product: { status: 'ACTIVE', brand: { isActive: true }, category: { isActive: true } } },
      include: { inventory: true },
    });
    if (!variant) throw notFound('Product');
    const free = (variant.inventory?.onHand ?? 0) - (variant.inventory?.reserved ?? 0);
    if (free <= 0) throw conflict('OUT_OF_STOCK', 'This item just sold out');
    const cart = await this.cartFor(owner);
    const mine = cart.items.find((i) => i.variantId === variantId);
    if (!mine && cart.items.length >= MAX_LINES) throw badRequest('CART_FULL', `A cart holds up to ${MAX_LINES} different items`);
    const wanted = (mine?.quantity ?? 0) + quantity;
    if (wanted > MAX_QTY_PER_LINE) throw conflict('QUANTITY_LIMIT', `The limit is ${MAX_QTY_PER_LINE} per item`);
    if (wanted > free) throw conflict('OUT_OF_STOCK', mine ? `Only ${free} left, and ${mine.quantity} already in your cart` : `Only ${free} left in stock`);
    await this.prisma.cartItem.upsert({
      where: { cartId_variantId: { cartId: cart.id, variantId } },
      create: { cartId: cart.id, variantId, quantity, priceAtAdd: effectivePrice(variant).price },
      update: { quantity: wanted },
    });
  }

  /** The owner is part of every lookup, so one shopper can never touch another's cart line. */
  private async ownItem(owner: Owner | null, itemId: string) {
    const item = owner ? await this.prisma.cartItem.findFirst({ where: { id: itemId, cart: owner }, include: { variant: { include: { inventory: true } } } }) : null;
    if (!item) throw notFound('Cart item');
    return item;
  }

  async setQuantity(owner: Owner | null, itemId: string, quantity: number): Promise<void> {
    const item = await this.ownItem(owner, itemId);
    const free = (item.variant.inventory?.onHand ?? 0) - (item.variant.inventory?.reserved ?? 0);
    // Lowering is always allowed, even when stock dropped below what is in the cart.
    if (quantity > free && quantity > item.quantity) throw conflict('OUT_OF_STOCK', free > 0 ? `Only ${free} left in stock` : 'This item just sold out');
    await this.prisma.cartItem.update({ where: { id: item.id }, data: { quantity } });
  }

  async removeItem(owner: Owner | null, itemId: string): Promise<void> {
    const item = await this.ownItem(owner, itemId);
    await this.prisma.cartItem.delete({ where: { id: item.id } });
  }

  async applyCoupon(owner: Owner, code: string): Promise<void> {
    const built = await this.build(owner);
    if (!built.items.length) throw badRequest('EMPTY_CART', 'Add something to your cart first');
    const coupon = await this.coupons.byCode(code);
    const issue = await this.coupons.problem(coupon, built.items.map((i) => i.line), 'userId' in owner ? owner.userId : null);
    if (issue || !coupon) throw badRequest('COUPON', issue ?? 'That coupon code is not valid', { code: issue ?? 'That coupon code is not valid' });
    await this.prisma.cart.update({ where: owner, data: { couponId: coupon.id } });
  }

  async removeCoupon(owner: Owner | null): Promise<void> {
    if (owner) await this.prisma.cart.updateMany({ where: owner, data: { couponId: null } });
  }

  /** Puts an unpaid order's items back so the shopper can try again. */
  async restore(tx: Db, userId: string, items: { variantId: string | null; quantity: number; unitPrice: Dec }[]): Promise<void> {
    const cart = await tx.cart.upsert({ where: { userId }, create: { userId }, update: { updatedAt: new Date() }, include: { items: true } });
    const have = new Set(cart.items.map((i) => i.variantId));
    const missing = items.filter((i): i is typeof i & { variantId: string } => !!i.variantId && !have.has(i.variantId));
    await tx.cartItem.createMany({ data: missing.map((i) => ({ cartId: cart.id, variantId: i.variantId, quantity: Math.min(i.quantity, MAX_QTY_PER_LINE), priceAtAdd: i.unitPrice })), skipDuplicates: true });
  }
}
