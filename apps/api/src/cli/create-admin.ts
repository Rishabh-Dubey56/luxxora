import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { createPrismaClient } from '@luxora/database';
import { PERMISSIONS, ROLE_DEFINITIONS, type RoleKey } from '@luxora/shared-types';
import { hashPassword } from '../auth/auth.service.js';
import { loadEnv } from '../config/env.js';
import { email as emailSchema, password as passwordSchema } from '@luxora/validation';

/**
 * Creates or promotes the first Super Admin:  pnpm admin:create you@example.com "Your Name"
 * The password is typed at the prompt (or read from ADMIN_PASSWORD), never passed as an argument, so it
 * does not end up in shell history or the process list.
 */
const [rawEmail, name = 'Store Owner'] = process.argv.slice(2);
if (!rawEmail) {
  console.error('Usage: pnpm admin:create <email> [name]');
  process.exit(1);
}
const email = emailSchema.parse(rawEmail);
const db = createPrismaClient(loadEnv().DATABASE_URL);

async function askPassword(): Promise<string> {
  if (process.env.ADMIN_PASSWORD) return passwordSchema.parse(process.env.ADMIN_PASSWORD);
  const rl = createInterface({ input: stdin, output: stdout });
  stdout.write('Choose a password (at least 10 characters with a letter and a number): ');
  // Typed characters are not echoed.
  (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = () => undefined;
  const value = await rl.question('');
  rl.close();
  stdout.write('\n');
  return passwordSchema.parse(value);
}

try {
  for (const key of Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[])
    await db.permission.upsert({ where: { key }, create: { key, description: PERMISSIONS[key] }, update: {} });
  for (const key of ['CUSTOMER', 'SUPER_ADMIN'] satisfies RoleKey[]) {
    const def = ROLE_DEFINITIONS[key];
    await db.role.upsert({
      where: { key },
      create: { key, name: def.name, description: def.description, permissions: { create: def.permissions.map((p) => ({ permission: { connect: { key: p } } })) } },
      update: {},
    });
  }
  const roles = await db.role.findMany({ where: { key: { in: ['CUSTOMER', 'SUPER_ADMIN'] } } });
  const existing = await db.user.findUnique({ where: { email } });
  const user = existing ?? (await db.user.create({ data: { email, name, passwordHash: await hashPassword(await askPassword()), emailVerifiedAt: new Date() } }));
  if (existing && !existing.emailVerifiedAt) await db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
  await db.userRole.createMany({ data: roles.map((r) => ({ userId: user.id, roleId: r.id })), skipDuplicates: true });
  await db.auditLog.create({ data: { actorEmail: 'command line', action: 'staff.bootstrap', entityType: 'User', entityId: user.id, data: { email } } });
  console.log(`${email} is now a Super Admin${existing ? ' (existing password kept)' : ''}. Sign in and turn on two-step sign-in.`);
} finally {
  await db.$disconnect();
}
