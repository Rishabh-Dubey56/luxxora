import { describe, expect, it } from 'vitest';
import { matchTotp, newTotpSecret, otpauthUrl, totpAt } from './totp.js';

describe('TOTP', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  it('matches the published RFC 6238 test values', () => {
    for (const [time, code] of [[59, '287082'], [1_111_111_109, '081804'], [1_234_567_890, '005924'], [20_000_000_000, '353130']] as const) expect(totpAt(secret, Math.floor(time / 30))).toBe(code);
  });
  it('allows one step of clock drift and no more', () => {
    const now = 1_111_111_109_000;
    expect(matchTotp(secret, '081804', now)).toBe(Math.floor(now / 30_000));
    expect(matchTotp(secret, '081804', now + 30_000)).not.toBeNull();
    expect(matchTotp(secret, '081804', now + 90_000)).toBeNull();
  });
  it('makes a secret an authenticator app can read', () => {
    const fresh = newTotpSecret();
    expect(fresh).toMatch(/^[A-Z2-7]{32}$/);
    expect(otpauthUrl(fresh, 'a@b.co')).toBe(`otpauth://totp/LUXORA:a%40b.co?secret=${fresh}&issuer=LUXORA&algorithm=SHA1&digits=6&period=30`);
  });
});
