/** Writes .env from .env.example with fresh random secrets. An existing .env is never touched. */
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '../..');
const secret = (bytes: number) => randomBytes(bytes).toString('base64');
const values: Record<string, string> = {
  JWT_ACCESS_SECRET: secret(48),
  CSRF_SECRET: secret(48),
  DATA_ENCRYPTION_KEY: secret(32),
  RAZORPAY_KEY_SECRET: `sandbox_${randomBytes(18).toString('hex')}`,
  RAZORPAY_WEBHOOK_SECRET: `sandbox_${randomBytes(18).toString('hex')}`,
};
const text = readFileSync(path.join(root, '.env.example'), 'utf8').replace(/^(\w+)=.*$/gm, (line, name: string) => (name in values ? `${name}=${values[name]}` : line));
try {
  // "wx" fails when the file exists; 0600 keeps it readable by you alone.
  writeFileSync(path.join(root, '.env'), text, { flag: 'wx', mode: 0o600 });
  console.log('Wrote .env with fresh secrets.');
} catch (err) {
  if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
  console.log('.env already exists, so it was left as it is.');
}
