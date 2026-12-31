import { describe, expect, it } from 'vitest';
import { D, str, ZERO } from '../common/money.js';
import { allocate, couponProblem, effectivePrice, priceOrder, taxWithin, type CouponRule, type Line } from './pricing.js';

const line = (price: number, quantity = 1, over: Partial<Line> = {}): Line => ({ productId: 'p1', categoryIds: ['c1'], unitPrice: D(price), quantity, taxRate: D(18), ...over });
const coupon = (over: Partial<CouponRule> = {}): CouponRule => ({ type: 'PERCENT', value: D(10), minOrderAmount: null, maxDiscount: null, productIds: [], categoryIds: [], ...over });
const variant = { price: D(1000), compareAtPrice: null, salePrice: null, saleStartsAt: null, saleEndsAt: null };
const now = new Date('2026-06-01T10:00:00Z');
const at = (h: number) => new Date(now.getTime() + h * 3_600_000);

describe('effectivePrice', () => {
  it('uses the normal price without an offer', () => {
    expect(effectivePrice(variant, now)).toMatchObject({ price: D(1000), compareAt: null, discountPct: 0, saleEndsAt: null });
  });
  it('applies an offer only between its start and end', () => {
    const v = { ...variant, salePrice: D(750), saleStartsAt: at(-1), saleEndsAt: at(1) };
    expect(str(effectivePrice(v, now).price)).toBe('750.00');
    expect(effectivePrice(v, now).discountPct).toBe(25);
    expect(str(effectivePrice(v, at(-2)).price)).toBe('1000.00');
    expect(str(effectivePrice(v, at(1)).price)).toBe('1000.00');
  });
  it('ignores an offer that has no end', () => {
    expect(str(effectivePrice({ ...variant, salePrice: D(1) }, now).price)).toBe('1000.00');
  });
  it('measures the discount against the original price and rounds it down', () => {
    expect(effectivePrice({ ...variant, compareAtPrice: D(1501) }, now).discountPct).toBe(33);
  });
  it('never shows an original price that is not higher', () => {
    expect(effectivePrice({ ...variant, compareAtPrice: D(1000) }, now).compareAt).toBeNull();
  });
});

describe('allocate', () => {
  it('always adds back up to the exact amount', () => {
    for (const [amount, weights] of [[100, [1, 1, 1]], [0.01, [5, 5]], [499.99, [1234.5, 99, 0.01]], [10, [0, 3, 0]]] as [number, number[]][]) {
      const parts = allocate(D(amount), weights.map(D));
      expect(str(parts.reduce((s, x) => s.plus(x), ZERO))).toBe(D(amount).toFixed(2));
    }
  });
  it('gives nothing to a zero weight', () => {
    expect(allocate(D(10), [D(0), D(3)]).map(str)).toEqual(['0.00', '10.00']);
  });
});

describe('priceOrder', () => {
  it('adds lines and shipping', () => {
    const o = priceOrder([line(999.5, 2), line(1)], null, D(99));
    expect([o.subtotal, o.discount, o.total].map(str)).toEqual(['2000.00', '0.00', '2099.00']);
  });
  it('caps a percentage discount', () => {
    const o = priceOrder([line(10_000)], coupon({ value: D(20), maxDiscount: D(500) }), ZERO);
    expect(str(o.discount)).toBe('500.00');
  });
  it('discounts only eligible lines', () => {
    const o = priceOrder([line(1000), line(1000, 1, { productId: 'p2', categoryIds: ['c2'] })], coupon({ categoryIds: ['c2'], value: D(50) }), ZERO);
    expect(o.lines.map((l) => str(l.discount))).toEqual(['0.00', '500.00']);
  });
  it('never discounts below zero', () => {
    const o = priceOrder([line(100)], coupon({ type: 'FIXED', value: D(500) }), ZERO);
    expect(str(o.total)).toBe('0.00');
  });
  it('works out GST from the discounted amount', () => {
    const o = priceOrder([line(1180)], coupon({ type: 'FIXED', value: D(118) }), ZERO);
    expect(str(o.tax)).toBe(str(taxWithin(D(1062), D(18))));
    expect(str(o.tax)).toBe('162.00');
  });
  it('gives each line its own share, so the invoice matches the total', () => {
    const o = priceOrder([line(333.33), line(333.33), line(333.34)], coupon({ type: 'FIXED', value: D(100) }), D(49));
    const net = o.lines.reduce((s, l) => s.plus(l.net), ZERO);
    expect(str(net.plus(49))).toBe(str(o.total));
    expect(str(o.total)).toBe('949.00');
  });
});

describe('couponProblem', () => {
  it('explains why a coupon does not fit', () => {
    expect(couponProblem(coupon({ minOrderAmount: D(5000) }), [line(100)])).toBe('MIN_ORDER');
    expect(couponProblem(coupon({ productIds: ['other'] }), [line(100)])).toBe('NOT_ELIGIBLE');
    expect(couponProblem(coupon({ productIds: ['p1'] }), [line(100)])).toBeNull();
  });
});
