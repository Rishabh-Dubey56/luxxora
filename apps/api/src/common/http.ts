import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionKey, RoleKey } from '@luxora/shared-types';
import type { Request, Response } from 'express';
import { safeEqual } from './crypto.js';
import { badRequest, unauthorized } from './errors.js';

export interface AuthContext {
  userId: string;
  email: string;
  sessionId: string;
  roles: RoleKey[];
  permissions: PermissionKey[];
  elevatedUntil: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- how Express lets others add to its request
  namespace Express {
    interface Request {
      auth?: AuthContext;
      rawBody?: Buffer;
    }
  }
}
export type { Request, Response };

/** No sign-in needed and cookies are ignored. */
export const Public = Reflector.createDecorator<true>({ transform: () => true });
/** Works signed in or as a guest. */
export const OptionalAuth = Reflector.createDecorator<true>({ transform: () => true });
/** Caller needs at least one of these permissions. Every /admin route must declare it. */
export const Permit = Reflector.createDecorator<PermissionKey[]>();
/** Caller must have re-entered their password or MFA code in the last few minutes. */
export const StepUp = Reflector.createDecorator<true>({ transform: () => true });
export const SkipCsrf = Reflector.createDecorator<true>({ transform: () => true });

export interface RateRule {
  /** Bucket name, so routes can share or separate their budgets. */
  name: string;
  limit: number;
  windowSeconds: number;
}
export const RateLimit = Reflector.createDecorator<RateRule>();

export const Auth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthContext => {
  const { auth } = ctx.switchToHttp().getRequest<Request>();
  if (!auth) throw unauthorized();
  return auth;
});
export const MaybeAuth = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Request>().auth);

/** Requires the Idempotency-Key header that stops double submits. */
export const IdempotencyKey = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const key = ctx.switchToHttp().getRequest<Request>().header('idempotency-key')?.trim();
  if (!key || !/^[\w-]{16,80}$/.test(key)) throw badRequest('IDEMPOTENCY_KEY_REQUIRED', 'Send an Idempotency-Key header of 16 to 80 characters');
  return key;
});

/**
 * A storefront on another host, such as Vercel, reaches the API at a public address, where anyone can send a
 * made-up X-Forwarded-For. So it puts /storefront/<secret> in front of the path, and only then is the visitor's
 * address it passes on believed. The secret is taken off before anything is logged or routed.
 */
export const fromStorefront = (secret: string) => (req: Request, _res: unknown, next: () => void) => {
  const [, given, path] = /^\/storefront\/([^/]+)(\/.*)$/.exec(req.url) ?? [];
  if (given && path && safeEqual(given, secret)) {
    req.url = req.originalUrl = path;
    const visitor = req.header('x-forwarded-for')?.split(',')[0]?.trim();
    if (visitor) req.headers['x-forwarded-for'] = visitor;
  }
  next();
};

export const clientInfo = (req: Request) => ({ ip: req.ip ?? null, userAgent: req.header('user-agent')?.slice(0, 300) ?? null });
