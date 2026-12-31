import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { pgAdapter, PrismaClient, type Prisma } from '@luxora/database';
import { ENV, type Env } from '../config/env.js';

/** Works with either the shared client or an open transaction. */
export type Db = Prisma.TransactionClient;

@Injectable()
export class PrismaService extends PrismaClient implements OnApplicationShutdown {
  constructor(@Inject(ENV) env: Env) {
    super({ adapter: pgAdapter(env.DATABASE_URL, env.DATABASE_POOL_MAX) });
  }

  /** Read-committed transaction with room for a slow row lock. */
  tx<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    return this.$transaction(fn, { maxWait: 10_000, timeout: 20_000 });
  }

  async onApplicationShutdown() {
    await this.$disconnect();
  }
}
