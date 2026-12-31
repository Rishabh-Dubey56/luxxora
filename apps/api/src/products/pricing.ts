import { D, maxDec, minDec, round2, ZERO, type Dec } from '../common/money.js';

/** Pure money rules. Nothing here reads the database, so every rule can be tested on its own. */

interface VariantPrice {
  price: Dec;
  compareAtPrice: Dec | null;
  salePrice: Dec | null;
  saleStartsAt: Date | null;
  saleEndsAt: Date | null;
}

interface EffectivePrice {
  price: Dec;
  compareAt: Dec | null;
  discountPct: number;
  saleEndsAt: Date | null;
}

export function effectivePrice(v: VariantPrice, now = new Date()): EffectivePrice {
  const onSale = v.salePrice !== null && (!v.saleStartsAt || v.saleStartsAt <= now) && v.saleEndsAt !== null && v.saleEndsAt > now;
  const price = onSale ? v.salePrice! : v.price;
  const reference = v.compareAtPrice ?? (onSale ? v.price : null);
  const compareAt = reference?.greaterThan(price) ? reference : null;
  const discountPct = compareAt ? Math.floor(compareAt.minus(price).dividedBy(compareAt).times(100).toNumber()) : 0;
  return { price, compareAt, discountPct, saleEndsAt: onSale ? v.saleEndsAt : null };
}

export interface CouponRule {
  type: 'PERCENT' | 'FIXED';
  value: Dec;
  minOrderAmount: Dec | null;
  maxDiscount: Dec | null;
  productIds: string[];
  categoryIds: string[];
}

export interface Line {
  productId: string;
  /** The product's category and its ancestors. */
  categoryIds: string[];
  unitPrice: Dec;
  quantity: number;
  taxRate: Dec;
}

export interface PricedLine {
  gross: Dec;
  discount: Dec;
  net: Dec;
  tax: Dec;
}

export interface PricedOrder {
  lines: PricedLine[];
  subtotal: Dec;
  discount: Dec;
  shipping: Dec;
  tax: Dec;
  total: Dec;
}

const lineGross = (l: Pick<Line, 'unitPrice' | 'quantity'>): Dec => round2(l.unitPrice.times(l.quantity));

const couponCovers = (c: CouponRule, l: Line) =>
  (!c.productIds.length && !c.categoryIds.length) || c.productIds.includes(l.productId) || l.categoryIds.some((id) => c.categoryIds.includes(id));

/** Why a coupon cannot apply to these lines, or null when it can. */
export function couponProblem(c: CouponRule, lines: Line[]): 'MIN_ORDER' | 'NOT_ELIGIBLE' | null {
  const subtotal = lines.reduce((s, l) => s.plus(lineGross(l)), ZERO);
  if (c.minOrderAmount && subtotal.lessThan(c.minOrderAmount)) return 'MIN_ORDER';
  return lines.some((l) => couponCovers(c, l)) ? null : 'NOT_ELIGIBLE';
}

/** Splits an amount across weights in whole paise so the parts always add back up exactly. */
export function allocate(amount: Dec, weights: Dec[]): Dec[] {
  const total = weights.reduce((s, w) => s.plus(w), ZERO);
  if (total.isZero() || amount.isZero()) return weights.map(() => ZERO);
  const paise = round2(amount).times(100).toNumber();
  const exact = weights.map((w) => w.dividedBy(total).times(paise));
  const parts = exact.map((e) => e.floor().toNumber());
  let left = paise - parts.reduce((s, x) => s + x, 0);
  const order = exact.map((e, i) => ({ i, rest: e.minus(e.floor()) })).sort((a, b) => b.rest.comparedTo(a.rest) || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    if (weights[i]!.isZero()) continue;
    parts[i]!++;
    left--;
  }
  return parts.map((x) => D(x).dividedBy(100));
}

/** GST contained in a tax-inclusive amount. */
export const taxWithin = (amount: Dec, ratePct: Dec): Dec => round2(amount.times(ratePct).dividedBy(ratePct.plus(100)));

export function priceOrder(lines: Line[], coupon: CouponRule | null, shipping: Dec): PricedOrder {
  const gross = lines.map(lineGross);
  const subtotal = gross.reduce((s, g) => s.plus(g), ZERO);
  let discounts = lines.map(() => ZERO);
  if (coupon && couponProblem(coupon, lines) === null) {
    const weights = lines.map((l, i) => (couponCovers(coupon, l) ? gross[i]! : ZERO));
    const base = weights.reduce((s, w) => s.plus(w), ZERO);
    let amount = coupon.type === 'PERCENT' ? round2(base.times(coupon.value).dividedBy(100)) : coupon.value;
    if (coupon.maxDiscount) amount = minDec(amount, coupon.maxDiscount);
    discounts = allocate(minDec(amount, base), weights);
  }
  const priced = lines.map((l, i): PricedLine => {
    const net = maxDec(gross[i]!.minus(discounts[i]!), ZERO);
    return { gross: gross[i]!, discount: discounts[i]!, net, tax: taxWithin(net, l.taxRate) };
  });
  const discount = priced.reduce((s, l) => s.plus(l.discount), ZERO);
  const tax = priced.reduce((s, l) => s.plus(l.tax), ZERO);
  return { lines: priced, subtotal, discount, shipping, tax, total: subtotal.minus(discount).plus(shipping) };
}
