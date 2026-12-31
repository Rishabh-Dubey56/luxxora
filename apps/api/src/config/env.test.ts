import { describe, expect, it } from 'vitest';
import { parseEnv, razorpayMode } from './env.js';

const dev = {
  DATABASE_URL: 'postgresql://x', REDIS_URL: 'redis://x', JWT_ACCESS_SECRET: 'a'.repeat(40), CSRF_SECRET: 'b'.repeat(40), DATA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};
const prod = {
  ...dev, NODE_ENV: 'production', WEB_URL: 'https://shop.example', MAIL_DRIVER: 'smtp', SMTP_URL: 'smtp://mail', MEDIA_DRIVER: 's3', S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's', S3_PUBLIC_URL: 'https://cdn.example',
  MAIL_FROM: 'LUXORA <no-reply@shop.example>', SUPPORT_EMAIL: 'help@shop.example', SELLER_ADDRESS: '12 Residency Road, Bengaluru 560025', TRUST_PROXY_HOPS: '1',
};
const rzp = { RAZORPAY_KEY_ID: 'rzp_test_1', RAZORPAY_KEY_SECRET: 'x', RAZORPAY_WEBHOOK_SECRET: 'y' };

describe('environment', () => {
  it('starts with sensible development defaults and online payment off', () => {
    const env = parseEnv(dev);
    expect(env.isProd).toBe(false);
    expect(env.swagger).toBe(true);
    expect(razorpayMode(env)).toBe('off');
  });
  it('accepts a complete production setup', () => {
    const env = parseEnv({ ...prod, ...rzp });
    expect(env.swagger).toBe(false);
    expect(razorpayMode(env)).toBe('test');
  });
  it.each([
    ['plain http', { WEB_URL: 'http://shop.example' }, /WEB_URL/],
    ['mail written to disk', { MAIL_DRIVER: 'file' }, /MAIL_DRIVER/],
    ['uploads on the container disk', { MEDIA_DRIVER: 'local' }, /MEDIA_DRIVER/],
    ['the payment sandbox', { ...rzp, RAZORPAY_API_URL: 'http://localhost:4100' }, /RAZORPAY_API_URL/],
    ['a made-up sender', { MAIL_FROM: 'LUXORA <no-reply@luxora.local>' }, /MAIL_FROM/],
    ['no address for invoices', { SELLER_ADDRESS: undefined }, /SELLER_ADDRESS/],
    ['example secrets', { JWT_ACCESS_SECRET: `change-me-${'a'.repeat(40)}` }, /example values/],
    ['one secret used twice', { CSRF_SECRET: 'a'.repeat(40) }, /must differ/],
    ['loosened rate limits', { RATE_LIMIT_SCALE: '50' }, /RATE_LIMIT_SCALE/],
    ['no word about its proxies', { TRUST_PROXY_HOPS: undefined }, /TRUST_PROXY_HOPS/],
  ])('refuses to start production with %s', (_name, over, message) => {
    expect(() => parseEnv({ ...prod, ...over })).toThrow(message);
  });
  it('needs all three Razorpay values or none', () => {
    expect(() => parseEnv({ ...dev, RAZORPAY_KEY_ID: 'rzp_test_1' })).toThrow(/all three/);
  });
  it('names every missing value at once', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL[\s\S]*JWT_ACCESS_SECRET/);
  });
});
