import type { Money } from '@luxora/shared-types';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const inrExact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 });

/** ₹24,999, or ₹24,999.50 when there are paise. */
export function rupees(value: Money | number): string {
  const n = Number(value);
  return (Number.isInteger(n) ? inr : inrExact).format(n);
}

// A fixed time zone keeps server and browser text identical. The store ships within India.
const zone = 'Asia/Kolkata';
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: zone });
const shortDay = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone });
const moment = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone });

export const formatDate = (iso: string) => day.format(new Date(iso));
export const formatShortDate = (iso: string) => shortDay.format(new Date(iso));
export const formatDateTime = (iso: string) => moment.format(new Date(iso));

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
