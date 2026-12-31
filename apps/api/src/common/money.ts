import { Prisma } from '@luxora/database';

export type Dec = Prisma.Decimal;
type Num = string | number | Dec;
export const D = (v: Num): Dec => new Prisma.Decimal(v);
export const ZERO = D(0);
export const round2 = (v: Dec): Dec => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
export const str = (v: Num): string => D(v).toFixed(2);
export const strOrNull = (v: Num | null | undefined): string | null => (v === null || v === undefined ? null : str(v));
export const minDec = (a: Dec, b: Dec): Dec => (a.lessThan(b) ? a : b);
export const maxDec = (a: Dec, b: Dec): Dec => (a.greaterThan(b) ? a : b);
/** Razorpay counts in paise. */
export const toPaise = (v: Dec): number => round2(v).times(100).toNumber();
export const fromPaise = (v: number): Dec => D(v).dividedBy(100);

export function formatInr(v: Num): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(D(v).toNumber());
}
