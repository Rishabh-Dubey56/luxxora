import { Inject, Injectable } from '@nestjs/common';
import type { User } from '@luxora/database';
import type { LoginResult, Me } from '@luxora/shared-types';
import type { LoginInput, RegisterInput } from '@luxora/validation';
import argon2 from 'argon2';
import QRCode from 'qrcode';
import { decrypt, encrypt, randomToken, readableCode, sha256 } from '../common/crypto.js';
import { AppError, badRequest, forbidden, tooMany, unauthorized } from '../common/errors.js';
import { clientInfo, type AuthContext, type Request, type Response } from '../common/http.js';
import { PrismaService, type Db } from '../common/prisma.service.js';
import { RedisService } from '../common/redis.service.js';
import { ENV, type Env } from '../config/env.js';
import { EmailService } from '../notifications/email.service.js';
import { cookieOf, COOKIES, CookieService } from './cookies.js';
import { GuestService } from './guest.service.js';
import { SessionService } from './session.service.js';
import { matchTotp, newTotpSecret, otpauthUrl } from './totp.js';

/** OWASP-recommended Argon2id cost. */
export const ARGON = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;
export const hashPassword = (password: string) => argon2.hash(password, ARGON);

const FAIL_WINDOW = 15 * 60;
const FAILS_PER_ADDRESS_AND_IP = 5;
const FAILS_PER_ADDRESS = 25;

