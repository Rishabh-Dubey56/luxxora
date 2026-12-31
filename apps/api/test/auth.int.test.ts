import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sha256 } from '../src/common/crypto.js';
import { totpAt } from '../src/auth/totp.js';
import { PASSWORD, tokenIn, World } from './helpers.js';

let w: World;
beforeAll(async () => void (w = await World.boot()));
afterAll(() => w.close());

const form = (email: string) => ({ name: 'Asha Verma', email, password: PASSWORD, confirmPassword: PASSWORD, acceptTerms: true });

describe('registration', () => {
  it('needs a verified email before the first sign-in', async () => {
    const c = w.guest();
    const email = 'new.member@example.com';
    expect((await c.post('/auth/register', { ...form(email), phone: '9876543210' })).status).toBe(201);
    const user = await w.db.user.findUniqueOrThrow({ where: { email } });
    expect(user.phone).toBe('+919876543210');
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect((await c.post('/auth/login', { email, password: PASSWORD })).body.code).toBe('EMAIL_NOT_VERIFIED');

    const token = tokenIn((await w.email(email, 'verifyEmail')).url);
    expect(await w.db.authToken.count({ where: { tokenHash: token } })).toBe(0);
    expect((await c.post('/auth/verify-email', { token })).status).toBe(200);
    expect((await c.post('/auth/verify-email', { token })).body.code).toBe('LINK_EXPIRED');
    expect(await w.emails(email, 'welcome')).toBe(1);

    const login = await c.post('/auth/login', { email, password: PASSWORD });
    expect(login.body).toMatchObject({ status: 'signed_in', user: { email, roles: ['CUSTOMER'], permissions: [] } });
    expect(JSON.stringify(login.body)).not.toMatch(/argon2|passwordHash|googleId|Secret/i);
    expect((await c.get('/auth/me')).body.email).toBe(email);
  });

  it('answers the same for a taken address and tells only the inbox', async () => {
    const { email } = await w.user();
    const taken = await w.guest().post('/auth/register', form(email));
    const free = await w.guest().post('/auth/register', form('free.address@example.com'));
    expect(taken.status).toBe(free.status);
    expect(Object.keys(taken.body)).toEqual(Object.keys(free.body));
    expect(await w.emails(email, 'accountExists')).toBe(1);
  });

  it('checks every field again on the server', async () => {
    const r = await w.guest().post('/auth/register', { name: '', email: 'x', password: 'short', confirmPassword: 'y', acceptTerms: false });
    expect(r.status).toBe(400);
    expect(Object.keys(r.body.fields)).toEqual(expect.arrayContaining(['name', 'email', 'password', 'acceptTerms']));
  });

  it('ignores a role sent by the browser', async () => {
    await w.guest().post('/auth/register', { ...form('sneaky@example.com'), roles: ['SUPER_ADMIN'], role: 'ADMIN', status: 'ACTIVE', emailVerifiedAt: new Date() });
    const user = await w.db.user.findUniqueOrThrow({ where: { email: 'sneaky@example.com' }, include: { roles: { include: { role: true } } } });
    expect(user.roles.map((r) => r.role.key)).toEqual(['CUSTOMER']);
    expect(user.emailVerifiedAt).toBeNull();
  });
});

