import { Inject, Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import type { Logger } from 'pino';
import { LOGGER } from '../common/logger.js';
import { PrismaService } from '../common/prisma.service.js';
import { RedisService } from '../common/redis.service.js';
import { ENV, type Env } from '../config/env.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { EmailService } from '../notifications/email.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { RefundsService } from '../payments/refunds.service.js';

interface Job {
  name: string;
  everyMs: number;
  run: () => Promise<unknown>;
}
const ago = (days: number) => new Date(Date.now() - days * 86_400_000);

/**
 * Background work on plain timers. A Redis lock lets only one API instance run each job at a time, and
 * every job is safe to repeat, so a crash halfway through costs nothing but a retry.
 */
@Injectable()
export class JobsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly running = new Set<Promise<unknown>>();
  readonly jobs: Job[];

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(LOGGER) private readonly logger: Logger,
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly inventory: InventoryService,
  ) {
    this.jobs = [
      { name: 'email', everyMs: 5_000, run: () => this.email.drain() },
      { name: 'expire-orders', everyMs: 60_000, run: () => this.orders.expireStale() },
      { name: 'payment-retries', everyMs: 60_000, run: () => this.retryPayments() },
      { name: 'offer-prices', everyMs: 60_000, run: () => this.refreshOffers() },
      { name: 'cleanup', everyMs: 3_600_000, run: () => this.cleanup() },
    ];
  }

  onApplicationBootstrap() {
    if (!this.env.JOBS_ENABLED) return;
    for (const job of this.jobs) this.timers.push(setInterval(() => this.start(job), job.everyMs));
  }

  private start(job: Job) {
    const work = this.redis
      .withLock(`job:${job.name}`, Math.max(job.everyMs * 2, 120_000), async () => void (await job.run()))
      .catch((err: unknown) => this.logger.error({ err, job: job.name }, 'job failed'))
      .finally(() => this.running.delete(work));
    this.running.add(work);
  }

  private async retryPayments() {
    await this.payments.retryWebhooks();
    await this.refunds.retryPending();
  }

  /** Timed offers begin and end on the clock, so listing prices are brought up to date every minute. */
  async refreshOffers() {
    const changed = await this.prisma.tx((tx) => this.inventory.refreshListing(tx));
    if (changed) await Promise.all([this.redis.bump('catalog'), this.redis.bump('content')]);
  }

  /** Drops data that no longer serves a purpose. */
  async cleanup() {
    const now = new Date();
    await this.prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: now } } });
    await this.prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lt: ago(30) } }, { revokedAt: { lt: ago(30) } }] } });
    await this.prisma.authToken.deleteMany({ where: { expiresAt: { lt: ago(7) } } });
    await this.prisma.cart.deleteMany({ where: { guestTokenHash: { not: null }, updatedAt: { lt: ago(60) } } });
    await this.prisma.wishlist.deleteMany({ where: { guestTokenHash: { not: null }, updatedAt: { lt: ago(60) } } });
    await this.prisma.newsletterSubscriber.deleteMany({ where: { status: 'PENDING', createdAt: { lt: ago(30) } } });
    await this.prisma.emailMessage.deleteMany({ where: { status: 'SENT', sentAt: { lt: ago(90) } } });
    await this.prisma.notification.deleteMany({ where: { createdAt: { lt: ago(180) } } });
    await this.prisma.paymentWebhookEvent.deleteMany({ where: { status: { in: ['PROCESSED', 'IGNORED'] }, receivedAt: { lt: ago(180) } } });
  }

  async onApplicationShutdown() {
    this.timers.forEach(clearInterval);
    await Promise.allSettled(this.running);
  }
}
