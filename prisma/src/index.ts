import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client.js';

export * from './generated/client.js';
export * from './generated/enums.js';

export const pgAdapter = (connectionString: string, max = 10): PrismaPg => new PrismaPg({ connectionString, max });

/** For scripts. The API builds its own client from the same adapter. */
export const createPrismaClient = (connectionString: string, max?: number): PrismaClient => new PrismaClient({ adapter: pgAdapter(connectionString, max) });
