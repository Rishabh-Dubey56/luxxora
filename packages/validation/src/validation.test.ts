import { describe, expect, it } from 'vitest';
import { addressSchema, checkoutSchema, couponSchema, mediaUrl, money, orderStatusSchema, phone, productPatchSchema, productQuerySchema, productSchema, registerSchema } from './index.js';

const messages = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) => Object.fromEntries((r.error?.issues ?? []).map((i) => [i.path.join('.'), i.message]));

describe('registration', () => {
  const good = { name: 'Asha Verma', email: ' Asha@Example.com ', password: 'Correct-horse-42', confirmPassword: 'Correct-horse-42', acceptTerms: true };
  it('normalises the email and defaults marketing to off', () => {
    expect(registerSchema.parse(good)).toMatchObject({ email: 'asha@example.com', marketing: false });
  });
  it('explains every problem next to its field', () => {
    const m = messages(registerSchema.safeParse({ name: 'A', email: 'nope', password: 'short', confirmPassword: 'x', acceptTerms: false }));
    expect(Object.keys(m)).toEqual(expect.arrayContaining(['name', 'email', 'password', 'acceptTerms']));
    expect(messages(registerSchema.safeParse({ ...good, confirmPassword: 'different' }))).toEqual({ confirmPassword: 'Passwords do not match' });
  });
});

describe('shared fields', () => {
  it('stores Indian mobile numbers in one format', () => {
    for (const v of ['9876543210', '+91 98765 43210', '091-9876543210'.replace('091', '91'), '09876543210']) expect(phone.parse(v)).toBe('+919876543210');
    expect(phone.safeParse('12345').success).toBe(false);
    expect(phone.safeParse('5876543210').success).toBe(false);
  });
  it('accepts money typed the way people type it', () => {
    expect(money.parse('24,999')).toBe('24999.00');
    expect(money.parse(12.5)).toBe('12.50');
    for (const v of ['-1', '1.234', 'abc', '1e5', '']) expect(money.safeParse(v).success).toBe(false);
  });
  it('only takes safe media addresses', () => {
    for (const v of ['/media/a/b.webp', 'https://cdn.example/x.webp']) expect(mediaUrl.safeParse(v).success).toBe(true);
    for (const v of ['javascript:alert(1)', '//evil.example/x.png', 'http://x.example/y.png', 'https://x.example/"onload=']) expect(mediaUrl.safeParse(v).success).toBe(false);
  });
});

describe('checkout', () => {
  const good = { contact: { name: 'Asha Verma', email: 'a@b.co', phone: '9876543210' }, address: { fullName: 'Asha Verma', phone: '9876543210', line1: '12 Residency Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560025', country: 'IN' }, shippingMethod: 'standard', paymentMethod: 'COD' };
  it('accepts a complete form', () => expect(checkoutSchema.safeParse(good).success).toBe(true));
  it('checks the address properly', () => {
    const m = messages(checkoutSchema.safeParse({ ...good, address: { ...good.address, postalCode: '012345', state: 'Atlantis', country: 'US' } }));
    expect(Object.keys(m).sort()).toEqual(['address.country', 'address.postalCode', 'address.state']);
  });
  it('drops a price a browser tries to send', () => {
    expect(checkoutSchema.parse({ ...good, total: '1.00' })).not.toHaveProperty('total');
  });
  it('names addresses by default', () => expect(addressSchema.parse(good.address).label).toBe('Home'));
});

describe('admin forms', () => {
  const variant = { sku: 'abc-1', price: 100 };
  const product = { name: 'Thing', slug: 'thing', description: 'A description that is long enough', brandId: crypto.randomUUID(), categoryId: crypto.randomUUID(), variants: [variant] };
  it('fills defaults on create but never on patch', () => {
    expect(productSchema.parse(product)).toMatchObject({ status: 'DRAFT', taxRate: 18, isReturnable: true });
    expect(productPatchSchema.parse({ name: 'New name' })).toEqual({ name: 'New name' });
  });
  it('still validates what a patch contains', () => {
    expect(messages(productPatchSchema.safeParse({ slug: 'Bad Slug!' }))).toHaveProperty('slug');
  });
  it('refuses clashing variants', () => {
    const m = messages(productSchema.safeParse({ ...product, variants: [variant, variant] }));
    expect(m).toHaveProperty('variants.1.sku');
  });
  it('keeps coupons payable', () => {
    const base = { code: 'save', type: 'FIXED', value: 500 };
    expect(messages(couponSchema.safeParse(base))).toHaveProperty('minOrderAmount');
    expect(couponSchema.safeParse({ ...base, minOrderAmount: 501 }).success).toBe(true);
    expect(messages(couponSchema.safeParse({ code: 'half', type: 'PERCENT', value: 95 }))).toHaveProperty('value');
  });
  it('needs a tracking number to ship', () => {
    expect(Object.keys(messages(orderStatusSchema.safeParse({ status: 'SHIPPED' }))).sort()).toEqual(['carrier', 'trackingNumber']);
  });
});

it('reads shop filters from a query string', () => {
  expect(productQuerySchema.parse({ brand: 'a,b', category: ['x', 'y'], inStock: 'true', page: '2', pageSize: '12' })).toMatchObject({ brand: ['a', 'b'], category: ['x', 'y'], inStock: true, page: 2 });
  expect(productQuerySchema.safeParse({ pageSize: '5000' }).success).toBe(false);
});
