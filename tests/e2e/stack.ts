/**
 * The complete shop for browser tests: real API, real PostgreSQL and Redis, the production build of the
 * storefront and the payment sandbox. It has its own database, so your development data stays as it is.
 */
import path from 'node:path';

try {
  process.loadEnvFile(path.join(import.meta.dirname, '../../.env'));
} catch {
  // CI sets the variables itself.
}

export const ROOT = path.join(import.meta.dirname, '../..');
const TMP = path.join(import.meta.dirname, '.tmp');

/** E2E_REUSE=1 uses the servers that `pnpm --filter @luxora/e2e serve` keeps running, which makes writing tests quicker. */
export const reuse = process.env.E2E_REUSE === '1';
export const WEB = 'http://localhost:3000';
export const API = 'http://localhost:4000';
export const SANDBOX = 'http://localhost:4100';
export const MAIL_DIR = path.join(TMP, 'mail');

const databaseUrl = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL?.replace(/\/([^/?]+)(\?|$)/, '/luxora_e2e$2') ?? '';
if (!/e2e/.test(new URL(databaseUrl).pathname)) throw new Error('E2E_DATABASE_URL must name a database with "e2e" in it, because tests erase it');

const keys = { RAZORPAY_KEY_ID: 'rzp_test_sandbox', RAZORPAY_KEY_SECRET: 'sandbox-key-secret-for-e2e', RAZORPAY_WEBHOOK_SECRET: 'sandbox-webhook-secret-for-e2e' };

export const env: Record<string, string> = {
  ...(process.env as Record<string, string>),
  NODE_ENV: 'test',
  LOG_LEVEL: 'warn',
  DATABASE_URL: databaseUrl,
  REDIS_URL: process.env.E2E_REDIS_URL ?? 'redis://localhost:6379/8',
  WEB_URL: WEB,
  JWT_ACCESS_SECRET: 'e2e-only-access-secret-that-is-long-enough',
  CSRF_SECRET: 'e2e-only-csrf-secret-that-is-also-long-enough',
  DATA_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
  // Every test comes from the same address, so the limits that protect real shoppers would stop the run.
  RATE_LIMIT_SCALE: '1000',
  MAIL_DRIVER: 'file',
  MAIL_FILE_DIR: MAIL_DIR,
  MEDIA_DRIVER: 'local',
  MEDIA_LOCAL_DIR: path.join(TMP, 'media'),
  ...keys,
  RAZORPAY_API_URL: SANDBOX,
  RAZORPAY_SCRIPT_URL: `${SANDBOX}/v1/checkout.js`,
  PAYMENT_SANDBOX_ORIGIN: SANDBOX,
};

/** Everywhere but on Windows the server takes the place of the shell that starts it, so it also gets the signal to stop. */
const exec = process.platform === 'win32' ? '' : 'exec ';

/** The three servers, in the order they start. */
export const SERVERS = [
  { name: 'sandbox', command: `${exec}node src/main.ts`, cwd: `${ROOT}/tools/razorpay-sandbox`, url: `${SANDBOX}/health`, env, timeout: 30_000 },
  { name: 'api', command: `node ../../tests/e2e/prepare.ts && ${exec}node --enable-source-maps dist/main.js`, cwd: `${ROOT}/apps/api`, url: `${API}/api/v1/health/ready`, env, timeout: 90_000 },
  // The build that `pnpm build` made. Next only accepts its own NODE_ENV values.
  { name: 'web', command: `${exec}node node_modules/next/dist/bin/next start --port 3000`, cwd: `${ROOT}/apps/web`, url: WEB, env: { ...env, NODE_ENV: 'production' }, timeout: 60_000 },
];
