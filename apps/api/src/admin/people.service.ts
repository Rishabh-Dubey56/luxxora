import { Injectable } from '@nestjs/common';
import type { Prisma } from '@luxora/database';
import type { AdminCustomerDetail, AdminCustomerRow, AuditRow, Page, RoleKey, StaffRow } from '@luxora/shared-types';
import type { auditQuery, customerQuery } from '@luxora/validation';
import type { z } from 'zod';
import { SessionService } from '../auth/session.service.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import type { AuthContext } from '../common/http.js';
import { str, ZERO, type Dec } from '../common/money.js';
import { pageArgs, toPage } from '../common/paging.js';
import { PrismaService } from '../common/prisma.service.js';
import { summaryInclude, toSummary } from '../orders/order.mapper.js';
import { toAddress } from '../users/users.service.js';

const withRoles = { roles: { include: { role: { select: { key: true } } } } } satisfies Prisma.UserInclude;
type UserRow = Prisma.UserGetPayload<{ include: typeof withRoles }>;
const rolesOf = (u: UserRow) => u.roles.map((r) => r.role.key as RoleKey);
/** Counts the devices a person is signed in on. */
const devices = () => ({ select: { sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } } } }) satisfies Prisma.UserInclude['_count'];
const isStaff: Prisma.UserWhereInput = { roles: { some: { role: { key: { not: 'CUSTOMER' } } } } };

@Injectable()
export class PeopleService {
  constructor(private readonly prisma: PrismaService, private readonly sessions: SessionService) {}

  /** Net captured money and order count per customer, in one query for the whole page. */
  private async totals(userIds: string[]): Promise<Map<string, { orders: number; spent: Dec }>> {
    if (!userIds.length) return new Map();
    const rows = await this.prisma.$queryRaw<{ userId: string; orders: number; spent: Dec }[]>`
      SELECT o."userId", count(DISTINCT o."id")::int AS "orders", coalesce(sum(p."amount" - p."refundedAmount") FILTER (WHERE p."capturedAt" IS NOT NULL), 0) AS "spent"
      FROM "Order" o LEFT JOIN "Payment" p ON p."orderId" = o."id" WHERE o."userId" = ANY(${userIds}::uuid[]) GROUP BY 1`;
    return new Map(rows.map((r) => [r.userId, r]));
  }

  private toRow(u: UserRow, t?: { orders: number; spent: Dec }): AdminCustomerRow {
    return { id: u.id, name: u.name, email: u.email, status: u.status, emailVerified: !!u.emailVerifiedAt, roles: rolesOf(u), orderCount: t?.orders ?? 0, totalSpent: str(t?.spent ?? ZERO), createdAt: u.createdAt.toISOString() };
  }

