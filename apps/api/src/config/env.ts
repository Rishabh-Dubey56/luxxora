import path from 'node:path';
import { BRAND } from '@luxora/shared-types';
import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');
/** Printed on invoices until the real one is set. Production refuses to start with it. */
const NO_ADDRESS = 'Your registered business address';
const optional = z.preprocess((v) => (v === '' ? undefined : v), z.string().optional());

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  REDIS_URL: z.string().min(1),

  /** Public address of the storefront. Browsers reach the API through it at /api/v1. */
  WEB_URL: z.url().default('http://localhost:3000'),
  /** Extra browser origins allowed to call the API directly. Usually empty. */
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((x) => x.trim()).filter(Boolean)),
  /**
   * How many proxies before the shop write the visitor's address into X-Forwarded-For. The storefront hands
   * the header on unchanged, so it does not count. With 0 the header is not believed at all.
   */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  /** Shared with a storefront on another host, so the API can believe the visitor address it passes on. */
  STOREFRONT_SECRET: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^[\w-]{32,128}$/, 'must be 32 to 128 letters and digits, for example from openssl rand -hex 32').optional()),

  JWT_ACCESS_SECRET: z.string().min(32),
  CSRF_SECRET: z.string().min(32),
  /** 32 random bytes in base64. Encrypts MFA secrets and queued email payloads. */
  DATA_ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes in base64'),
  ACCESS_TOKEN_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  RATE_LIMIT_SCALE: z.coerce.number().min(0.1).max(10_000).default(1),

  MAIL_DRIVER: z.enum(['file', 'smtp', 'resend']).default('file'),
  MAIL_FROM: z.string().default(`${BRAND.name} <no-reply@luxora.local>`),
  MAIL_FILE_DIR: z.string().default('storage/mail'),
  SMTP_URL: optional,
  RESEND_API_KEY: optional,
  RESEND_API_URL: z.url().default('https://api.resend.com'),

  MEDIA_DRIVER: z.enum(['local', 's3']).default('local'),
  MEDIA_LOCAL_DIR: z.string().default('storage/media'),
  S3_ENDPOINT: optional,
  S3_REGION: z.string().default('auto'),
  S3_BUCKET: optional,
  S3_ACCESS_KEY_ID: optional,
  S3_SECRET_ACCESS_KEY: optional,
  S3_FORCE_PATH_STYLE: bool.default(false),
  /** Public https base for uploaded files, for example a CDN in front of the bucket. */
  S3_PUBLIC_URL: optional,

  RAZORPAY_KEY_ID: optional,
  RAZORPAY_KEY_SECRET: optional,
  RAZORPAY_WEBHOOK_SECRET: optional,
  /** Changed only in automated tests, which run against the bundled sandbox. */
  RAZORPAY_API_URL: z.url().default('https://api.razorpay.com'),
  RAZORPAY_SCRIPT_URL: z.url().default('https://checkout.razorpay.com/v1/checkout.js'),
  COD_ENABLED: bool.default(true),
  COD_MAX_AMOUNT: z.coerce.number().min(0).default(50_000),
  PAYMENT_WINDOW_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  COD_CONFIRM_HOURS: z.coerce.number().int().min(1).max(168).default(48),

  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  GOOGLE_AUTH_URL: z.url().default('https://accounts.google.com/o/oauth2/v2/auth'),
  GOOGLE_TOKEN_URL: z.url().default('https://oauth2.googleapis.com/token'),
  GOOGLE_JWKS_URL: z.url().default('https://www.googleapis.com/oauth2/v3/certs'),
  GOOGLE_ISSUER: z.string().default('https://accounts.google.com'),

  SUPPORT_EMAIL: z.string().default('support@luxora.local'),
  SELLER_NAME: z.string().default(BRAND.name),
  SELLER_ADDRESS: z.string().default(NO_ADDRESS),
  SELLER_GSTIN: optional,

  SWAGGER_ENABLED: bool.optional(),
  METRICS_TOKEN: optional,
  JOBS_ENABLED: bool.default(true),
});

