import path from 'node:path';
import { defineConfig } from 'prisma/config';

// Load the repository .env for local use; real environments set the variables themselves.
try {
  process.loadEnvFile(path.join(import.meta.dirname, '..', '.env'));
} catch {
  // no .env file: rely on the process environment
}

export default defineConfig({
  schema: 'schema.prisma',
  migrations: { path: 'migrations' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
