import { Body, Controller, Get, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Prisma, SupportTicket } from '@luxora/database';
import type { Page, TicketDetail, TicketRow } from '@luxora/shared-types';
import { supportTicketSchema, ticketQuery, ticketReplySchema, type SupportTicketInput } from '@luxora/validation';
import type { z } from 'zod';
import { AuditService } from '../common/audit.service.js';
import { readableCode } from '../common/crypto.js';
import { notFound } from '../common/errors.js';
import { Auth, MaybeAuth, OptionalAuth, Permit, RateLimit, type AuthContext, type Request } from '../common/http.js';
import { pageArgs, toPage } from '../common/paging.js';
import { PrismaService } from '../common/prisma.service.js';
import { EmailService } from '../notifications/email.service.js';
import { NotificationService } from '../notifications/notification.service.js';

const toRow = (t: SupportTicket): TicketRow => ({
  id: t.id, number: t.number, subject: t.subject, topic: t.topic, name: t.name, email: t.email, orderRef: t.orderRef, status: t.status, createdAt: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString(),
});

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService, private readonly email: EmailService, private readonly notifications: NotificationService) {}

  async open(input: SupportTicketInput, auth?: AuthContext): Promise<{ number: string }> {
    const number = `T-${readableCode(8)}`;
    const { message, ...fields } = input;
    await this.prisma.tx(async (tx) => {
      const ticket = await tx.supportTicket.create({ data: { ...fields, number, userId: auth?.userId, messages: { create: { authorType: 'CUSTOMER', authorId: auth?.userId, body: message } } } });
      await this.email.enqueue(tx, { dedupeKey: `ticket:${ticket.id}`, to: input.email, template: 'ticketReceived', data: { name: input.name, number, subject: input.subject } });
      await this.notifications.notifyStaff(tx, 'support:write', { type: 'support', title: `New request: ${input.subject}`, body: `${input.name}, ${input.topic}`, link: `/admin/support/${ticket.id}` });
    });
    this.email.kick();
    return { number };
  }

  async list(q: z.infer<typeof ticketQuery>): Promise<Page<TicketRow>> {
    const where: Prisma.SupportTicketWhereInput = {
      status: q.status,
      ...(q.q && { OR: [{ number: { contains: q.q.toUpperCase() } }, { email: { contains: q.q.toLowerCase() } }, { subject: { contains: q.q, mode: 'insensitive' } }] }),
    };
    const [rows, total] = await Promise.all([this.prisma.supportTicket.findMany({ where, orderBy: { updatedAt: 'desc' }, ...pageArgs(q) }), this.prisma.supportTicket.count({ where })]);
    return toPage(rows.map(toRow), total, q);
  }

  async detail(id: string): Promise<TicketDetail> {
    const t = await this.prisma.supportTicket.findUnique({ where: { id }, include: { messages: { orderBy: { createdAt: 'asc' } } } });
    if (!t) throw notFound('Request');
    return { ...toRow(t), messages: t.messages.map((m) => ({ id: m.id, author: m.authorType === 'STAFF' ? 'STAFF' : 'CUSTOMER', body: m.body, createdAt: m.createdAt.toISOString() })) };
  }

  /** The answer goes to the customer's inbox and stays on the request. */
  async reply(id: string, input: z.infer<typeof ticketReplySchema>, staffId: string): Promise<TicketDetail> {
    await this.prisma.tx(async (tx) => {
      const t = await tx.supportTicket.findUnique({ where: { id } });
      if (!t) throw notFound('Request');
      const message = await tx.supportMessage.create({ data: { ticketId: id, authorType: 'STAFF', authorId: staffId, body: input.body } });
      await tx.supportTicket.update({ where: { id }, data: { status: input.resolve ? 'RESOLVED' : 'ANSWERED' } });
      await this.email.enqueue(tx, { dedupeKey: `ticket-reply:${message.id}`, to: t.email, template: 'ticketReply', data: { name: t.name, number: t.number, subject: t.subject, body: input.body } });
      if (t.userId) await this.notifications.notify(tx, t.userId, { type: 'support', title: `We answered ${t.number}`, body: 'The reply is in your inbox.' });
    });
    this.email.kick();
    return this.detail(id);
  }

  async setResolved(id: string, resolved: boolean): Promise<TicketDetail> {
    const done = await this.prisma.supportTicket.updateMany({ where: { id }, data: { status: resolved ? 'RESOLVED' : 'OPEN' } });
    if (!done.count) throw notFound('Request');
    return this.detail(id);
  }
}

@ApiTags('Support')
@Controller()
export class SupportController {
  constructor(private readonly support: SupportService, private readonly audit: AuditService) {}

  @OptionalAuth()
  @RateLimit({ name: 'ticket', limit: 6, windowSeconds: 3600 })
  @Post('support/tickets')
  open(@Body({ schema: supportTicketSchema }) body: SupportTicketInput, @MaybeAuth() auth?: AuthContext) {
    return this.support.open(body, auth);
  }

  @Permit(['support:write'])
  @Get('admin/tickets')
  list(@Query({ schema: ticketQuery }) q: z.infer<typeof ticketQuery>) {
    return this.support.list(q);
  }

  @Permit(['support:write'])
  @Get('admin/tickets/:id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.support.detail(id);
  }

  @Permit(['support:write'])
  @HttpCode(200)
  @Post('admin/tickets/:id/reply')
  async reply(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: ticketReplySchema }) body: z.infer<typeof ticketReplySchema>, @Auth() auth: AuthContext, @Req() req: Request) {
    const ticket = await this.support.reply(id, body, auth.userId);
    await this.audit.record(req, { action: 'ticket.reply', entityType: 'SupportTicket', entityId: id, data: { number: ticket.number } });
    return ticket;
  }

  @Permit(['support:write'])
  @HttpCode(200)
  @Post('admin/tickets/:id/resolve')
  resolve(@Param('id', ParseUUIDPipe) id: string) {
    return this.support.setResolved(id, true);
  }

  @Permit(['support:write'])
  @HttpCode(200)
  @Post('admin/tickets/:id/reopen')
  reopen(@Param('id', ParseUUIDPipe) id: string) {
    return this.support.setResolved(id, false);
  }
}

@Module({ controllers: [SupportController], providers: [SupportService] })
export class SupportModule {}
