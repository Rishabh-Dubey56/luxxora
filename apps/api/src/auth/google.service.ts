import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { openValue, randomToken, safeEqual, signValue } from '../common/crypto.js';
import { AppError, notFound } from '../common/errors.js';
import type { Request, Response } from '../common/http.js';
import { PrismaService } from '../common/prisma.service.js';
import { ENV, type Env } from '../config/env.js';
import { AuthService } from './auth.service.js';
import { cookieOf, COOKIES, CookieService } from './cookies.js';
import { SessionService } from './session.service.js';

interface Pending {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
}

/** Only same-site paths survive, so sign-in cannot be used as an open redirect. */
const safeNext = (next: unknown): string => (typeof next === 'string' && /^\/(?![/\\])[\w\-./?=&%]*$/.test(next) ? next : '/account');

/** Authorization-code flow with PKCE, state and nonce. The browser never sees a Google token. */
@Injectable()
export class GoogleService {
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly cookies: CookieService,
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {
    this.jwks = createRemoteJWKSet(new URL(env.GOOGLE_JWKS_URL));
  }

  get enabled() {
    return !!(this.env.GOOGLE_CLIENT_ID && this.env.GOOGLE_CLIENT_SECRET);
  }
  private get redirectUri() {
    return `${this.env.WEB_URL}/api/v1/auth/google/callback`;
  }

  start(res: Response, next: unknown): string {
    if (!this.enabled) throw notFound('Google sign-in');
    const pending: Pending = { state: randomToken(16), nonce: randomToken(16), verifier: randomToken(48), next: safeNext(next) };
    this.cookies.setOauth(res, signValue(this.env.CSRF_SECRET, 'oauth', JSON.stringify(pending), new Date(Date.now() + 600_000)));
    const url = new URL(this.env.GOOGLE_AUTH_URL);
    url.search = new URLSearchParams({
      client_id: this.env.GOOGLE_CLIENT_ID!,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: pending.state,
      nonce: pending.nonce,
      code_challenge: createHash('sha256').update(pending.verifier).digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return url.toString();
  }

  /** Returns where to send the browser next. Failures land on the sign-in page with a reason code. */
  async finish(req: Request, res: Response, query: { code?: string; state?: string }): Promise<string> {
    const fail = (reason: string) => `${this.env.WEB_URL}/login?error=${reason}`;
    const sealed = cookieOf(req, COOKIES.oauth);
    this.cookies.clearOauth(res);
    const raw = sealed ? openValue(this.env.CSRF_SECRET, 'oauth', sealed) : null;
    if (!this.enabled || !raw || !query.code || !query.state) return fail('google');
    const pending = JSON.parse(raw) as Pending;
    if (!safeEqual(pending.state, query.state)) return fail('google');
    try {
      const profile = await this.exchange(query.code, pending);
      const userId = await this.linkOrCreate(profile);
      const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
      if (user.status !== 'ACTIVE') return fail('suspended');
      if (user.mfaEnabledAt) {
        const challenge = await this.auth.issueToken(user.id, 'MFA_CHALLENGE', 5);
        return `${this.env.WEB_URL}/login?next=${encodeURIComponent(pending.next)}#mfa=${challenge}`;
      }
      await this.auth.signIn(user.id, req, res);
      return `${this.env.WEB_URL}${pending.next}`;
    } catch (err) {
      if (err instanceof AppError) return fail(err.code.toLowerCase());
      return fail('google');
    }
  }

  private async exchange(code: string, pending: Pending) {
    const response = await fetch(this.env.GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.env.GOOGLE_CLIENT_ID!,
        client_secret: this.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: this.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: pending.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Google token exchange failed with ${response.status}`);
    const { id_token } = (await response.json()) as { id_token: string };
    const { payload } = await jwtVerify(id_token, this.jwks, { issuer: [this.env.GOOGLE_ISSUER, 'accounts.google.com'], audience: this.env.GOOGLE_CLIENT_ID! });
    if (payload.nonce !== pending.nonce) throw new Error('Google nonce mismatch');
    if (payload.email_verified !== true || typeof payload.email !== 'string') throw new AppError(403, 'GOOGLE_UNVERIFIED', 'That Google address is not verified');
    return { googleId: String(payload.sub), email: payload.email.toLowerCase(), name: typeof payload.name === 'string' ? payload.name : payload.email };
  }

  private async linkOrCreate(p: { googleId: string; email: string; name: string }): Promise<string> {
    const linked = await this.prisma.user.findUnique({ where: { googleId: p.googleId } });
    if (linked) return linked.id;
    const byEmail = await this.prisma.user.findUnique({ where: { email: p.email } });
    if (byEmail) {
      // An unverified account may have been planted by someone else, so its password and sessions are discarded.
      const planted = !byEmail.emailVerifiedAt;
      await this.prisma.user.update({
        where: { id: byEmail.id },
        data: { googleId: p.googleId, emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date(), ...(planted && { passwordHash: null, name: p.name }) },
      });
      if (planted) await this.sessions.revokeAll(byEmail.id, 'linked to Google');
      return byEmail.id;
    }
    const customer = await this.prisma.role.findUniqueOrThrow({ where: { key: 'CUSTOMER' } });
    const user = await this.prisma.user.create({
      data: { email: p.email, name: p.name.slice(0, 80), googleId: p.googleId, emailVerifiedAt: new Date(), roles: { create: { roleId: customer.id } } },
    });
    return user.id;
  }
}
