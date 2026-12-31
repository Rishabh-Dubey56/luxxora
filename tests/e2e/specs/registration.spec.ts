import { expect, test } from '../support/fixtures.ts';
import { countMail, mailLink } from '../support/mail.ts';
import { PASSWORD, shopperEmail } from '../support/people.ts';

test.describe('registration', () => {
  test('a visitor registers, confirms the email and signs in', async ({ page, shop }) => {
    const email = `new.${Date.now()}@e2e.test`;
    await shop.open('/register');

    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByLabel('Full name')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Email', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Check your inbox')).toBeHidden();

    await page.getByLabel('Full name').fill('Tara Bose');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill('short');
    await page.getByLabel('Confirm password').fill('different');
    await page.getByRole('checkbox', { name: /I accept/ }).check();
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('aria-invalid', 'true');

    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Confirm password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();

    // The address is not confirmed yet, so signing in is refused.
    await shop.open('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(shop.alert()).toContainText(/email/i);
    await expect(page).toHaveURL(/\/login/);

    await page.goto(await mailLink(email, 'verifyEmail', '/verify-email'));
    await expect(page.getByText('Your email is verified')).toBeVisible();
    await page.getByRole('link', { name: 'Sign in' }).last().click();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Tara');
  });

  test('registering a known address looks the same and creates nothing', async ({ page, shop }) => {
    await shop.open('/register');
    await page.getByLabel('Full name').fill('Someone Else');
    await page.getByLabel('Email', { exact: true }).fill(shopperEmail('login'));
    await page.getByLabel('Password', { exact: true }).fill('Another-pass-77');
    await page.getByLabel('Confirm password').fill('Another-pass-77');
    await page.getByRole('checkbox', { name: /I accept/ }).check();
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
    expect(await countMail(shopperEmail('login'), 'verifyEmail')).toBe(0);
    expect((await shop.call('POST', '/auth/login', { email: shopperEmail('login'), password: 'Another-pass-77' })).status).toBe(401);
  });

  test('a used or broken link is explained', async ({ page }) => {
    await page.goto('/verify-email?token=not-a-real-token');
    await expect(page.getByText('This link has expired or was already used')).toBeVisible();
  });
});
