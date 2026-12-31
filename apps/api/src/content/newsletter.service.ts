import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@luxora/database';
import type { Page, SubscriberRow } from '@luxora/shared-types';
import type { subscriberQuery } from '@luxora/validation';
import type { z } from 'zod';
import { openValue, signValue } from '../common/crypto.js';
import { badRequest } from '../common/errors.js';
import { pageArgs, toPage } from '../common/paging.js';
import { PrismaService } from '../common/prisma.service.js';
import { ENV, type Env } from '../config/env.js';
import { EmailService } from '../notifications/email.service.js';

const CONFIRM = 'newsletter-confirm';
const LEAVE = 'newsletter-leave';

/** Double opt-in: nobody is subscribed until they open the link sent to their own inbox. */
@Injectable()
export class NewsletterService {
  constructor(@Inject(ENV) private readonly env: Env, private readonly prisma: PrismaService, private readonly email: EmailService) {}

  async subscribe(address: string): Promise<void> {
    const row = await this.prisma.newsletterSubscriber.upsert({ where: { email: address }, create: { email: address }, update: {} });
    if (row.status === 'SUBSCRIBED') return;
    const token = signValue(this.env.CSRF_SECRET, CONFIRM, address, new Date(Date.now() + 7 * 86_400_000));
    const hour = Math.floor(Date.now() / 3_600_000);
    await this.email.send({ to: address, template: 'newsletterConfirm', dedupeKey: `newsletter:${address}:${hour}`, data: { url: `${this.env.WEB_URL}/newsletter/confirm?token=${encodeURIComponent(token)}` } });
  }

  async confirm(token: string): Promise<{ unsubscribeToken: string }> {
    const address = openValue(this.env.CSRF_SECRET, CONFIRM, token);
    if (!address) throw badRequest('LINK_EXPIRED', 'This link has expired. Subscribe again to get a new one.');
    const state = { status: 'SUBSCRIBED', confirmedAt: new Date(), unsubscribedAt: null } as const;
    await this.prisma.newsletterSubscriber.upsert({ where: { email: address }, create: { email: address, ...state }, update: state });
    await this.prisma.user.updateMany({ where: { email: address }, data: { emailMarketing: true } });
    return { unsubscribeToken: this.leaveToken(address) };
  }

  leaveToken(address: string): string {
    return signValue(this.env.CSRF_SECRET, LEAVE, address);
  }

  async leave(token: string): Promise<void> {
    const address = openValue(this.env.CSRF_SECRET, LEAVE, token);
    if (!address) throw badRequest('LINK_INVALID', 'This link is not valid');
    await this.prisma.newsletterSubscriber.updateMany({ where: { email: address }, data: { status: 'UNSUBSCRIBED', unsubscribedAt: new Date() } });
    await this.prisma.user.updateMany({ where: { email: address }, data: { emailMarketing: false } });
  }

  async list(q: z.infer<typeof subscriberQuery>): Promise<Page<SubscriberRow>> {
    const where: Prisma.NewsletterSubscriberWhereInput = { status: q.status, ...(q.q && { email: { contains: q.q.toLowerCase() } }) };
    const [rows, total] = await Promise.all([
      this.prisma.newsletterSubscriber.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.newsletterSubscriber.count({ where }),
    ]);
    return toPage(rows.map((r) => ({ id: r.id, email: r.email, status: r.status, source: r.source, createdAt: r.createdAt.toISOString() })), total, q);
  }

  /** Confirmed addresses with a personal unsubscribe link, ready for a mailing tool. */
  async exportCsv(): Promise<string> {
    const rows = await this.prisma.newsletterSubscriber.findMany({ where: { status: 'SUBSCRIBED' }, orderBy: { confirmedAt: 'asc' } });
    // A leading apostrophe stops spreadsheets from running a cell that starts like a formula.
    const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
    const body = rows.map((r) => [r.email, r.confirmedAt?.toISOString() ?? '', `${this.env.WEB_URL}/newsletter/unsubscribe?token=${encodeURIComponent(this.leaveToken(r.email))}`].map(cell).join(','));
    return ['email,confirmed_at,unsubscribe_url', ...body].join('\r\n');
  }
}
