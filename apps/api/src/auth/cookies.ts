import { Inject, Injectable } from '@nestjs/common';
import type { CookieOptions } from 'express';
import { hmac, randomToken, safeEqual } from '../common/crypto.js';
import type { Request, Response } from '../common/http.js';
import { ENV, type Env } from '../config/env.js';

export const COOKIES = {
  access: 'lx_at',
  refresh: 'lx_rt',
  /** Tells the web server a refresh is possible without exposing the refresh token to every path. */
  hint: 'lx_sess',
  guest: 'lx_guest',
  csrf: 'lx_csrf',
  oauth: 'lx_oauth',
} as const;

const DAY = 86_400_000;

@Injectable()
export class CookieService {
  constructor(@Inject(ENV) private readonly env: Env) {}

  private base(extra: CookieOptions = {}): CookieOptions {
    return { httpOnly: true, secure: this.env.isProd, sameSite: 'lax', path: '/', ...extra };
  }

  setSession(res: Response, access: string, refresh?: string) {
    const refreshAge = this.env.REFRESH_TOKEN_DAYS * DAY;
    res.cookie(COOKIES.access, access, this.base({ maxAge: this.env.ACCESS_TOKEN_MINUTES * 60_000 }));
    if (!refresh) return;
    res.cookie(COOKIES.refresh, refresh, this.base({ maxAge: refreshAge, sameSite: 'strict', path: '/api/v1/auth' }));
    res.cookie(COOKIES.hint, '1', this.base({ maxAge: refreshAge }));
  }

  clearSession(res: Response) {
    res.clearCookie(COOKIES.access, this.base());
    res.clearCookie(COOKIES.refresh, this.base({ sameSite: 'strict', path: '/api/v1/auth' }));
    res.clearCookie(COOKIES.hint, this.base());
  }

  setGuest(res: Response, token: string) {
    res.cookie(COOKIES.guest, token, this.base({ maxAge: 60 * DAY }));
  }
  clearGuest(res: Response) {
    res.clearCookie(COOKIES.guest, this.base());
  }

  setOauth(res: Response, value: string) {
    res.cookie(COOKIES.oauth, value, this.base({ maxAge: 10 * 60_000, path: '/api/v1/auth/google' }));
  }
  clearOauth(res: Response) {
    res.clearCookie(COOKIES.oauth, this.base({ path: '/api/v1/auth/google' }));
  }

  /** Signed double-submit token. Script on our own origin copies it into a header; other origins cannot read it. */
  issueCsrf(res: Response): string {
    const nonce = randomToken(18);
    const token = `${nonce}.${hmac(this.env.CSRF_SECRET, nonce)}`;
    res.cookie(COOKIES.csrf, token, this.base({ httpOnly: false, maxAge: 30 * DAY }));
    return token;
  }

  csrfValid(req: Request): boolean {
    const cookie = cookieOf(req, COOKIES.csrf);
    const header = req.header('x-csrf-token');
    if (!cookie || !header || !safeEqual(cookie, header)) return false;
    const [nonce, sig] = cookie.split('.');
    return !!nonce && !!sig && safeEqual(sig, hmac(this.env.CSRF_SECRET, nonce));
  }
}

export function cookieOf(req: Request, name: string): string | undefined {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' && value ? value : undefined;
}
