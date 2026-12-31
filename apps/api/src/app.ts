import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import path from 'node:path';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { AppError } from './common/errors.js';
import { AllExceptionsFilter } from './common/exception.filter.js';
import { fromStorefront } from './common/http.js';
import { LOGGER } from './common/logger.js';
import { metricsMiddleware } from './common/metrics.js';
import { ENV, type Env } from './config/env.js';

const PREFIX = 'api/v1';

/** Everything between the socket and the controllers. Tests use it too, so they exercise the real stack. */
export function configureApp(app: NestExpressApplication): void {
  const env = app.get<Env>(ENV);
  const logger = app.get<Logger>(LOGGER);
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  if (env.STOREFRONT_SECRET) app.use(fromStorefront(env.STOREFRONT_SECRET));
  app.disable('x-powered-by');
  app.use(
    helmet({
      // The API answers JSON, images and PDFs. Only the documentation page needs scripts and styles.
      contentSecurityPolicy: env.swagger ? { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'", "'unsafe-inline'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'], upgradeInsecureRequests: env.isProd ? [] : null } } : { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-site' },
      hsts: env.isProd ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    }),
  );
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => {
        const given = req.headers['x-request-id'];
        return typeof given === 'string' && /^[\w-]{8,64}$/.test(given) ? given : randomUUID();
      },
      autoLogging: { ignore: (req) => /\/(health|metrics)/.test(req.url ?? '') },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
      serializers: { req: (r: { id: string; method: string; url: string }) => ({ id: r.id, method: r.method, url: r.url.split('?')[0] }), res: (r: { statusCode: number }) => ({ statusCode: r.statusCode }) },
    }),
  );
  app.use(metricsMiddleware);
  app.use(cookieParser());
  // Browsers normally reach the API through the storefront's own address, so this list is usually just that.
  app.enableCors({ origin: [new URL(env.WEB_URL).origin, ...env.CORS_ORIGINS], credentials: true, allowedHeaders: ['content-type', 'x-csrf-token', 'idempotency-key'], maxAge: 600 });
  app.use((_req: unknown, res: { setHeader(k: string, v: string): void }, next: () => void) => {
    // Account, cart and payment data must never sit in a shared cache. Public catalogue caching lives in Redis.
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  if (env.MEDIA_DRIVER === 'local') app.useStaticAssets(path.resolve(env.MEDIA_LOCAL_DIR), { prefix: '/media/', index: false, dotfiles: 'deny', immutable: true, maxAge: '365d', fallthrough: false, setHeaders: (res: ServerResponse) => void res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin') });
  app.setGlobalPrefix(PREFIX);
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) => {
        const fields: Record<string, string> = {};
        for (const issue of issues) {
          const key = (issue.path ?? []).map((p) => String(typeof p === 'object' ? p.key : p)).join('.') || 'form';
          fields[key] ??= issue.message;
        }
        return new AppError(400, 'VALIDATION', 'Check the highlighted fields', fields);
      },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter(logger));
  app.enableShutdownHooks();
}
