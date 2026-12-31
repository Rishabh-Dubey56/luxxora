/** Settings for every integration test. The real .env only supplies the database and Redis addresses. */
import path from 'node:path';
import { tmpdir } from 'node:os';

export const SANDBOX_KEYS = { keyId: 'rzp_test_sandbox', keySecret: 'sandbox-key-secret-for-tests', webhookSecret: 'sandbox-webhook-secret-for-tests' };

try {
  process.loadEnvFile(path.resolve(import.meta.dirname, '../../../.env'));
} catch {
  // CI passes the variables itself.
}
const databaseUrl = process.env.TEST_DATABASE_URL ?? '';
if (!/test/.test(new URL(databaseUrl).pathname)) throw new Error('TEST_DATABASE_URL must name a database with "test" in it, because tests erase it');

Object.assign(process.env, {
  NODE_ENV: 'test',
  LOG_LEVEL: process.env.TEST_LOG_LEVEL ?? 'silent',
  DATABASE_URL: databaseUrl,
  REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/9',
  WEB_URL: 'http://shop.test',
  JWT_ACCESS_SECRET: 'test-only-access-secret-that-is-long-enough',
  CSRF_SECRET: 'test-only-csrf-secret-that-is-also-long-enough',
  DATA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  RATE_LIMIT_SCALE: '1000',
  // The test clients send the address of an imagined visitor, as a proxy would.
  TRUST_PROXY_HOPS: '1',
  MAIL_DRIVER: 'file',
  MAIL_FILE_DIR: path.join(tmpdir(), 'luxora-test-mail'),
  MEDIA_DRIVER: 'local',
  MEDIA_LOCAL_DIR: path.join(tmpdir(), 'luxora-test-media'),
  JOBS_ENABLED: 'false',
  RAZORPAY_KEY_ID: SANDBOX_KEYS.keyId,
  RAZORPAY_KEY_SECRET: SANDBOX_KEYS.keySecret,
  RAZORPAY_WEBHOOK_SECRET: SANDBOX_KEYS.webhookSecret,
  METRICS_TOKEN: 'test-metrics-token',
});