@Injectable()
export class AuthService {
  /** Verified against when an address is unknown, so both cases take the same time. */
  private readonly decoy = hashPassword(randomToken());

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly sessions: SessionService,
    private readonly cookies: CookieService,
    private readonly guests: GuestService,
    private readonly email: EmailService,
  ) {}

  // ───────────── registration and email verification

  /** Answers the same way whether or not the address is taken; the inbox tells the owner which. */
  async register(input: RegisterInput): Promise<void> {
    const passwordHash = await hashPassword(input.password);
    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      if (existing.emailVerifiedAt) await this.email.send({ to: existing.email, template: 'accountExists', data: { name: existing.name, url: `${this.env.WEB_URL}/login` } });
      else await this.sendVerification(existing);
      return;
    }
    const user = await this.prisma.tx(async (tx) => {
      const customer = await tx.role.findUniqueOrThrow({ where: { key: 'CUSTOMER' } });
      return tx.user.create({
        data: { email: input.email, name: input.name, phone: input.phone, passwordHash, emailMarketing: input.marketing, roles: { create: { roleId: customer.id } } },
      });
    });
    await this.sendVerification(user);
  }

  private async sendVerification(user: User) {
    const token = await this.issueToken(user.id, 'EMAIL_VERIFY', 24 * 60);
    await this.email.send({ to: user.email, template: 'verifyEmail', data: { name: user.name, url: `${this.env.WEB_URL}/verify-email?token=${token}` } });
  }

  async resendVerification(address: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email: address } });
    if (user && !user.emailVerifiedAt) await this.sendVerification(user);
  }

  async verifyEmail(token: string): Promise<{ email: string }> {
    const user = await this.prisma.tx(async (tx) => {
      const row = await this.spendToken(tx, token, 'EMAIL_VERIFY');
      if (!row) throw badRequest('LINK_EXPIRED', 'This link has expired or was already used. Ask for a new one.');
      const first = !row.user.emailVerifiedAt;
      const updated = await tx.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: row.user.emailVerifiedAt ?? new Date() } });
      if (first) await this.email.enqueue(tx, { dedupeKey: `welcome:${updated.id}`, to: updated.email, template: 'welcome', data: { name: updated.name, url: `${this.env.WEB_URL}/shop` } });
      return updated;
    });
    this.email.kick();
    return { email: user.email };
  }

  // ───────────── sign in and out

  private async guardAttempts(email: string, ip: string | null) {
    const scale = this.env.RATE_LIMIT_SCALE;
    const keys = [`login:${sha256(email)}:${ip}`, `login:${sha256(email)}`];
    const [pair, all] = await this.redis.client.mget(...keys);
    if (Number(pair) >= FAILS_PER_ADDRESS_AND_IP * scale || Number(all) >= FAILS_PER_ADDRESS * scale) {
      const ttl = await this.redis.client.ttl(Number(pair) >= FAILS_PER_ADDRESS_AND_IP * scale ? keys[0]! : keys[1]!);
      throw tooMany(Math.max(ttl, 1), 'Too many failed sign-ins. Try again later or reset your password.');
    }
    return {
      fail: () => Promise.all(keys.map((k) => this.redis.hit(k, FAIL_WINDOW))),
      clear: () => this.redis.client.del(...keys),
    };
  }

  async login(input: LoginInput, req: Request, res: Response): Promise<LoginResult> {
    const attempts = await this.guardAttempts(input.email, req.ip ?? null);
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    const ok = await argon2.verify(user?.passwordHash ?? (await this.decoy), input.password);
    if (!user?.passwordHash || !ok) {
      await attempts.fail();
      throw unauthorized('BAD_CREDENTIALS', 'That email and password do not match');
    }
    await attempts.clear();
    if (argon2.needsRehash(user.passwordHash, ARGON)) await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(input.password) } });
    if (user.status !== 'ACTIVE') throw forbidden('SUSPENDED', 'This account is suspended. Contact support for help.');
    if (!user.emailVerifiedAt) throw forbidden('EMAIL_NOT_VERIFIED', 'Verify your email address first. Check your inbox for the link.');
    if (user.mfaEnabledAt) return { status: 'mfa_required', challenge: await this.issueToken(user.id, 'MFA_CHALLENGE', 5) };
    return { status: 'signed_in', user: await this.signIn(user.id, req, res) };
  }

  async loginMfa(challenge: string, code: string, req: Request, res: Response): Promise<LoginResult> {
    const row = await this.prisma.authToken.findUnique({ where: { tokenHash: sha256(challenge) }, include: { user: true } });
    if (!row || row.type !== 'MFA_CHALLENGE' || row.usedAt || row.expiresAt <= new Date()) throw unauthorized('CHALLENGE_EXPIRED', 'Sign in again to get a new code prompt');
    const attempts = await this.guardAttempts(`mfa:${row.userId}`, req.ip ?? null);
    if (!(await this.checkSecondFactor(row.user, code))) {
      await attempts.fail();
      throw unauthorized('BAD_CODE', 'That code is not right', { code: 'That code is not right' });
    }
    await attempts.clear();
    const spent = await this.prisma.authToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (!spent.count) throw unauthorized('CHALLENGE_EXPIRED', 'Sign in again to get a new code prompt');
    return { status: 'signed_in', user: await this.signIn(row.userId, req, res) };
  }

  /** Opens a session, moves any guest cart across and returns the profile. */
  async signIn(userId: string, req: Request, res: Response): Promise<Me> {
    const pair = await this.sessions.start(userId, clientInfo(req));
    this.cookies.setSession(res, pair.access, pair.refresh);
    await this.guests.mergeInto(userId, req, res);
    return this.me(userId);
  }

  async refresh(req: Request, res: Response): Promise<void> {
    const token = cookieOf(req, COOKIES.refresh);
    try {
      if (!token) throw unauthorized('SESSION_ENDED', 'Sign in to continue');
      const pair = await this.sessions.rotate(token, clientInfo(req));
      this.cookies.setSession(res, pair.access, pair.refresh);
    } catch (err) {
      if (err instanceof AppError) this.cookies.clearSession(res);
      throw err;
    }
  }

  async logout(req: Request, res: Response): Promise<void> {
    const token = cookieOf(req, COOKIES.refresh);
    const row = token ? await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(token) } }) : null;
    if (row) await this.sessions.revoke([row.sessionId], 'signed out');
    this.cookies.clearSession(res);
  }

  // ───────────── passwords

  async forgotPassword(address: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email: address } });
    if (!user || user.status !== 'ACTIVE') return;
    const token = await this.issueToken(user.id, 'PASSWORD_RESET', 45);
    await this.email.send({ to: user.email, template: 'resetPassword', data: { name: user.name, url: `${this.env.WEB_URL}/reset-password?token=${token}` } });
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const passwordHash = await hashPassword(password);
    const user = await this.prisma.tx(async (tx) => {
      const row = await this.spendToken(tx, token, 'PASSWORD_RESET');
      if (!row) throw badRequest('LINK_EXPIRED', 'This link has expired or was already used. Ask for a new one.');
      // Receiving the link proves control of the inbox, so it verifies the address too.
      return tx.user.update({ where: { id: row.userId }, data: { passwordHash, emailVerifiedAt: row.user.emailVerifiedAt ?? new Date() } });
    });
    await this.sessions.revokeAll(user.id, 'password reset');
    await this.email.send({ to: user.email, template: 'passwordChanged', data: { name: user.name, url: `${this.env.WEB_URL}/forgot-password` } });
  }

  async changePassword(auth: AuthContext, current: string, password: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (user.passwordHash) {
      const attempts = await this.guardAttempts(`change:${user.id}`, null);
      if (!(await argon2.verify(user.passwordHash, current))) {
        await attempts.fail();
        throw badRequest('WRONG_PASSWORD', 'Your current password is not right', { currentPassword: 'Your current password is not right' });
      }
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } });
    await this.sessions.revokeAll(user.id, 'password changed', auth.sessionId);
    await this.email.send({ to: user.email, template: 'passwordChanged', data: { name: user.name, url: `${this.env.WEB_URL}/forgot-password` } });
  }

  // ───────────── second factor and step-up

  async stepUp(auth: AuthContext, input: { password?: string; code?: string }): Promise<{ until: string }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    const attempts = await this.guardAttempts(`step:${user.id}`, null);
    let ok: boolean;
    if (user.mfaEnabledAt) ok = !!input.code && (await this.checkSecondFactor(user, input.code));
    else if (user.passwordHash) ok = !!input.password && (await argon2.verify(user.passwordHash, input.password));
    else throw badRequest('NO_PASSWORD', 'Set a password in security settings first');
    if (!ok) {
      await attempts.fail();
      throw badRequest('NOT_CONFIRMED', user.mfaEnabledAt ? 'That code is not right' : 'That password is not right');
    }
    await attempts.clear();
    return { until: (await this.sessions.elevate(auth.sessionId)).toISOString() };
  }

  async mfaSetup(auth: AuthContext): Promise<{ secret: string; qr: string }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (user.mfaEnabledAt) throw badRequest('MFA_ON', 'Two-step sign-in is already on');
    const secret = newTotpSecret();
    await this.prisma.user.update({ where: { id: user.id }, data: { mfaSecretEnc: encrypt(this.env.DATA_ENCRYPTION_KEY, secret) } });
    return { secret, qr: await QRCode.toDataURL(otpauthUrl(secret, user.email), { margin: 1, width: 220 }) };
  }

  async mfaEnable(auth: AuthContext, code: string): Promise<{ recoveryCodes: string[] }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (!user.mfaSecretEnc || user.mfaEnabledAt) throw badRequest('MFA_SETUP', 'Start two-step setup again');
    const step = matchTotp(decrypt(this.env.DATA_ENCRYPTION_KEY, user.mfaSecretEnc), code);
    if (step === null) throw badRequest('BAD_CODE', 'That code is not right', { code: 'That code is not right' });
    const recoveryCodes = Array.from({ length: 10 }, () => `${readableCode(5)}-${readableCode(5)}`);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { mfaEnabledAt: new Date(), mfaLastStep: step, mfaRecoveryHashes: recoveryCodes.map(sha256) },
    });
    return { recoveryCodes };
  }

  async mfaDisable(auth: AuthContext): Promise<void> {
    await this.prisma.user.update({ where: { id: auth.userId }, data: { mfaEnabledAt: null, mfaSecretEnc: null, mfaLastStep: null, mfaRecoveryHashes: [] } });
  }

  /** Accepts a current authenticator code once, or an unused recovery code once. */
  private async checkSecondFactor(user: User, code: string): Promise<boolean> {
    if (!user.mfaSecretEnc) return false;
    const clean = code.replace(/\s/g, '').toUpperCase();
    if (/^\d{6}$/.test(clean)) {
      const step = matchTotp(decrypt(this.env.DATA_ENCRYPTION_KEY, user.mfaSecretEnc), clean);
      if (step === null) return false;
      const fresh = await this.prisma.user.updateMany({ where: { id: user.id, OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: step } }] }, data: { mfaLastStep: step } });
      return fresh.count === 1;
    }
    const hash = sha256(clean);
    if (!user.mfaRecoveryHashes.includes(hash)) return false;
    const used = await this.prisma.user.updateMany({
      where: { id: user.id, mfaRecoveryHashes: { has: hash } },
      data: { mfaRecoveryHashes: user.mfaRecoveryHashes.filter((h) => h !== hash) },
    });
    return used.count === 1;
  }

  // ───────────── helpers

  async issueToken(userId: string, type: 'EMAIL_VERIFY' | 'PASSWORD_RESET' | 'MFA_CHALLENGE', minutes: number): Promise<string> {
    const token = randomToken();
    await this.prisma.$transaction([
      this.prisma.authToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } }),
      this.prisma.authToken.create({ data: { userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + minutes * 60_000) } }),
    ]);
    return token;
  }

  /** Marks the token used and returns it, or null. The conditional update makes it single-use under races. */
  private async spendToken(tx: Db, token: string, type: 'EMAIL_VERIFY' | 'PASSWORD_RESET') {
    const tokenHash = sha256(token);
    const spent = await tx.authToken.updateMany({ where: { tokenHash, type, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
    return spent.count === 1 ? tx.authToken.findUnique({ where: { tokenHash }, include: { user: true } }) : null;
  }

  async me(userId: string): Promise<Me> {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    return {
      id: u.id,
      email: u.email,
      name: u.name,
      phone: u.phone,
      emailVerified: !!u.emailVerifiedAt,
      hasPassword: !!u.passwordHash,
      googleLinked: !!u.googleId,
      mfaEnabled: !!u.mfaEnabledAt,
      roles: u.roles.map((r) => r.role.key as Me['roles'][number]),
      permissions: [...new Set(u.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key as Me['permissions'][number])))],
      preferences: { emailOrderUpdates: u.emailOrderUpdates, emailMarketing: u.emailMarketing, inAppUpdates: u.inAppUpdates, preferredPayment: u.preferredPayment },
      createdAt: u.createdAt.toISOString(),
    };
  }
}
