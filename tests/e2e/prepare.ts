/** Rebuilds the test database from the real migrations and seed, then adds one shopper per test file. */
import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import argon2 from 'argon2';
import { Redis } from 'ioredis';
import { createPrismaClient } from '@luxora/database';
import { env, MAIL_DIR, ROOT } from './stack.ts';
import { PASSWORD, SHOPPERS, shopperEmail } from './support/people.ts';

const target = new URL(env.DATABASE_URL!);
const name = target.pathname.slice(1);
const server = new URL(target);
server.pathname = '/postgres';
const admin = createPrismaClient(server.href);
await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
await admin.$disconnect();

const cwd = path.join(ROOT, 'prisma');
execSync('pnpm exec prisma migrate deploy', { cwd, env, stdio: 'pipe' });
execSync('pnpm exec tsx seed.ts', { cwd, env, stdio: 'pipe' });

const db = createPrismaClient(env.DATABASE_URL!);
const role = await db.role.findUniqueOrThrow({ where: { key: 'CUSTOMER' } });
const passwordHash = await argon2.hash(PASSWORD);
for (const who of SHOPPERS) await db.user.create({ data: { email: shopperEmail(who), name: 'Riya Sen', passwordHash, emailVerifiedAt: new Date(), roles: { create: { roleId: role.id } } } });
await db.$disconnect();

const redis = new Redis(env.REDIS_URL!);
await redis.flushdb();
redis.disconnect();
rmSync(MAIL_DIR, { recursive: true, force: true });
