import './env.js';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { createPrismaClient } from '@luxora/database';
import { Redis } from 'ioredis';

/** Brings the test database to the current schema through the real migrations, then empties it. */
export default async function setup() {
  const cwd = path.resolve(import.meta.dirname, '../../../prisma');
  const env = { ...process.env, SEED_CATALOG: 'false' };
  execSync('pnpm exec prisma migrate deploy', { cwd, env, stdio: 'pipe' });
  const db = createPrismaClient(process.env.DATABASE_URL!);
  const tables = await db.$queryRaw<{ name: string }[]>`SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => t.name).join(', ')} CASCADE`);
  await db.$disconnect();
  // Roles, delivery options and homepage sections come from the same seed the real store uses.
  execSync('pnpm exec tsx seed.ts', { cwd, env, stdio: 'pipe' });
  const redis = new Redis(process.env.REDIS_URL!);
  await redis.flushdb();
  redis.disconnect();
}
