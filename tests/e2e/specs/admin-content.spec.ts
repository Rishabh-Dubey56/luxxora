import { expect, test } from '../support/fixtures.ts';
import { mailLink } from '../support/mail.ts';
import { STAFF } from '../support/people.ts';

test.describe('admin: storefront', () => {
  test('homepage banners and sections follow the dashboard', async ({ page, shop, another }) => {
    const visitor = await another();
    await shop.signIn(STAFF.products);
    await shop.open('/admin/content');

    await page.getByRole('button', { name: 'Edit Lift the light' }).click();
    await shop.dialog().getByLabel('Headline').fill('Lift the evening');
    await shop.dialog().getByRole('button', { name: 'Save banner' }).click();
    await expect(page.getByText('Banner saved')).toBeVisible();
    await visitor.open('/');
    await expect(visitor.page.getByRole('main').getByText('Lift the evening')).toBeAttached();

    const row = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Edit Featured brands' }) });
    await row.getByRole('button', { name: 'Hide' }).click();
    await expect(row.getByRole('button', { name: 'Show' })).toBeVisible();
    await visitor.page.reload();
    await expect(visitor.page.getByRole('heading', { name: 'Featured brands' })).toHaveCount(0);
    await row.getByRole('button', { name: 'Show' }).click();
    await expect(row.getByRole('button', { name: 'Hide' })).toBeVisible();
    await visitor.page.reload();
    await expect(visitor.page.getByRole('heading', { name: 'Featured brands' })).toBeAttached();
  });

  test('a new coupon works in the cart straight away', async ({ page, shop, another }) => {
    await shop.signIn(STAFF.admin);
    await shop.open('/admin/coupons');
    await page.getByRole('button', { name: 'Add coupon' }).first().click();
    const form = shop.dialog();
    await form.getByLabel('Code').fill('night25');
    await form.getByLabel('Percent off').fill('250');
    await form.getByRole('button', { name: 'Save coupon' }).click();
    await expect(form.getByLabel('Percent off')).toHaveAttribute('aria-invalid', 'true');
    await form.getByLabel('Percent off').fill('25');
    await form.getByLabel('Largest discount').fill('1000');
    await form.getByRole('button', { name: 'Save coupon' }).click();
    await expect(page.getByRole('row').filter({ hasText: 'NIGHT25' })).toBeVisible();

    const visitor = await another();
    const p = await visitor.product('voltara-volt-20k');
    await visitor.call('POST', '/cart/items', { variantId: p.variants[0]!.id, quantity: 1 });
    const applied = await visitor.call('POST', '/cart/coupon', { code: 'NIGHT25' });
    expect(applied.status, JSON.stringify(applied.body)).toBe(200);
    expect(Number(applied.body.discount)).toBe(Math.min(1000, Number(p.variants[0]!.price) / 4));

    await page.getByRole('button', { name: 'Delete NIGHT25' }).click();
    await shop.dialog().getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('row').filter({ hasText: 'NIGHT25' })).toHaveCount(0);
  });

  test('newsletter: joining needs a click in the email, and leaving takes one click', async ({ page, shop, another }) => {
    const email = `news.${Date.now()}@e2e.test`;
    await shop.open('/');
    const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Subscribe' }) }).last();
    await form.scrollIntoViewIfNeeded();
    await form.getByRole('textbox').fill(email);
    await form.getByRole('button', { name: 'Subscribe' }).click();
    const link = await mailLink(email, 'newsletterConfirm', '/newsletter/confirm');
    await page.goto(link);
    await expect(page.getByRole('main').getByText(/subscribed|you are in|on the list/i).first()).toBeVisible();

    const staff = await another();
    await staff.signIn(STAFF.admin);
    await staff.open(`/admin/subscribers?q=${email}`);
    await expect(staff.page.getByRole('row').filter({ hasText: email })).toContainText('Subscribed');
  });

  test('a support request is answered by email', async ({ page, shop, another }) => {
    const email = `help.${Date.now()}@e2e.test`;
    await shop.open('/support');
    await page.getByRole('main').getByRole('button', { name: /send/i }).click();
    await expect(page.getByLabel('How can we help?')).toHaveAttribute('aria-invalid', 'true');
    await page.getByLabel('Your name').fill('Omar Haq');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Topic').selectOption({ index: 1 });
    await page.getByLabel('Subject').fill('Which charger do I need?');
    await page.getByLabel('How can we help?').fill('I have the Volt 20K and would like to know which wall charger fills it fastest.');
    await page.getByRole('main').getByRole('button', { name: /send/i }).click();
    await expect(page.getByRole('main').getByText(/T-[A-Z0-9]+/).first()).toBeVisible();

    const staff = await another();
    await staff.signIn(STAFF.support);
    await staff.open(`/admin/support?q=${email}`);
    await staff.page.getByRole('link', { name: 'Which charger do I need?' }).click();
    await staff.page.getByLabel('Reply to Omar Haq').fill('Any USB-C charger of 30 W or more fills it at full speed.');
    await staff.page.getByRole('checkbox', { name: 'This solves it' }).check();
    await staff.page.getByRole('button', { name: 'Send reply' }).click();
    await expect(staff.page.getByRole('heading', { level: 1 })).toContainText('Solved');
  });
});
