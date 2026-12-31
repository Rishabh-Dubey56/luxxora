import { Global, Module } from '@nestjs/common';
import { ENV, loadEnv, type Env } from '../config/env.js';
import { AuditService } from './audit.service.js';
import { createLogger, LOGGER } from './logger.js';
import { PrismaService } from './prisma.service.js';
import { RedisService } from './redis.service.js';

/** Configuration, logging, PostgreSQL and Redis, available everywhere. */
@Global()
@Module({
  providers: [
    { provide: ENV, useFactory: loadEnv },
    { provide: LOGGER, inject: [ENV], useFactory: (env: Env) => createLogger(env) },
    PrismaService,
    RedisService,
    AuditService,
  ],
  exports: [ENV, LOGGER, PrismaService, RedisService, AuditService],
})
export class CoreModule {}