  async customers(q: z.infer<typeof customerQuery>): Promise<Page<AdminCustomerRow>> {
    const where: Prisma.UserWhereInput = {
      status: q.status,
      ...(q.q && { OR: [{ email: { contains: q.q.toLowerCase() } }, { name: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q.replace(/\s/g, '') } }] }),
    };
    const [rows, total] = await Promise.all([this.prisma.user.findMany({ where, include: withRoles, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }), this.prisma.user.count({ where })]);
    const totals = await this.totals(rows.map((r) => r.id));
    return toPage(rows.map((u) => this.toRow(u, totals.get(u.id))), total, q);
  }

  async customer(id: string): Promise<AdminCustomerDetail> {
    const u = await this.prisma.user.findUnique({
      where: { id },
      include: { ...withRoles, addresses: { orderBy: { isDefault: 'desc' } }, orders: { include: summaryInclude, orderBy: { createdAt: 'desc' }, take: 20 }, _count: devices() },
    });
    if (!u) throw notFound('Customer');
    return {
      ...this.toRow(u, (await this.totals([id])).get(id)),
      phone: u.phone,
      suspendedReason: u.suspendedReason,
      mfaEnabled: !!u.mfaEnabledAt,
      orders: u.orders.map(toSummary),
      addresses: u.addresses.map(toAddress),
      activeSessions: u._count.sessions,
    };
  }

  /** Only someone who may assign roles can act on a staff account, so lower roles cannot lock out admins. */
  private async target(id: string, auth: AuthContext): Promise<UserRow> {
    const user = await this.prisma.user.findUnique({ where: { id }, include: withRoles });
    if (!user) throw notFound('Customer');
    if (id === auth.userId) throw badRequest('SELF', 'You cannot do this to your own account');
    if (rolesOf(user).some((r) => r !== 'CUSTOMER') && !auth.permissions.includes('staff:write')) throw forbidden('STAFF_ACCOUNT', 'Only a Super Admin can change a staff account');
    return user;
  }

  async suspend(id: string, reason: string, auth: AuthContext): Promise<AdminCustomerDetail> {
    await this.target(id, auth);
    await this.prisma.user.update({ where: { id }, data: { status: 'SUSPENDED', suspendedReason: reason } });
    await this.sessions.revokeAll(id, 'account suspended');
    return this.customer(id);
  }

  async restore(id: string, auth: AuthContext): Promise<AdminCustomerDetail> {
    await this.target(id, auth);
    await this.prisma.user.update({ where: { id }, data: { status: 'ACTIVE', suspendedReason: null } });
    return this.customer(id);
  }

  async endSessions(id: string, auth: AuthContext): Promise<{ ended: number }> {
    await this.target(id, auth);
    return { ended: await this.sessions.revokeAll(id, 'ended by staff') };
  }

  // ───────────── staff

  async staff(): Promise<StaffRow[]> {
    const rows = await this.prisma.user.findMany({ where: isStaff, include: { ...withRoles, _count: devices() }, orderBy: { createdAt: 'asc' } });
    return rows.map((u) => ({ id: u.id, name: u.name, email: u.email, roles: rolesOf(u).filter((r) => r !== 'CUSTOMER'), mfaEnabled: !!u.mfaEnabledAt, activeSessions: u._count.sessions, createdAt: u.createdAt.toISOString() }));
  }

  /** Replaces a person's staff roles. The customer role always stays, and one Super Admin must remain. */
  async setRoles(id: string, wanted: RoleKey[], auth: AuthContext): Promise<{ before: RoleKey[]; after: RoleKey[] }> {
    if (id === auth.userId) throw badRequest('SELF', 'Ask another Super Admin to change your own roles');
    const result = await this.prisma.tx(async (tx) => {
      // Serialises role changes, so two people cannot remove the last two Super Admins at once.
      const [superAdmin] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Role" WHERE "key" = 'SUPER_ADMIN' FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id }, include: withRoles });
      if (!user) throw notFound('Person');
      if (!user.emailVerifiedAt) throw conflict('NOT_VERIFIED', 'This person must verify their email address first');
      const before = rolesOf(user);
      const after: RoleKey[] = [...new Set<RoleKey>(['CUSTOMER', ...wanted])];
      if (before.includes('SUPER_ADMIN') && !after.includes('SUPER_ADMIN')) {
        const others = await tx.userRole.count({ where: { roleId: superAdmin!.id, userId: { not: id }, user: { status: 'ACTIVE' } } });
        if (!others) throw conflict('LAST_SUPER_ADMIN', 'At least one active Super Admin must remain');
      }
      const roles = await tx.role.findMany({ where: { key: { in: after } } });
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.userRole.createMany({ data: roles.map((r) => ({ userId: id, roleId: r.id, assignedById: auth.userId })) });
      return { before, after };
    });
    await this.sessions.forgetUser(id);
    return result;
  }

  /** Staff start as ordinary accounts, so nobody receives a password from someone else. */
  async promote(email: string, roles: RoleKey[], auth: AuthContext) {
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) throw new AppError(404, 'NOT_FOUND', 'No account uses that address yet. Ask them to register first.', { email: 'No account uses that address yet' });
    return { userId: user.id, ...(await this.setRoles(user.id, roles, auth)) };
  }

  // ───────────── audit

  async audit(q: z.infer<typeof auditQuery>): Promise<Page<AuditRow>> {
    const where: Prisma.AuditLogWhereInput = {
      entityType: q.entityType,
      ...(q.q && { OR: [{ action: { contains: q.q.toLowerCase() } }, { actorEmail: { contains: q.q.toLowerCase() } }, { entityId: q.q }] }),
    };
    const [rows, total] = await Promise.all([this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }), this.prisma.auditLog.count({ where })]);
    return toPage(
      rows.map((r) => ({ id: r.id, actor: r.actorEmail ?? 'System', action: r.action, entityType: r.entityType, entityId: r.entityId, data: r.data as Record<string, unknown>, ip: r.ip, createdAt: r.createdAt.toISOString() })),
      total,
      q,
    );
  }
}
