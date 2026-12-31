import 'reflect-metadata';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../app.module.js';
import { configureApp } from '../app.js';
import { buildOpenApi } from '../docs/document.js';

/** Writes docs/openapi.json and docs/endpoints.md from the running code:  pnpm --filter @luxora/api openapi */
const dir = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '../../../../docs'));
// Reading the routes contacts nothing, so placeholder settings do and no .env is needed.
Object.assign(process.env, {
  NODE_ENV: 'test', LOG_LEVEL: 'silent', JOBS_ENABLED: 'false', DATABASE_URL: 'postgresql://localhost/none', REDIS_URL: 'redis://localhost:1',
  JWT_ACCESS_SECRET: 'x'.repeat(32), CSRF_SECRET: 'y'.repeat(32), DATA_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'),
});
const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false, rawBody: true });
configureApp(app);
const document = buildOpenApi(app);

interface Row { method: string; path: string; access: string; summary: string }
const groups = new Map<string, Row[]>();
for (const [route, operations] of Object.entries(document.paths))
  for (const [method, operation] of Object.entries(operations as Record<string, { tags?: string[]; summary?: string; 'x-access'?: string }>)) {
    const tag = operation.tags?.[0] ?? 'Other';
    groups.set(tag, [...(groups.get(tag) ?? []), { method: method.toUpperCase(), path: route.replace('/api/v1', ''), access: operation['x-access'] ?? '', summary: operation.summary ?? '' }]);
  }
const count = [...groups.values()].reduce((n, rows) => n + rows.length, 0);
const markdown = [
  '# API endpoints',
  '',
  `Generated from the code by \`pnpm --filter @luxora/api openapi\`. Do not edit by hand. ${count} operations, all under \`/api/v1\`.`,
  '',
  '"Access" names the permission staff need. "confirmed" means the password or code was entered again in the last few minutes.',
  'Request and response rules are in [api.md](api.md). Bodies and parameters are in [openapi.json](openapi.json), or at `/api/docs` on a development server.',
  ...[...groups].flatMap(([tag, rows]) => ['', `## ${tag}`, '', '| Method | Path | Access | What it does |', '|---|---|---|---|', ...rows.map((r) => `| ${r.method} | \`${r.path}\` | ${r.access} | ${r.summary} |`)]),
  '',
].join('\n');

await mkdir(dir, { recursive: true });
await writeFile(path.join(dir, 'openapi.json'), `${JSON.stringify(document, null, 2)}\n`);
await writeFile(path.join(dir, 'endpoints.md'), markdown);
await app.close();
console.log(`Wrote ${count} operations to ${dir}`);
