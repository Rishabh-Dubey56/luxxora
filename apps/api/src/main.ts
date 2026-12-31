import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import type { Logger } from 'pino';
import { AppModule } from './app.module.js';
import { configureApp } from './app.js';
import { LOGGER, NestPinoLogger } from './common/logger.js';
import { ENV, type Env } from './config/env.js';
import { buildOpenApi } from './docs/document.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true, bufferLogs: true });
  const env = app.get<Env>(ENV);
  const logger = app.get<Logger>(LOGGER);
  app.useLogger(new NestPinoLogger(logger));
  configureApp(app);
  if (env.swagger) SwaggerModule.setup('api/docs', app, buildOpenApi(app), { jsonDocumentUrl: 'api/docs/openapi.json' });
  await app.listen(env.PORT, '0.0.0.0');
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'api listening');
}

bootstrap().catch((err: unknown) => {
  // eslint-disable-next-line no-console -- the logger may be what failed to start
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
