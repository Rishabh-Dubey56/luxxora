/**
 * The outside services: Google sign-in, email over SMTP and Resend, and S3 storage. Each one talks to a small
 * stand-in that checks what the real service checks, because real accounts are not available to tests.
 */
import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import type { Logger } from 'pino';
import sharp from 'sharp';
import { SMTPServer } from 'smtp-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { totpAt } from '../src/auth/totp.js';
import { LOGGER } from '../src/common/logger.js';
import { ENV, type Env } from '../src/config/env.js';
import { MediaService } from '../src/media/media.service.js';
import { S3Storage } from '../src/media/storage.js';
import { EmailService } from '../src/notifications/email.service.js';
import { tokenIn, World, type Client } from './helpers.js';

const CLIENT_ID = 'client.apps.googleusercontent.com';
const CLIENT_SECRET = 'google-secret-for-tests';
const REDIRECT = 'http://shop.test/api/v1/auth/google/callback';

const read = async (req: IncomingMessage) => {
  const parts: Buffer[] = [];
  for await (const part of req) parts.push(part as Buffer);
  return Buffer.concat(parts);
};
type Handler = (req: IncomingMessage, body: Buffer) => { status?: number; json?: unknown };
/** An HTTP server on a free port. */
async function listen(handler: Handler) {
  const server = createServer((req, res) => {
    void read(req).then((body) => {
      const { status = 200, json } = handler(req, body);
      res.writeHead(status, { 'content-type': 'application/json' }).end(json === undefined ? '' : JSON.stringify(json));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((done) => server.close(done)) };
}

/** Issues one-time codes, checks the PKCE verifier on exchange and signs ID tokens with its own key. */
async function fakeGoogle() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const codes = new Map<string, { challenge: string; token: string }>();
  const { url, close } = await listen((req, body) => {
    if (req.url === '/certs') return { json: { keys: [jwk] } };
    const form = new URLSearchParams(body.toString());
    const grant = codes.get(form.get('code') ?? '');
    codes.delete(form.get('code') ?? '');
    const ok =
      grant && form.get('client_id') === CLIENT_ID && form.get('client_secret') === CLIENT_SECRET && form.get('redirect_uri') === REDIRECT &&
      createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') === grant.challenge;
    return ok ? { json: { id_token: grant.token } } : { status: 400, json: { error: 'invalid_grant' } };
  });
  /** What happens after the person picks an account: Google sends the browser back with a code. */
  const approve = async (location: string, claims: JWTPayload) => {
    const asked = new URL(location).searchParams;
    const token = await new SignJWT({ email_verified: true, nonce: asked.get('nonce')!, ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer('https://accounts.google.com').setAudience(CLIENT_ID).setIssuedAt().setExpirationTime('5m').sign(privateKey);
    const code = randomUUID();
    codes.set(code, { challenge: asked.get('code_challenge')!, token });
    return { code, state: asked.get('state')! };
  };
  return { url, close, approve };
}

let w: World;
let google: Awaited<ReturnType<typeof fakeGoogle>>;
beforeAll(async () => {
  google = await fakeGoogle();
  w = await World.boot({ GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: CLIENT_SECRET, GOOGLE_TOKEN_URL: `${google.url}/token`, GOOGLE_JWKS_URL: `${google.url}/certs` });
});
afterAll(async () => {
  await w.close();
  await google.close();
});

describe('Google sign-in', () => {
  const start = async (c: Client, next?: string) => (await c.get(`/auth/google/start${next ? `?next=${encodeURIComponent(next)}` : ''}`)).headers.get('location')!;
  const back = async (c: Client, q: { code: string; state: string }) => (await c.get(`/auth/google/callback?code=${q.code}&state=${q.state}`)).headers.get('location')!;
  const person = () => ({ sub: randomUUID(), email: `g-${randomUUID().slice(0, 8)}@example.com`, name: 'Meera Nair' });

  it('sends the browser to Google with PKCE, state and a nonce', async () => {
    const asked = new URL(await start(w.guest()));
    expect(asked.origin + asked.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(asked.searchParams)).toMatchObject({ client_id: CLIENT_ID, redirect_uri: REDIRECT, response_type: 'code', code_challenge_method: 'S256', scope: 'openid email profile' });
    expect(asked.searchParams.get('state')).toHaveLength(22);
    expect(asked.toString()).not.toContain(CLIENT_SECRET);
    expect((await w.guest().get('/content/config')).body.googleLogin).toBe(true);
  });

  it('creates a verified customer once and signs the same person in afterwards', async () => {
    const who = person();
    for (let visit = 0; visit < 2; visit++) {
      const c = w.guest();
      expect(await back(c, await google.approve(await start(c, '/account/orders'), who))).toBe('http://shop.test/account/orders');
      const me = (await c.get('/auth/me')).body;
      expect(me).toMatchObject({ email: who.email, name: 'Meera Nair', roles: ['CUSTOMER'] });
      expect(c.cookies.has('lx_oauth')).toBe(false);
    }
    expect(await w.db.user.count({ where: { email: who.email } })).toBe(1);
  });

  it('links to an account that already proved the address and keeps its password', async () => {
    const c = await w.user();
    const g = w.guest();
    await back(g, await google.approve(await start(g), { ...person(), email: c.email.toUpperCase() }));
    expect((await g.get('/auth/me')).body.id).toBe(c.userId);
    const user = await w.db.user.findUniqueOrThrow({ where: { id: c.userId } });
    expect(user.googleId).toBeTruthy();
    expect(user.passwordHash).toBeTruthy();
    expect((await c.get('/auth/me')).status).toBe(200);
  });

  it('discards the password someone else set on an address they never proved', async () => {
    const who = person();
    await w.guest().post('/auth/register', { name: 'Someone Else', email: who.email, password: 'Planted-pass-1', confirmPassword: 'Planted-pass-1', acceptTerms: true });
    const c = w.guest();
    await back(c, await google.approve(await start(c), who));
    const user = await w.db.user.findUniqueOrThrow({ where: { email: who.email } });
    expect(user).toMatchObject({ passwordHash: null, name: 'Meera Nair' });
    expect(user.emailVerifiedAt).not.toBeNull();
    expect((await w.guest().post('/auth/login', { email: who.email, password: 'Planted-pass-1' })).body.code).toBe('BAD_CREDENTIALS');
  });

  it('refuses a wrong state, a replayed answer, another nonce and an unverified address', async () => {
    const c = w.guest();
    const good = await google.approve(await start(c), person());
    expect(await back(c, { ...good, state: 'x'.repeat(22) })).toBe('http://shop.test/login?error=google');
    // The pending sign-in was used up by the first answer, right or wrong.
    expect(await back(c, good)).toBe('http://shop.test/login?error=google');
    expect(await back(c, await google.approve(await start(c), { ...person(), nonce: 'other' }))).toBe('http://shop.test/login?error=google');
    expect(await back(c, await google.approve(await start(c), { ...person(), email_verified: false }))).toBe('http://shop.test/login?error=google_unverified');
    // An answer that belongs to another browser.
    const other = w.guest();
    const theirs = await google.approve(await start(other), person());
    expect(await back(c, theirs)).toBe('http://shop.test/login?error=google');
    expect(c.cookies.has('lx_at')).toBe(false);
  });

  it('never sends people to another site afterwards', async () => {
    for (const next of ['//evil.example', 'https://evil.example', '/\\evil.example']) {
      const c = w.guest();
      expect(await back(c, await google.approve(await start(c, next), person()))).toBe('http://shop.test/account');
    }
  });

  it('keeps suspended people out and still asks for the second step', async () => {
    const who = person();
    const c = w.guest();
    await back(c, await google.approve(await start(c), who));
    const { id } = (await c.get('/auth/me')).body;

    // Google accounts have no password, so this one gets one before it switches the second step on.
    const pass = { password: 'Correct-horse-42', confirmPassword: 'Correct-horse-42' };
    await c.post('/auth/forgot-password', { email: who.email });
    const token = tokenIn((await w.email(who.email, 'resetPassword')).url);
    await w.guest().post('/auth/reset-password', { token, ...pass });
    const d = w.guest();
    await d.post('/auth/login', { email: who.email, password: pass.password });
    await w.stepUp(d);
    const { secret } = (await d.post('/auth/mfa/setup')).body;
    const step = Math.floor(Date.now() / 30_000);
    expect((await d.post('/auth/mfa/enable', { code: totpAt(secret, step) })).status).toBe(200);

    const again = w.guest();
    const landed = await back(again, await google.approve(await start(again, '/cart'), who));
    expect(landed).toMatch(/^http:\/\/shop\.test\/login\?next=%2Fcart#mfa=[\w-]+$/);
    expect(again.cookies.has('lx_at')).toBe(false);
    expect((await again.post('/auth/login/mfa', { challenge: landed.split('#mfa=')[1], code: totpAt(secret, step + 1) })).body.status).toBe('signed_in');

    await w.db.user.update({ where: { id }, data: { status: 'SUSPENDED' } });
    const last = w.guest();
    expect(await back(last, await google.approve(await start(last), who))).toBe('http://shop.test/login?error=suspended');
    expect(last.cookies.has('lx_at')).toBe(false);
  });
});

describe('email delivery', () => {
  const service = (over: Partial<Env>) => new EmailService({ ...w.app.get<Env>(ENV), MAIL_FROM: 'LUXORA <hello@shop.test>', ...over }, w.app.get<Logger>(LOGGER), w.db);
  const queue = async (mail: EmailService, to: string) => {
    // Only this message is due, whatever earlier tests queued.
    await w.db.emailMessage.updateMany({ where: { status: { in: ['PENDING', 'SENDING'] } }, data: { status: 'FAILED' } });
    await mail.enqueue(w.db, { to, template: 'welcome', data: { name: '<b>Asha', url: 'http://shop.test/shop' } });
  };
  const row = (to: string) => w.db.emailMessage.findFirstOrThrow({ where: { to } });
  const due = (to: string) => w.db.emailMessage.updateMany({ where: { to }, data: { nextAttemptAt: new Date(0) } });

  it('sends over SMTP with a sign-in and both an HTML and a text part', async () => {
    const got: { user?: string; to: string[]; raw: string }[] = [];
    const server = new SMTPServer({
      disabledCommands: ['STARTTLS'], allowInsecureAuth: true,
      onAuth: (auth, _s, done) => (auth.username === 'mailer' && auth.password === 'p@ss' ? done(null, { user: 'mailer' }) : done(new Error('bad login'))),
      onData: (stream, session, done) => {
        let raw = '';
        stream.on('data', (part: Buffer) => (raw += part.toString()));
        stream.on('end', () => {
          got.push({ user: session.user, to: session.envelope.rcptTo.map((r) => r.address), raw });
          done();
        });
      },
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.server.address() as AddressInfo;
    const mail = service({ MAIL_DRIVER: 'smtp', SMTP_URL: `smtp://mailer:p%40ss@127.0.0.1:${port}` });
    await queue(mail, 'smtp@example.com');
    expect(await mail.drain()).toBe(1);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ user: 'mailer', to: ['smtp@example.com'] });
    expect(got[0]!.raw).toMatch(/^From: LUXORA <hello@shop\.test>/m);
    expect(got[0]!.raw).toContain('multipart/alternative');
    expect(got[0]!.raw).toContain('&lt;b&gt;Asha');
    expect(await row('smtp@example.com')).toMatchObject({ status: 'SENT', payloadEnc: null, attempts: 1 });
    expect(await mail.drain()).toBe(0);
    await new Promise<void>((done) => server.close(done));
  });

  it('retries Resend with the same key, so a lost answer cannot send twice', async () => {
    const calls: { key: unknown; auth: unknown; body: { to: string[]; from: string; subject: string; html: string; text: string } }[] = [];
    const resend = await listen((req, body) => {
      calls.push({ key: req.headers['idempotency-key'], auth: req.headers.authorization, body: JSON.parse(body.toString()) as never });
      return calls.length === 1 ? { status: 500 } : { json: { id: 'email_1' } };
    });
    const mail = service({ MAIL_DRIVER: 'resend', RESEND_API_KEY: 're_test', RESEND_API_URL: resend.url });
    await queue(mail, 'resend@example.com');
    expect(await mail.drain()).toBe(0);
    expect(await row('resend@example.com')).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'Resend answered 500' });
    expect(await mail.drain()).toBe(0); // Not due yet.
    await due('resend@example.com');
    expect(await mail.drain()).toBe(1);
    expect(await row('resend@example.com')).toMatchObject({ status: 'SENT', providerId: 'email_1', attempts: 2 });
    expect(calls).toHaveLength(2);
    expect(calls[0]!.key).toBe(calls[1]!.key);
    expect(calls[1]).toMatchObject({ auth: 'Bearer re_test', body: { to: ['resend@example.com'], from: 'LUXORA <hello@shop.test>' } });
    expect(calls[1]!.body.html).toContain('&lt;b&gt;Asha');
    expect(calls[1]!.body.html).not.toContain('<b>Asha');
    await resend.close();
  });

  it('gives up after six tries and says why', async () => {
    const down = await listen(() => ({ status: 503 }));
    const mail = service({ MAIL_DRIVER: 'resend', RESEND_API_KEY: 're_test', RESEND_API_URL: down.url });
    await queue(mail, 'down@example.com');
    for (let i = 0; i < 7; i++) {
      await due('down@example.com');
      await mail.drain();
    }
    expect(await row('down@example.com')).toMatchObject({ status: 'FAILED', attempts: 6, lastError: 'Resend answered 503' });
    await down.close();
  });
});

describe('S3 storage', () => {
  it('uploads a cleaned image with a signed request and returns its public address', async () => {
    const puts: { path: string; headers: IncomingMessage['headers']; body: Buffer }[] = [];
    const s3 = await listen((req, body) => {
      puts.push({ path: `${req.method} ${req.url}`, headers: req.headers, body });
      return {};
    });
    const env = { ...w.app.get<Env>(ENV), S3_ENDPOINT: s3.url, S3_REGION: 'auto', S3_BUCKET: 'media', S3_ACCESS_KEY_ID: 'AKIATEST', S3_SECRET_ACCESS_KEY: 'secret', S3_FORCE_PATH_STYLE: true, S3_PUBLIC_URL: 'https://cdn.example/' };
    const photo = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#8b5cf6' } }).withExif({ IFD0: { Artist: 'someone' } }).jpeg().toBuffer();
    const saved = await new MediaService(new S3Storage(env)).image(photo, 'catalog');
    expect(saved).toMatchObject({ width: 40, height: 30 });
    expect(saved.url).toMatch(/^https:\/\/cdn\.example\/catalog\/[\w-]{36}\.webp$/);
    expect(puts).toHaveLength(1);
    expect(puts[0]!.path).toMatch(/^PUT \/media\/catalog\/[\w-]{36}\.webp/);
    expect(puts[0]!.headers).toMatchObject({ 'content-type': 'image/webp', 'cache-control': 'public, max-age=31536000, immutable' });
    expect(puts[0]!.headers.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIATEST\/\d{8}\/auto\/s3\/aws4_request/);
    expect(puts[0]!.body.includes(Buffer.from('WEBP'))).toBe(true);
    expect(puts[0]!.body.includes(Buffer.from('someone'))).toBe(false);
    await s3.close();
  });
});