export type Env = z.infer<typeof schema> & { isProd: boolean; swagger: boolean };

const OFFICIAL_RAZORPAY = 'https://api.razorpay.com';

/** Settings that are fine on a laptop but must stop a production boot. */
function productionProblems(env: z.infer<typeof schema>): string[] {
  const out: string[] = [];
  if (!env.WEB_URL.startsWith('https://')) out.push('WEB_URL must use https');
  if (env.MAIL_DRIVER === 'file') out.push('MAIL_DRIVER must be smtp or resend');
  if (env.MEDIA_DRIVER === 'local') out.push('MEDIA_DRIVER must be s3, because container disks are not durable');
  if (env.RAZORPAY_API_URL !== OFFICIAL_RAZORPAY) out.push('RAZORPAY_API_URL must be the official Razorpay API');
  if (!env.RAZORPAY_SCRIPT_URL.startsWith('https://checkout.razorpay.com/')) out.push('RAZORPAY_SCRIPT_URL must be the official checkout script');
  if (/\.local\b|@example\./.test(`${env.MAIL_FROM} ${env.SUPPORT_EMAIL}`)) out.push('MAIL_FROM and SUPPORT_EMAIL must be addresses people can reply to');
  if (env.SELLER_ADDRESS === NO_ADDRESS) out.push('SELLER_ADDRESS must be your registered address, because it is printed on invoices');
  if (env.RATE_LIMIT_SCALE !== 1) out.push('RATE_LIMIT_SCALE must be 1');
  if (env.TRUST_PROXY_HOPS === 0) out.push('TRUST_PROXY_HOPS must say how many proxies stand before the shop, or all visitors share one limit');
  if (/change-me|example|placeholder/i.test(env.JWT_ACCESS_SECRET + env.CSRF_SECRET)) out.push('JWT_ACCESS_SECRET and CSRF_SECRET still hold example values');
  if (env.JWT_ACCESS_SECRET === env.CSRF_SECRET) out.push('JWT_ACCESS_SECRET and CSRF_SECRET must differ');
  return out;
}

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment:\n${lines.join('\n')}`);
  }
  const env = parsed.data;
  const problems: string[] = env.NODE_ENV === 'production' ? productionProblems(env) : [];
  if (env.MAIL_DRIVER === 'smtp' && !env.SMTP_URL) problems.push('SMTP_URL is required when MAIL_DRIVER=smtp');
  if (env.MAIL_DRIVER === 'resend' && !env.RESEND_API_KEY) problems.push('RESEND_API_KEY is required when MAIL_DRIVER=resend');
  if (env.MEDIA_DRIVER === 's3' && !(env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY && env.S3_PUBLIC_URL))
    problems.push('S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY and S3_PUBLIC_URL are required when MEDIA_DRIVER=s3');
  const rzp = [env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET, env.RAZORPAY_WEBHOOK_SECRET].filter(Boolean).length;
  if (rzp !== 0 && rzp !== 3) problems.push('Set all three of RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET, or none');
  if (problems.length) throw new Error(`Invalid environment:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  const isProd = env.NODE_ENV === 'production';
  return { ...env, isProd, swagger: env.SWAGGER_ENABLED ?? !isProd };
}

/** Reads the repository .env when there is one. Real environments set variables themselves. */
export function loadEnv(): Env {
  for (const file of [path.resolve(process.cwd(), '.env'), path.resolve(import.meta.dirname, '../../../../.env')]) {
    try {
      process.loadEnvFile(file);
      break;
    } catch {
      // not there, try the next place
    }
  }
  return parseEnv(process.env);
}

export function razorpayMode(env: Env): 'live' | 'test' | 'sandbox' | 'off' {
  if (!env.RAZORPAY_KEY_ID) return 'off';
  if (env.RAZORPAY_API_URL !== OFFICIAL_RAZORPAY) return 'sandbox';
  return env.RAZORPAY_KEY_ID.startsWith('rzp_live_') ? 'live' : 'test';
}

export const ENV = Symbol('ENV');