describe('sessions', () => {
  it('sets HttpOnly cookies and keeps the refresh token on the auth path', async () => {
    const { email } = await w.user();
    const c = w.guest();
    const r = await c.post('/auth/login', { email, password: PASSWORD });
    const cookies = r.headers.getSetCookie();
    const refresh = cookies.find((x) => x.startsWith('lx_rt='))!;
    expect(refresh).toMatch(/HttpOnly/);
    expect(refresh).toMatch(/SameSite=Strict/);
    expect(refresh).toMatch(/Path=\/api\/v1\/auth/);
    expect(cookies.find((x) => x.startsWith('lx_at='))).toMatch(/HttpOnly/);
    expect(await w.db.refreshToken.count({ where: { tokenHash: sha256(c.cookies.get('lx_rt')!) } })).toBe(1);
  });

  it('rotates refresh tokens and shuts the session when an old one is replayed', async () => {
    const c = await w.user();
    const first = c.cookies.get('lx_rt')!;
    expect((await c.post('/auth/refresh')).status).toBe(200);
    const second = c.cookies.get('lx_rt')!;
    expect(second).not.toBe(first);

    // Two tabs refreshing together is fine for a few seconds.
    const tab = w.guest();
    tab.cookies.set('lx_rt', first);
    expect((await tab.post('/auth/refresh')).status).toBe(200);
    expect(tab.cookies.get('lx_rt')).toBe(first);

    // Later, the same token means somebody copied it.
    await w.db.refreshToken.update({ where: { tokenHash: sha256(first) }, data: { usedAt: new Date(Date.now() - 60_000) } });
    const thief = w.guest();
    thief.cookies.set('lx_rt', first);
    expect((await thief.post('/auth/refresh')).body.code).toBe('SESSION_ENDED');
    expect((await c.post('/auth/refresh')).status).toBe(401);
    expect((await c.get('/auth/me')).status).toBe(401);
  });

  it('tells a browser with an expired access token to refresh', async () => {
    const c = await w.user();
    c.cookies.delete('lx_at');
    expect((await c.get('/orders')).body.code).toBe('SESSION_EXPIRED');
    expect((await c.get('/cart')).body.code).toBe('SESSION_EXPIRED');
    await c.post('/auth/refresh');
    expect((await c.get('/orders')).status).toBe(200);
  });

  it('refuses a forged or unsigned access token', async () => {
    const c = w.guest();
    const part = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const user = await w.user('SUPER_ADMIN');
    const [, body, sig] = user.cookies.get('lx_at')!.split('.');
    for (const token of [`${part({ alg: 'none' })}.${body}.`, `${part({ alg: 'HS256' })}.${part({ sub: user.userId, sid: 'x' })}.${sig}`]) {
      c.cookies.set('lx_at', token);
      expect((await c.get('/auth/me')).status).toBe(401);
    }
  });

  it('lists devices, ends one and ends all', async () => {
    const a = await w.user();
    const b = w.guest();
    await b.post('/auth/login', { email: a.email, password: PASSWORD });
    const list = (await a.get('/account/sessions')).body;
    expect(list).toHaveLength(2);
    const other = list.find((s: { current: boolean }) => !s.current);
    const stranger = await w.user();
    expect((await stranger.del(`/account/sessions/${other.id}`)).status).toBe(404);
    expect((await a.del(`/account/sessions/${other.id}`)).status).toBe(200);
    expect((await b.get('/auth/me')).status).toBe(401);
    await a.post('/auth/logout-all');
    expect(await w.db.session.count({ where: { userId: a.userId, revokedAt: null } })).toBe(0);
  });
});

