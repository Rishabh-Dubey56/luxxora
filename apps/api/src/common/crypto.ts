import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');
export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
export const hmac = (secret: string, value: string | Buffer): string => createHmac('sha256', secret).update(value).digest('hex');

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** AES-256-GCM. Output is version.iv.tag.ciphertext in base64url. */
export function encrypt(keyBase64: string, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(keyBase64, 'base64'), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), body].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

export function decrypt(keyBase64: string, sealed: string): string {
  const [version, iv, tag, body] = sealed.split('.');
  if (version !== 'v1' || !iv || !tag || body === undefined) throw new Error('Unknown ciphertext format');
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(keyBase64, 'base64'), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
}

/** Signed, expiring value for links that need no database row (newsletter, COD confirmation). */
export function signValue(secret: string, purpose: string, value: string, expiresAt?: Date): string {
  const body = Buffer.from(JSON.stringify([value, expiresAt?.getTime() ?? 0])).toString('base64url');
  return `${body}.${hmac(secret, `${purpose}:${body}`)}`;
}

export function openValue(secret: string, purpose: string, token: string): string | null {
  const [body, sig] = token.split('.');
  if (!body || !sig || !safeEqual(sig, hmac(secret, `${purpose}:${body}`))) return null;
  const [value, exp] = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as [string, number];
  return exp && exp < Date.now() ? null : value;
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function readableCode(length: number): string {
  return Array.from(randomBytes(length), (b) => CROCKFORD[b & 31]).join('');
}
