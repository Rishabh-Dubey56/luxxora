import { describe, expect, it, vi } from 'vitest';
import { api, ApiFailure, messageOf, onStepUp } from '@/lib/api';
import { on, refuse, requests, sent } from './support';

describe('talking to the API', () => {
  it('sends the CSRF token with every change, and asks for it only once', async () => {
    on('GET /cart', () => ({}));
    on('POST /cart/items', () => ({}));
    await api('/cart');
    await Promise.all([api('/cart/items', { method: 'POST', body: {} }), api('/cart/items', { method: 'POST', body: {} })]);
    expect(sent('GET /cart')[0]?.csrf).toBeNull();
    expect(sent('POST /cart/items').map((r) => r.csrf)).toEqual(['signed-token', 'signed-token']);
    expect(sent('GET /auth/csrf')).toHaveLength(1);
  });

  it('renews an expired session once for all waiting requests, then repeats them', async () => {
    let fresh = false;
    on('POST /auth/refresh', () => ((fresh = true), { ok: true }));
    for (const route of ['GET /orders', 'GET /cart']) on(route, () => (fresh ? { route } : refuse(401, 'SESSION_EXPIRED', 'Your session has expired')));
    expect(await Promise.all([api('/orders'), api('/cart')])).toEqual([{ route: 'GET /orders' }, { route: 'GET /cart' }]);
    expect(sent('POST /auth/refresh')).toHaveLength(1);
  });

  it('gets a new CSRF token when the shop no longer accepts the old one, also while renewing the session', async () => {
    document.cookie = 'lx_csrf=from-last-month';
    let fresh = false;
    const needsToken = (route: string, answer: () => unknown) => on(route, () => (sent(route).at(-1)?.csrf === 'signed-token' ? answer() : refuse(403, 'CSRF', 'Your page is out of date')));
    needsToken('POST /auth/refresh', () => ((fresh = true), { ok: true }));
    needsToken('POST /cart/items', () => (fresh ? { added: true } : refuse(401, 'SESSION_EXPIRED', 'Your session has expired')));
    await expect(api('/cart/items', { method: 'POST', body: {} })).resolves.toEqual({ added: true });
    on('PATCH /cart', () => refuse(403, 'CSRF', 'Your page is out of date'));
    await expect(api('/cart', { method: 'PATCH' }), 'one try with a new token, then it stops').rejects.toMatchObject({ code: 'CSRF' });
    expect(sent('PATCH /cart')).toHaveLength(2);
    document.cookie = 'lx_csrf=; max-age=0';
  });

  it('gives up after one renewal instead of going round in circles', async () => {
    on('POST /auth/refresh', () => refuse(401, 'SESSION_ENDED', 'Sign in again'));
    on('GET /orders', () => refuse(401, 'SESSION_EXPIRED', 'Your session has expired'));
    await expect(api('/orders')).rejects.toMatchObject({ status: 401, code: 'SESSION_EXPIRED' });
    expect(requests.filter((r) => r.route === 'GET /orders')).toHaveLength(2);
  });

  it('asks for the password before a sensitive change, and stops when the person cancels', async () => {
    let confirmed = false;
    on('POST /payments/p1/refund', () => (confirmed ? { ok: true } : refuse(403, 'STEP_UP_REQUIRED', 'Confirm it is you')));
    onStepUp(async () => (confirmed = true));
    await expect(api('/payments/p1/refund', { method: 'POST' })).resolves.toEqual({ ok: true });
    confirmed = false;
    onStepUp(async () => false);
    await expect(api('/payments/p1/refund', { method: 'POST' })).rejects.toMatchObject({ code: 'STEP_UP_REQUIRED' });
    onStepUp(null);
  });

  it('turns a lost connection into words, and never shows raw errors', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    const failure = await api('/cart').catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(ApiFailure);
    expect(messageOf(failure)).toBe('We could not reach LUXORA. Check your connection and try again.');
    expect(messageOf(new TypeError('x is undefined'))).toBe('Something went wrong. Try again.');
  });
});
