import { createHmac } from 'node:crypto';
import type { Me } from '@luxora/shared-types';
import { expect, test } from '../support/fixtures.ts';
import { PASSWORD, shopperEmail } from '../support/people.ts';

/** What an authenticator app computes (RFC 6238). */
function totp(secret: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret.replace(/\W/g, '').toUpperCase()].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac('sha1', key).update(counter).digest();
  const offset = mac.at(-1)! & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

test.describe('account', () => {
  test('keeps addresses and the profile', async ({ page, shop }) => {
    await shop.signIn(shopperEmail('profile'));
    await shop.open('/account/addresses');
    const main = page.getByRole('main');
    const add = async (label: string, line: string) => {
      await main.getByRole('button', { name: 'Add address' }).first().click();
      const form = shop.dialog();
      await form.getByLabel('Name this address').fill(label);
      await form.getByLabel('Name for delivery').fill('Riya Sen');
      await form.getByLabel('Mobile number for delivery').fill('9876543210');
      await form.getByLabel('Address', { exact: true }).fill(line);
      await form.getByLabel('PIN code').fill('700029');
      await form.getByLabel('City').fill('Kolkata');
      await form.getByLabel('State').selectOption('West Bengal');
      await form.getByRole('button', { name: 'Save address' }).click();
      await expect(main.getByText(line)).toBeVisible();
    };
    await add('Home', '14 Lake View Road');
    await add('Work', '9 Park Street');
    expect((await shop.call('GET', '/account/addresses')).body.filter((a: { isDefault: boolean }) => a.isDefault)).toHaveLength(1);

    await shop.open('/account/profile');
    await main.getByLabel('Full name').fill('Riya S. Sen');
    await main.getByRole('button', { name: 'Save changes' }).click();
    await expect.poll(async () => (await shop.call<Me>('GET', '/auth/me')).body.name).toBe('Riya S. Sen');
    // An odd name is shown as text and never runs.
    await main.getByLabel('Full name').fill('<img src=x onerror=alert(1)>');
    await main.getByRole('button', { name: 'Save changes' }).click();
    await page.waitForTimeout(400);
    await page.reload();
    expect(await page.locator('img[src="x"]').count()).toBe(0);
  });

  test('remembers which messages to send and how to pay', async ({ page, shop }) => {
    await shop.signIn(shopperEmail('settings'));
    const saved = async () => (await shop.call<Me>('GET', '/auth/me')).body.preferences;
    const offers = page.getByRole('switch', { name: 'Offers and new arrivals by email' });
    await shop.open('/account/notifications');
    await expect(offers).not.toBeChecked();
    await offers.click();
    await expect.poll(saved).toMatchObject({ emailMarketing: true, emailOrderUpdates: true });
    await page.reload();
    await expect(offers).toBeChecked();

    await shop.open('/account/payments');
    await page.getByText('Cash on delivery', { exact: true }).click();
    await expect.poll(saved).toMatchObject({ preferredPayment: 'COD' });
    await page.reload();
    await expect(page.getByRole('radio', { name: /Cash on delivery/ })).toBeChecked();
  });

  test('a new password needs the current one, and signs out the other devices', async ({ page, shop, another }) => {
    const email = shopperEmail('changepass');
    const other = await another();
    await other.signIn(email);
    await shop.signIn(email);
    await shop.open('/account/security');
    const main = page.getByRole('main');
    const change = async (current: string, next: string, again = next) => {
      await main.getByLabel('Current password').fill(current);
      await main.getByLabel('New password', { exact: true }).fill(next);
      await main.getByLabel('Confirm new password').fill(again);
      await main.getByRole('button', { name: 'Change password' }).click();
    };
    await change(PASSWORD, 'short1');
    await expect(main.getByLabel('New password', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await change(PASSWORD, 'Another-good-2027', 'Another-good-2028');
    await expect(main.getByLabel('Confirm new password')).toHaveAttribute('aria-invalid', 'true');
    await change('Not-my-password-1', 'Another-good-2027');
    await expect(main.getByLabel('Current password')).toHaveAttribute('aria-invalid', 'true');
    expect((await other.call('GET', '/orders')).status, 'nothing has changed so far').toBe(200);

    await change(PASSWORD, 'Another-good-2027');
    await expect(page.getByText('Password changed. Your other devices are signed out.')).toBeVisible();
    await expect.poll(async () => (await other.call('GET', '/orders')).status).toBe(401);
    expect((await shop.call('GET', '/orders')).status, 'this device stays signed in').toBe(200);
    expect((await other.call('POST', '/auth/login', { email, password: PASSWORD })).status, 'the old password is refused').toBe(401);
    await other.signIn(email, 'Another-good-2027');
  });

  test('two-step sign-in guards a new device, and one button signs out every device', async ({ page, shop, another }) => {
    const email = shopperEmail('mfa');
    await shop.signIn(email);
    await shop.open('/account/security');
    const main = page.getByRole('main');
    await main.getByRole('button', { name: 'Turn on' }).click();
    const confirm = page.getByRole('dialog', { name: 'Confirm it is you' });
    await confirm.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await confirm.getByRole('button', { name: 'Continue' }).click();
    const setup = page.getByRole('dialog').filter({ has: page.getByLabel('6-digit code') });
    const secret = (await setup.locator('.font-mono').innerText()).trim();
    await setup.getByLabel('6-digit code').fill('000000');
    await setup.getByRole('button', { name: 'Turn on' }).click();
    await expect(setup.getByLabel('6-digit code')).toHaveAttribute('aria-invalid', 'true');
    await setup.getByLabel('6-digit code').fill(totp(secret));
    await setup.getByRole('button', { name: 'Turn on' }).click();
    await page.getByRole('button', { name: 'I saved them' }).click();
    expect((await shop.call<Me>('GET', '/auth/me')).body.mfaEnabled).toBe(true);

    // A new device now needs the code as well as the password.
    const device = await another();
    await device.open('/login');
    await device.page.getByLabel('Email').fill(email);
    await device.page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await device.page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const code = device.page.getByLabel('Authentication code');
    await code.fill('123456');
    await device.page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(device.page.getByText('That code is not right')).toBeVisible();
    await expect(code).toBeFocused();
    // Each code works once, so use the next one.
    await code.fill(totp(secret, Date.now() + 30_000));
    await device.page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(device.page).toHaveURL(/\/account$/);

    // Signing out everywhere ends the other device.
    await shop.open('/account/security');
    await main.getByRole('button', { name: 'Sign out everywhere' }).click();
    await shop.dialog().getByRole('button', { name: 'Sign out everywhere' }).click();
    await expect.poll(async () => (await device.call('GET', '/orders')).status).toBe(401);
  });
});
