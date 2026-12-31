import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { EmailMessage } from '@luxora/database';
import nodemailer, { type Transporter } from 'nodemailer';
import type { Logger } from 'pino';
import { decrypt, encrypt } from '../common/crypto.js';
import { LOGGER } from '../common/logger.js';
import { businessEvents } from '../common/metrics.js';
import { PrismaService, type Db } from '../common/prisma.service.js';
import { ENV, type Env } from '../config/env.js';
import { render, type Rendered, type TemplateName, type Templates } from './templates.js';

interface Message<K extends TemplateName = TemplateName> {
  to: string;
  template: K;
  data: Templates[K];
  /** Same key, same email: a second enqueue is ignored. */
  dedupeKey?: string;
}

const MAX_ATTEMPTS = 6;

/**
 * Transactional outbox. `enqueue` writes a row inside the caller's transaction, so an email exists
 * exactly when the change it announces was committed. A worker claims rows with SKIP LOCKED.
 */
@Injectable()
export class EmailService {
  private readonly smtp: Transporter | null;
  private running: Promise<number> | null = null;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(LOGGER) private readonly logger: Logger,
    private readonly prisma: PrismaService,
  ) {
    this.smtp = env.MAIL_DRIVER === 'smtp' ? nodemailer.createTransport(env.SMTP_URL) : null;
  }

  async enqueue<K extends TemplateName>(db: Db, m: Message<K>): Promise<void> {
    await db.emailMessage.createMany({
      data: [{ dedupeKey: m.dedupeKey ?? randomUUID(), to: m.to, template: m.template, payloadEnc: encrypt(this.env.DATA_ENCRYPTION_KEY, JSON.stringify(m.data)) }],
      skipDuplicates: true,
    });
  }

  /** For mail that is not tied to a transaction. */
  async send<K extends TemplateName>(m: Message<K>): Promise<void> {
    await this.enqueue(this.prisma, m);
    this.kick();
  }

  /** Starts delivery soon without making the caller wait. The scheduler picks up anything missed. */
  kick(): void {
    if (this.env.JOBS_ENABLED) setImmediate(() => void this.drain().catch((err: unknown) => this.logger.error({ err }, 'email drain failed')));
  }

  /** Sends everything due. Safe to call from several instances. */
  drain(): Promise<number> {
    this.running ??= this.work().finally(() => (this.running = null));
    return this.running;
  }

  private async work(): Promise<number> {
    let sent = 0;
    for (;;) {
      const batch = await this.prisma.$queryRaw<EmailMessage[]>`
        UPDATE "EmailMessage" SET "status" = 'SENDING', "attempts" = "attempts" + 1,
          "nextAttemptAt" = timezone('utc', now()) + interval '2 minutes', "updatedAt" = timezone('utc', now())
        WHERE "id" IN (
          SELECT "id" FROM "EmailMessage"
          WHERE "status" IN ('PENDING', 'SENDING') AND "nextAttemptAt" <= timezone('utc', now())
          ORDER BY "createdAt" LIMIT 10 FOR UPDATE SKIP LOCKED)
        RETURNING *`;
      if (!batch.length) return sent;
      for (const row of batch) if (await this.deliver(row)) sent++;
    }
  }

  private async deliver(row: EmailMessage): Promise<boolean> {
    try {
      if (!row.payloadEnc) throw new Error('payload missing');
      const data = JSON.parse(decrypt(this.env.DATA_ENCRYPTION_KEY, row.payloadEnc)) as never;
      const providerId = await this.transport(row, render(row.template as TemplateName, data, this.env.WEB_URL));
      await this.prisma.emailMessage.update({ where: { id: row.id }, data: { status: 'SENT', sentAt: new Date(), providerId, payloadEnc: null, lastError: null } });
      businessEvents.inc({ event: 'email_sent' });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message.slice(0, 300) : 'unknown';
      const dead = row.attempts >= MAX_ATTEMPTS;
      this.logger.warn({ emailId: row.id, template: row.template, attempts: row.attempts, message }, 'email delivery failed');
      await this.prisma.emailMessage.update({
        where: { id: row.id },
        data: { status: dead ? 'FAILED' : 'PENDING', lastError: message, nextAttemptAt: new Date(Date.now() + 2 ** row.attempts * 30_000) },
      });
      businessEvents.inc({ event: 'email_failed' });
      return false;
    }
  }

  private async transport(row: EmailMessage, mail: Rendered): Promise<string | null> {
    if (this.smtp) {
      const info = (await this.smtp.sendMail({ from: this.env.MAIL_FROM, to: row.to, ...mail, messageId: `<${row.id}@luxora>` })) as { messageId?: string };
      return info.messageId ?? null;
    }
    if (this.env.MAIL_DRIVER === 'resend') {
      const response = await fetch(`${this.env.RESEND_API_URL}/emails`, {
        method: 'POST',
        headers: { authorization: `Bearer ${this.env.RESEND_API_KEY}`, 'content-type': 'application/json', 'idempotency-key': row.id },
        body: JSON.stringify({ from: this.env.MAIL_FROM, to: [row.to], ...mail }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`Resend answered ${response.status}`);
      return ((await response.json()) as { id?: string }).id ?? null;
    }
    // Development: write the message to disk so links can be opened without a mail server.
    const dir = path.resolve(this.env.MAIL_FILE_DIR);
    await mkdir(dir, { recursive: true });
    const base = path.join(dir, `${Date.now()}-${row.template}-${row.to.replace(/[^\w.@+-]/g, '_')}`);
    await writeFile(`${base}.html`, mail.html);
    await writeFile(`${base}.txt`, `To: ${row.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`);
    this.logger.info({ to: row.to, subject: mail.subject, file: `${base}.html` }, 'email written to disk');
    return null;
  }
}