describe('passwords', () => {
  it('slows down guessing for one account without blocking others', async () => {
    process.env.RATE_LIMIT_SCALE = '1';
    const strict = await World.boot({ RATE_LIMIT_SCALE: '1' });
    try {
      const { email } = await strict.user();
      const c = strict.guest();
      for (let i = 0; i < 5; i++) expect((await c.post('/auth/login', { email, password: 'wrong-guess-1' })).body.code).toBe('BAD_CREDENTIALS');
      const blocked = await c.post('/auth/login', { email, password: PASSWORD });
      expect(blocked.status).toBe(429);
      expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
      // Someone at another address can still sign in to the same account.
      expect((await strict.guest().post('/auth/login', { email, password: PASSWORD })).status).toBe(200);
    } finally {
      await strict.close();
      process.env.RATE_LIMIT_SCALE = '1000';
    }
  });

  it('gives the same answer for an unknown address as for a wrong password', async () => {
    const { email } = await w.user();
    const a = await w.guest().post('/auth/login', { email, password: 'wrong-guess-1' });
    const b = await w.guest().post('/auth/login', { email: 'nobody@example.com', password: 'wrong-guess-1' });
    expect([a.status, a.body.code, a.body.message]).toEqual([b.status, b.body.code, b.body.message]);
  });

  it('resets once, by email, and signs every device out', async () => {
    const c = await w.user();
    const visitor = w.guest();
    expect((await visitor.post('/auth/forgot-password', { email: 'nobody@example.com' })).body).toEqual({ ok: true });
    expect((await visitor.post('/auth/forgot-password', { email: c.email })).body).toEqual({ ok: true });
    const token = tokenIn((await w.email(c.email, 'resetPassword')).url);
    const next = { token, password: 'Another-horse-43', confirmPassword: 'Another-horse-43' };
    expect((await visitor.post('/auth/reset-password', next)).status).toBe(200);
    expect((await visitor.post('/auth/reset-password', next)).body.code).toBe('LINK_EXPIRED');
    expect((await c.get('/auth/me')).status).toBe(401);
    expect((await visitor.post('/auth/login', { email: c.email, password: PASSWORD })).status).toBe(401);
    expect((await visitor.post('/auth/login', { email: c.email, password: 'Another-horse-43' })).status).toBe(200);
    expect(await w.emails(c.email, 'passwordChanged')).toBe(1);
  });

  it('refuses an expired reset link', async () => {
    const { email } = await w.user();
    await w.guest().post('/auth/forgot-password', { email });
    const token = tokenIn((await w.email(email, 'resetPassword')).url);
    await w.db.authToken.update({ where: { tokenHash: sha256(token) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await w.guest().post('/auth/reset-password', { token, password: 'Another-horse-43', confirmPassword: 'Another-horse-43' })).body.code).toBe('LINK_EXPIRED');
  });

  it('changes a password only with the current one and keeps this device signed in', async () => {
    const c = await w.user();
    const other = w.guest();
    await other.post('/auth/login', { email: c.email, password: PASSWORD });
    const next = { password: 'Another-horse-43', confirmPassword: 'Another-horse-43' };
    expect((await c.post('/auth/change-password', { ...next, currentPassword: 'nope' })).body.fields).toHaveProperty('currentPassword');
    expect((await c.post('/auth/change-password', { ...next, currentPassword: PASSWORD })).status).toBe(200);
    expect((await c.get('/auth/me')).status).toBe(200);
    expect((await other.get('/auth/me')).status).toBe(401);
  });
});

describe('two-step sign-in', () => {
  it('asks for a code, accepts each code once and honours recovery codes once', async () => {
    const c = await w.user();
    expect((await c.post('/auth/mfa/setup')).body.code).toBe('STEP_UP_REQUIRED');
    await w.stepUp(c);
    const { secret, qr } = (await c.post('/auth/mfa/setup')).body;
    expect(qr).toMatch(/^data:image\/png/);
    const step = Math.floor(Date.now() / 30_000);
    expect((await c.post('/auth/mfa/enable', { code: '000000' })).body.code).toBe('BAD_CODE');
    const { recoveryCodes } = (await c.post('/auth/mfa/enable', { code: totpAt(secret, step) })).body;
    expect(recoveryCodes).toHaveLength(10);
    const stored = await w.db.user.findUniqueOrThrow({ where: { id: c.userId } });
    expect(stored.mfaSecretEnc).not.toContain(secret);
    expect(stored.mfaRecoveryHashes).not.toContain(recoveryCodes[0]);

    const d = w.guest();
    const start = await d.post('/auth/login', { email: c.email, password: PASSWORD });
    expect(start.body.status).toBe('mfa_required');
    expect(d.cookies.has('lx_at')).toBe(false);
    const { challenge } = start.body;
    // The code that switched it on has been used already.
    expect((await d.post('/auth/login/mfa', { challenge, code: totpAt(secret, step) })).body.code).toBe('BAD_CODE');
    expect((await d.post('/auth/login/mfa', { challenge, code: totpAt(secret, step + 1) })).body.status).toBe('signed_in');
    expect((await d.post('/auth/login/mfa', { challenge, code: recoveryCodes[0] })).body.code).toBe('CHALLENGE_EXPIRED');

    const again = async () => (await w.guest().post('/auth/login', { email: c.email, password: PASSWORD })).body.challenge as string;
    expect((await w.guest().post('/auth/login/mfa', { challenge: await again(), code: recoveryCodes[0] })).status).toBe(200);
    expect((await w.guest().post('/auth/login/mfa', { challenge: await again(), code: recoveryCodes[0] })).body.code).toBe('BAD_CODE');
  });
});

describe('cross-site protection', () => {
  it('refuses a change without the matching token or from another origin', async () => {
    const c = await w.user();
    const profile = { name: 'New Name' };
    expect((await c.send('PATCH', '/account/profile', profile, { 'x-csrf-token': 'wrong' })).body.code).toBe('CSRF');
    expect((await c.send('PATCH', '/account/profile', profile, { origin: 'https://evil.example' })).body.code).toBe('BAD_ORIGIN');
    // A pair the attacker made up is not signed by us.
    c.cookies.set('lx_csrf', 'aaa.bbb');
    expect((await c.send('PATCH', '/account/profile', profile, { 'x-csrf-token': 'aaa.bbb' })).body.code).toBe('CSRF');
    c.cookies.delete('lx_csrf');
    expect((await c.patch('/account/profile', profile)).body.name).toBe('New Name');
  });
  it('only lets the shop read answers across origins', async () => {
    const probe = (origin: string) => fetch(`${w.base}/products`, { headers: { origin } });
    expect((await probe('http://shop.test')).headers.get('access-control-allow-origin')).toBe('http://shop.test');
    expect((await probe('https://evil.example')).headers.get('access-control-allow-origin')).toBeNull();
  });
  it('sends hardening headers and never lets answers be cached', async () => {
    const { headers } = await w.guest().get('/products');
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('content-security-policy')).toContain('default-src');
    expect(headers.get('cache-control')).toBe('no-store');
    expect(headers.get('x-powered-by')).toBeNull();
  });
});

describe('Google sign-in', () => {
  it('is off without credentials', async () => {
    expect((await w.guest().get('/content/config')).body.googleLogin).toBe(false);
    const r = await w.guest().get('/auth/google/start');
    expect(r.status).not.toBe(200);
  });
});
