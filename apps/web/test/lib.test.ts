import { describe, expect, it } from 'vitest';
import { activeCount, readFilters, toQuery, withQuery } from '@/lib/filters';
import { formatDate, initials, plural, rupees } from '@/lib/format';
import { isActive, safeNext } from '@/lib/nav';

describe('shop filters in the address', () => {
  it('survive a round trip', () => {
    const f = readFilters({ category: 'headphones,laptops', brand: ['auralis', 'vertiq'], minPrice: '500', maxPrice: '30000', rating: '4', inStock: 'true', sort: 'price-asc', page: '3', q: ' wireless ' });
    expect(f).toMatchObject({ q: 'wireless', category: ['headphones', 'laptops'], brand: ['auralis', 'vertiq'], minPrice: 500, maxPrice: 30000, rating: 4, inStock: true, sort: 'price-asc', page: 3 });
    expect(readFilters(Object.fromEntries(new URLSearchParams(toQuery(f))))).toEqual(f);
    expect(activeCount(f)).toBe(7);
  });

  it('ignore values that make no sense', () => {
    expect(readFilters({ category: '../../etc,<script>', minPrice: '-5', rating: '9', sort: 'random', page: 'abc', discount: '500' })).toEqual({ q: undefined, category: [], brand: [], minPrice: undefined, maxPrice: undefined, rating: undefined, discount: undefined, inStock: undefined, sort: undefined, page: 1 });
  });

  it('leave a clean address when nothing is chosen', () => {
    expect(withQuery('/shop', readFilters({}))).toBe('/shop');
    expect(withQuery('/shop', { category: ['headphones', 'laptops'], page: 1 })).toBe('/shop?category=headphones,laptops');
  });
});

describe('numbers, dates and names', () => {
  it('use Indian grouping and show paise only when there are any', () => {
    expect(rupees('189999.00')).toBe('₹1,89,999');
    expect(rupees('2499.90')).toBe('₹2,499.90');
  });
  it('show the date in India wherever the code runs', () => {
    expect(formatDate('2026-12-31T20:00:00.000Z')).toBe('1 Jan 2027');
  });
  it('count things and shorten names', () => {
    expect([plural(1, 'item'), plural(1200, 'item'), plural(2, 'category', 'categories')]).toEqual(['1 item', '1,200 items', '2 categories']);
    expect(initials('Riya Sen Gupta')).toBe('RS');
  });
});

describe('where a link may lead after signing in', () => {
  it.each([['/checkout', '/checkout'], ['/product/a?b=1#c', '/product/a?b=1#c'], ['//evil.example', '/account'], ['/\\evil.example', '/account'], ['https://evil.example', '/account'], ['javascript:alert(1)', '/account'], [null, '/account']])('%s becomes %s', (next, expected) => expect(safeNext(next)).toBe(expected));
  it('marks the current section of the menu', () => {
    expect([isActive('/', '/'), isActive('/', '/shop'), isActive('/shop', '/shop'), isActive('/shop', '/shopping')]).toEqual([true, false, true, false]);
  });
});
