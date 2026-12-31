import { createHmac, randomBytes } from 'node:crypto';
import { BRAND } from '@luxora/shared-types';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30;

export function newTotpSecret(): string {
  let bits = '';
  for (const b of randomBytes(20)) bits += b.toString(2).padStart(8, '0');
  return (bits.match(/.{5}/g) ?? []).map((x) => B32[parseInt(x, 2)]).join('');
}

function decode32(secret: string): Buffer {
  let bits = '';
  for (const ch of secret.replace(/=+$/, '').toUpperCase()) bits += B32.indexOf(ch).toString(2).padStart(5, '0');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((x) => parseInt(x, 2)));
}

/** RFC 6238 with SHA-1, 6 digits and 30-second steps, which every authenticator app supports. */
export function totpAt(secret: string, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', decode32(secret)).update(msg).digest();
  const offset = mac[mac.length - 1]! & 0xf;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** Returns the matched time step, allowing one step of clock drift, or null. */
export function matchTotp(secret: string, code: string, now = Date.now()): number | null {
  const current = Math.floor(now / 1000 / STEP);
  for (const step of [current, current - 1, current + 1]) if (totpAt(secret, step) === code) return step;
  return null;
}

export const otpauthUrl = (secret: string, email: string): string =>
  `otpauth://totp/${BRAND.name}:${encodeURIComponent(email)}?secret=${secret}&issuer=${BRAND.name}&algorithm=SHA1&digits=6&period=30`;
