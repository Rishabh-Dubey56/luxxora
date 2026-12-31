import { Injectable } from '@nestjs/common';
import type { Address, Session } from '@luxora/database';
import type { AddressDto, SessionInfo } from '@luxora/shared-types';
import type { AddressInput, PreferencesInput, ProfileInput, ShippingAddressInput } from '@luxora/validation';
import { SessionService } from '../auth/session.service.js';
import { badRequest, notFound } from '../common/errors.js';
import type { AuthContext } from '../common/http.js';
import { PrismaService, type Db } from '../common/prisma.service.js';

const MAX_ADDRESSES = 20;

export const toAddress = (a: Address): AddressDto => ({
  id: a.id, label: a.label, fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2, landmark: a.landmark,
  city: a.city, state: a.state, postalCode: a.postalCode, country: a.country, isDefault: a.isDefault,
});

/** "Chrome on Windows" is enough for a person to recognise a device. */
function describeDevice(ua: string | null): string {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'unknown system';
  return `${browser} on ${os}`;
}

const toSession = (s: Session, current: string): SessionInfo => ({
  id: s.id, device: describeDevice(s.userAgent), ip: s.ip, createdAt: s.createdAt.toISOString(), lastUsedAt: s.lastUsedAt.toISOString(), current: s.id === current,
});

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService, private readonly sessions: SessionService) {}

  async updateProfile(userId: string, input: ProfileInput): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { name: input.name, phone: input.phone ?? null } });
  }

  /** Turning marketing on or off here also moves the newsletter subscription. */
  async updatePreferences(userId: string, input: PreferencesInput): Promise<void> {
    await this.prisma.tx(async (tx) => {
      const user = await tx.user.update({ where: { id: userId }, data: input });
      if (input.emailMarketing === undefined || !user.emailVerifiedAt) return;
      const now = new Date();
      const state = input.emailMarketing ? ({ status: 'SUBSCRIBED', confirmedAt: now, unsubscribedAt: null } as const) : ({ status: 'UNSUBSCRIBED', unsubscribedAt: now } as const);
      if (input.emailMarketing) await tx.newsletterSubscriber.upsert({ where: { email: user.email }, create: { email: user.email, source: 'account', ...state }, update: state });
      else await tx.newsletterSubscriber.updateMany({ where: { email: user.email }, data: state });
    });
  }

  // ───────────── addresses

  async addresses(userId: string): Promise<AddressDto[]> {
    return (await this.prisma.address.findMany({ where: { userId }, orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }] })).map(toAddress);
  }

  async addAddress(userId: string, input: AddressInput, db?: Db): Promise<AddressDto> {
    const run = async (tx: Db) => {
      const count = await tx.address.count({ where: { userId } });
      if (count >= MAX_ADDRESSES) throw badRequest('ADDRESS_LIMIT', `You can save up to ${MAX_ADDRESSES} addresses`);
      const isDefault = input.isDefault || count === 0;
      if (isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
      return toAddress(await tx.address.create({ data: { ...input, line2: input.line2 || null, landmark: input.landmark || null, isDefault, userId } }));
    };
    return db ? run(db) : this.prisma.tx(run);
  }

  async updateAddress(userId: string, id: string, input: AddressInput): Promise<AddressDto> {
    return this.prisma.tx(async (tx) => {
      const before = await tx.address.findFirst({ where: { id, userId } });
      if (!before) throw notFound('Address');
      if (input.isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
      return toAddress(await tx.address.update({ where: { id }, data: { ...input, line2: input.line2 || null, landmark: input.landmark || null, isDefault: input.isDefault || before.isDefault } }));
    });
  }

  async removeAddress(userId: string, id: string): Promise<void> {
    await this.prisma.tx(async (tx) => {
      const address = await tx.address.findFirst({ where: { id, userId } });
      if (!address) throw notFound('Address');
      await tx.address.delete({ where: { id } });
      const next = address.isDefault ? await tx.address.findFirst({ where: { userId }, orderBy: { updatedAt: 'desc' } }) : null;
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    });
  }

  /** Saves the address typed at checkout unless the same one is already there or the book is full. */
  async saveCheckoutAddress(tx: Db, userId: string, a: ShippingAddressInput): Promise<void> {
    const known = await tx.address.findMany({ where: { userId }, select: { line1: true, postalCode: true } });
    const same = known.some((k) => k.line1.toLowerCase() === a.line1.toLowerCase() && k.postalCode === a.postalCode);
    if (!same && known.length < MAX_ADDRESSES) await this.addAddress(userId, { ...a, label: known.length ? 'Other' : 'Home', isDefault: false }, tx);
  }

  // ───────────── devices

  async listSessions(auth: AuthContext): Promise<SessionInfo[]> {
    const rows = await this.prisma.session.findMany({ where: { userId: auth.userId, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { lastUsedAt: 'desc' }, take: 50 });
    return rows.map((s) => toSession(s, auth.sessionId));
  }

  async endSession(auth: AuthContext, id: string): Promise<void> {
    if (!(await this.prisma.session.findFirst({ where: { id, userId: auth.userId, revokedAt: null } }))) throw notFound('Session');
    await this.sessions.revoke([id], 'signed out remotely');
  }
}
