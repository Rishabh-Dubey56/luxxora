import { expect, test } from '../support/fixtures.ts';
import { mailLink } from '../support/mail.ts';
import { PASSWORD, shopperEmail } from '../support/people.ts';

test.describe('sign in', () => {
  test('refuses a wrong password, then keeps the session across reloads and tabs', async ({ page, shop, context }) => {
    // A private page sends visitors to sign in and brings them back afterwards.
    await page.goto('/account/orders');
    await expect(page).toHaveURL(/\/login\?next=/);
    await shop.ready();
    await page.getByLabel('Email').fill(shopperEmail('login'));
    await page.getByLabel('Password', { exact: true }).fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(shop.alert()).toContainText(/do not match/);

    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/account\/orders$/);
    await expect(page.getByRole('heading', { level: 1, name: 'My orders' })).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/\/account\/orders$/);
    const tab = await context.newPage();
    await tab.goto('/account');
    await expect(tab.getByRole('heading', { level: 1 })).toContainText('Riya');

    // The access token runs out every few minutes. The refresh token renews it without a new sign-in.
    await context.clearCookies({ name: 'lx_at' });
    await page.goto('/account/profile');
    await expect(page.getByLabel('Full name')).toHaveValue('Riya Sen');
  });

  test('signs out', async ({ page, shop }) => {
    await shop.signIn(shopperEmail('login'));
    await shop.open('/account');
    await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/(login)?$/);
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login/);
    expect((await shop.call('GET', '/orders')).status).toBe(401);
  });

  test('a forgotten password can be replaced through the email link', async ({ page, shop, another }) => {
    const email = shopperEmail('password');
    const elsewhere = await another();
    await elsewhere.signIn(email);

    await shop.open('/login');
    await page.getByRole('link', { name: 'Forgot your password?' }).click();
    await expect(page).toHaveURL(/\/forgot-password/);
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Send the link' }).click();
    await expect(page.getByRole('status').filter({ hasText: email })).toBeVisible();

    const link = await mailLink(email, 'resetPassword', '/reset-password');
    await shop.open(link);
    await page.getByLabel('New password', { exact: true }).fill('A-brand-new-pass-9');
    await page.getByLabel('Confirm new password').fill('A-brand-new-pass-9');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText(/password is changed/i)).toBeVisible();

    expect((await shop.call('POST', '/auth/login', { email, password: PASSWORD })).status).toBe(401);
    await shop.signIn(email, 'A-brand-new-pass-9');
    // Every other device is signed out.
    expect((await elsewhere.call('GET', '/orders')).status).toBe(401);
    // The link works once.
    expect((await shop.call('POST', '/auth/reset-password', { token: new URLSearchParams(link.split('?')[1]).get('token'), password: 'Yet-another-pass-1', confirmPassword: 'Yet-another-pass-1' })).status).toBeGreaterThanOrEqual(400);
  });
});
