import { expect, test } from '../support/fixtures.ts';
import { mailLink } from '../support/mail.ts';
import { STAFF } from '../support/people.ts';

test.describe('newsletter', () => {
  test('joining needs a confirmed address, and leaving takes one link', async ({ page, shop, another }) => {
    const email = `news-${Date.now()}@e2e.test`;
    await shop.open('/');
    const form = page.getByRole('main').locator('form').filter({ has: page.getByRole('button', { name: 'Subscribe' }) });
    await form.getByLabel('Email address').fill('not-an-address');
    await form.getByRole('button', { name: 'Subscribe' }).click();
    await expect(form.getByLabel('Email address')).toHaveAttribute('aria-invalid', 'true');
    await form.getByLabel('Email address').fill(email);
    await form.getByRole('button', { name: 'Subscribe' }).click();
    await expect(page.getByRole('main').getByText(/Almost done/)).toBeVisible();

    const staff = await another();
    await staff.signIn(STAFF.admin);
    const status = async () => (await staff.call('GET', `/admin/subscribers?q=${encodeURIComponent(email)}`)).body.items[0]?.status;
    expect(await status()).toBe('PENDING');

    await shop.open(await mailLink(email, 'newsletterConfirm', '/newsletter/confirm'));
    await expect(page.getByText('You are on the list.', { exact: false })).toBeVisible();
    expect(await status()).toBe('SUBSCRIBED');

    // The list for a mailing tool carries each person's own way out.
    const file = (await staff.call<string>('GET', '/admin/subscribers/export')).body;
    const link = String(file).split('\r\n').find((l) => l.includes(email))!.match(/https?:[^"]+/)![0];
    await shop.open(new URL(link).pathname + new URL(link).search);
    await expect(page.getByText('You will not get offers from us any more.', { exact: false })).toBeVisible();
    expect(await status()).toBe('UNSUBSCRIBED');
  });
});
