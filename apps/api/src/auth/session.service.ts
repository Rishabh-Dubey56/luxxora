import { Inject, Injectable } from '@nestjs/common';
import type { PermissionKey, RoleKey } from '@luxora/shared-types';
import { jwtVerify, SignJWT } from 'jose';
import { randomToken, sha256 } from '../common/crypto.js';
import { unauthorized } from '../common/errors.js';
import type { AuthContext } from '../common/http.js';
import { PrismaService } from '../common/prisma.service.js';
import { RedisService } from '../common/redis.service.js';
import { ENV, type Env } from '../config/env.js';

/** Two tabs may refresh at once. Inside this window a used token is treated as that race, not theft. */
const REUSE_GRACE_MS = 20_000;
const CONTEXT_TTL = 60;
const ISSUER = 'luxora';

interface TokenPair {
  access: string;
  refresh?: string;
  sessionId: string;
}

@Injectable()
export class SessionService {
  private readonly key: Uint8Array;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {
    this.key = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
  }

  private signAccess(userId: string, sessionId: string): Promise<string> {
    return new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setAudience(ISSUER)
      .setIssuedAt()
      .setExpirationTime(`${this.env.ACCESS_TOKEN_MINUTES}m`)
      .sign(this.key);
  }

  async start(userId: string, client: { ip: string | null; userAgent: string | null }): Promise<TokenPair> {
    const refresh = randomToken();
    const expiresAt = new Date(Date.now() + this.env.REFRESH_TOKEN_DAYS * 86_400_000);
    const session = await this.prisma.session.create({
      data: { userId, ...client, expiresAt, refreshTokens: { create: { tokenHash: sha256(refresh), expiresAt } } },
    });
    return { access: await this.signAccess(userId, session.id), refresh, sessionId: session.id };
  }

  /** Swaps a refresh token for a new pair. A token replayed later revokes its whole session. */
  async rotate(token: string, client: { ip: string | null }): Promise<TokenPair> {
    const now = new Date();
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(token) }, include: { session: { include: { user: true } } } });
    if (!row || row.session.revokedAt || row.expiresAt <= now || row.session.user.status !== 'ACTIVE')
      throw unauthorized('SESSION_ENDED', 'Your session has ended. Sign in again.');
    const { session } = row;
    const claimed = await this.prisma.refreshToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
    if (claimed.count === 0) {
      const usedAt = row.usedAt ?? now;
      if (now.getTime() - usedAt.getTime() > REUSE_GRACE_MS) {
        await this.revoke([session.id], 'refresh token reuse');
        throw unauthorized('SESSION_ENDED', 'Your session has ended. Sign in again.');
      }
      return { access: await this.signAccess(session.userId, session.id), sessionId: session.id };
    }
    const refresh = randomToken();
    const expiresAt = new Date(now.getTime() + this.env.REFRESH_TOKEN_DAYS * 86_400_000);
    await this.prisma.$transaction([
      this.prisma.refreshToken.create({ data: { sessionId: session.id, tokenHash: sha256(refresh), expiresAt } }),
      this.prisma.session.update({ where: { id: session.id }, data: { lastUsedAt: now, expiresAt, ip: client.ip } }),
    ]);
    return { access: await this.signAccess(session.userId, session.id), refresh, sessionId: session.id };
  }

  /** Verifies the token, then loads live roles and status. The token itself carries no authority. */
  async authenticate(accessToken: string): Promise<AuthContext | null> {
    let userId: string, sessionId: string;
    try {
      const { payload } = await jwtVerify(accessToken, this.key, { issuer: ISSUER, audience: ISSUER, algorithms: ['HS256'] });
      userId = String(payload.sub);
      sessionId = String(payload.sid);
    } catch {
      return null;
    }
    const cacheKey = `authctx:${sessionId}`;
    const cached = await this.redis.getJson<AuthContext>(cacheKey).catch(() => null);
    if (cached) return cached;
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      include: { user: { include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } } },
    });
    if (!session || session.userId !== userId || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== 'ACTIVE') return null;
    const roles = session.user.roles.map((r) => r.role);
    const ctx: AuthContext = {
      userId,
      email: session.user.email,
      sessionId,
      roles: roles.map((r) => r.key as RoleKey),
      permissions: [...new Set(roles.flatMap((r) => r.permissions.map((p) => p.permission.key as PermissionKey)))],
      elevatedUntil: session.elevatedUntil?.getTime() ?? 0,
    };
    await this.redis.setJson(cacheKey, ctx, CONTEXT_TTL).catch(() => undefined);
    return ctx;
  }

  async elevate(sessionId: string, minutes = 10): Promise<Date> {
    const elevatedUntil = new Date(Date.now() + minutes * 60_000);
    await this.prisma.session.update({ where: { id: sessionId }, data: { elevatedUntil } });
    await this.forget([sessionId]);
    return elevatedUntil;
  }

  async revoke(sessionIds: string[], reason: string): Promise<void> {
    await this.prisma.session.updateMany({ where: { id: { in: sessionIds }, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: reason } });
    await this.forget(sessionIds);
  }

  async revokeAll(userId: string, reason: string, exceptSessionId?: string): Promise<number> {
    const live = await this.prisma.session.findMany({ where: { userId, revokedAt: null, NOT: { id: exceptSessionId } }, select: { id: true } });
    await this.revoke(live.map((s) => s.id), reason);
    return live.length;
  }

  /** Drops cached roles and status so the next request reads them fresh. */
  async forgetUser(userId: string): Promise<void> {
    const live = await this.prisma.session.findMany({ where: { userId, revokedAt: null }, select: { id: true } });
    await this.forget(live.map((s) => s.id));
  }

  private async forget(sessionIds: string[]) {
    if (sessionIds.length) await this.redis.client.del(...sessionIds.map((id) => `authctx:${id}`));
  }
}
