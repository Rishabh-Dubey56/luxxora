import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError, forbidden, tooMany, unauthorized } from '../common/errors.js';
import { OptionalAuth, Permit, Public, RateLimit, SkipCsrf, StepUp, type RateRule, type Request, type Response } from '../common/http.js';
import { RedisService } from '../common/redis.service.js';
import { ENV, type Env } from '../config/env.js';
import { cookieOf, COOKIES, CookieService } from './cookies.js';
import { SessionService } from './session.service.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
const DEFAULT_READ: RateRule = { name: 'read', limit: 600, windowSeconds: 60 };
const DEFAULT_WRITE: RateRule = { name: 'write', limit: 120, windowSeconds: 60 };

/** Fixed-window limits in Redis, shared by every API instance. Runs before authentication work. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const http = ctx.switchToHttp();
    const req = http.getRequest<Request>();
    const own = this.reflector.getAllAndOverride(RateLimit, [ctx.getHandler(), ctx.getClass()]);
    const rule = own ?? (SAFE.has(req.method) ? DEFAULT_READ : DEFAULT_WRITE);
    const limit = Math.ceil(rule.limit * this.env.RATE_LIMIT_SCALE);
    try {
      const { count, ttl } = await this.redis.hit(`rl:${rule.name}:${req.ip}`, rule.windowSeconds);
      http.getResponse<Response>().set({ 'RateLimit-Limit': String(limit), 'RateLimit-Remaining': String(Math.max(limit - count, 0)), 'RateLimit-Reset': String(Math.max(ttl, 0)) });
      if (count > limit) throw tooMany(Math.max(ttl, 1), 'Too many requests. Wait a little and try again.');
    } catch (err) {
      // If Redis is down, ordinary traffic continues but routes with their own strict rule stay closed.
      if (err instanceof AppError) throw err;
      if (own) throw tooMany(30);
    }
    return true;
  }
}

/** Every state-changing request needs a trusted Origin (when sent) and the signed double-submit token. */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly origins: Set<string>;

  constructor(
    private readonly reflector: Reflector,
    private readonly cookies: CookieService,
    @Inject(ENV) env: Env,
  ) {
    this.origins = new Set([new URL(env.WEB_URL).origin, ...env.CORS_ORIGINS]);
  }

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (SAFE.has(req.method) || this.reflector.getAllAndOverride(SkipCsrf, [ctx.getHandler(), ctx.getClass()])) return true;
    const origin = req.header('origin');
    if (origin && !this.origins.has(origin)) throw forbidden('BAD_ORIGIN', 'This request came from an unknown site');
    if (!this.cookies.csrfValid(req)) throw forbidden('CSRF', 'Your page is out of date. Refresh and try again.');
    return true;
  }
}

/** Signed-in by default. Public and guest routes opt out explicitly. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride(Public, targets)) return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    const token = cookieOf(req, COOKIES.access);
    const auth = token ? await this.sessions.authenticate(token) : null;
    if (auth) {
      req.auth = auth;
      return true;
    }
    // A refresh would work, so say so instead of quietly treating a member as a guest.
    if (cookieOf(req, COOKIES.hint)) throw unauthorized('SESSION_EXPIRED', 'Your session needs refreshing');
    if (this.reflector.getAllAndOverride(OptionalAuth, targets)) return true;
    throw unauthorized();
  }
}

/** Permission and step-up checks. Admin routes without a declared permission are refused, not allowed. */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const req = ctx.switchToHttp().getRequest<Request>();
    const needed = this.reflector.getAllAndOverride(Permit, targets);
    if (!needed) {
      if (/\/admin(\/|$)/.test(req.path)) throw forbidden();
    } else if (!needed.some((p) => req.auth?.permissions.includes(p))) {
      throw forbidden();
    }
    if (this.reflector.getAllAndOverride(StepUp, targets) && (req.auth?.elevatedUntil ?? 0) < Date.now())
      throw forbidden('STEP_UP_REQUIRED', 'Confirm it is you to continue');
    return true;
  }
}
