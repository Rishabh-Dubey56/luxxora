import { describe, expect, it } from 'vitest';
import { decrypt, encrypt, openValue, randomToken, readableCode, safeEqual, signValue } from './crypto.js';

const key = Buffer.alloc(32, 1).toString('base64');

describe('encryption', () => {
  it('round-trips and never repeats a ciphertext', () => {
    const a = encrypt(key, 'secret ₹');
    expect(decrypt(key, a)).toBe('secret ₹');
    expect(encrypt(key, 'secret ₹')).not.toBe(a);
  });
  it('refuses changed data and a wrong key', () => {
    const sealed = encrypt(key, 'secret');
    const parts = sealed.split('.');
    parts[3] = Buffer.from('tampered').toString('base64url');
    expect(() => decrypt(key, parts.join('.'))).toThrow();
    expect(() => decrypt(Buffer.alloc(32, 2).toString('base64'), sealed)).toThrow();
  });
});

describe('signed links', () => {
  it('open only for the same purpose, secret and time', () => {
    const token = signValue('s1', 'confirm', 'order-1', new Date(Date.now() + 1000));
    expect(openValue('s1', 'confirm', token)).toBe('order-1');
    expect(openValue('s1', 'leave', token)).toBeNull();
    expect(openValue('s2', 'confirm', token)).toBeNull();
    expect(openValue('s1', 'confirm', signValue('s1', 'confirm', 'x', new Date(Date.now() - 1)))).toBeNull();
    expect(openValue('s1', 'confirm', 'garbage')).toBeNull();
  });
});

it('compares without leaking length errors', () => {
  expect(safeEqual('abc', 'abcd')).toBe(false);
  expect(safeEqual('abc', 'abc')).toBe(true);
});
it('makes unique tokens and codes without look-alike letters', () => {
  expect(new Set(Array.from({ length: 500 }, () => randomToken())).size).toBe(500);
  expect(readableCode(200)).toMatch(/^[0-9A-HJKMNP-TV-Z]+$/);
});
