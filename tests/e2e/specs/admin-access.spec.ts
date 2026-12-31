import { expect, test } from '../support/fixtures.ts';
import { PASSWORD, shopperEmail, STAFF } from '../support/people.ts';

const READS = ['/admin/dashboard', '/admin/orders', '/admin/customers', '/admin/products', '/admin/inventory', '/admin/coupons', '/admin/staff', '/admin/audit', '/admin/reviews', '/admin/tickets', '/admin/subscribers', '/admin/banners'];

test.describe('admin: who may do what', () => {
  test('customers and guests reach nothing', async ({ page, shop }) => {
    for (const path of READS) expect((await shop.call('GET', path)).status, path).toBe(401);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login\?next=/);

    await shop.signIn(shopperEmail('access'));
    for (const path of READS) expect((await shop.call('GET', path)).status, path).toBe(403);
    // Claiming a role in the request changes nothing.
    expect((await shop.call('PATCH', '/account', { name: 'Riya Sen', roles: ['SUPER_ADMIN'], role: 'SUPER_ADMIN' })).body.roles ?? ['CUSTOMER']).toEqual(['CUSTOMER']);
    expect((await shop.call('POST', '/products', { name: 'Mine' })).status).toBe(403);
    const response = await page.goto('/admin');
    expect(response?.status()).toBe(404);
  });

  test('each staff role sees its own part', async ({ page, shop }) => {
    await shop.signIn(STAFF.inventory);
    await shop.open('/admin/inventory');
    const nav = page.getByRole('navigation', { name: 'Admin' });
    await expect(nav.getByRole('link', { name: 'Inventory' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Coupons' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Staff' })).toHaveCount(0);
    expect((await page.goto('/admin/staff'))?.status()).toBe(404);
    expect((await shop.call('GET', '/admin/staff')).status).toBe(403);
    expect((await shop.call('POST', '/admin/coupons', { code: 'FREE' })).status).toBe(403);

    await shop.signIn(STAFF.support);
    expect((await shop.call('GET', '/admin/tickets')).status).toBe(200);
    expect((await shop.call('GET', '/admin/staff')).status).toBe(403);
  });

  test('only a super admin gives roles, after confirming the password', async ({ page, shop, another }) => {
    const admin = await another();
    await admin.signIn(STAFF.admin);
    expect((await admin.call('POST', '/admin/staff', { email: shopperEmail('invite'), roles: ['SUPER_ADMIN'] })).status).toBe(403);

    await shop.signIn(STAFF.super);
    await shop.open('/admin/staff');
    await page.getByRole('button', { name: 'Add staff' }).click();
    await shop.dialog().getByLabel('Email').fill(shopperEmail('invite'));
    await shop.dialog().getByRole('checkbox', { name: /Support Manager/ }).check();
    await shop.dialog().getByRole('button', { name: 'Add to staff' }).click();
    const confirm = page.getByRole('dialog', { name: 'Confirm it is you' });
    await confirm.getByLabel('Password', { exact: true }).fill('wrong-password-1');
    await confirm.getByRole('button', { name: 'Continue' }).click();
    await expect(confirm.getByRole('alert').filter({ hasText: /\S/ }).or(confirm.getByText(/password/i).nth(1))).toBeVisible();
    await confirm.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await confirm.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('row').filter({ hasText: shopperEmail('invite') })).toContainText('Support Manager');

    const invited = await another();
    await invited.signIn(shopperEmail('invite'));
    expect((await invited.call('GET', '/admin/tickets')).status).toBe(200);
    expect((await invited.call('GET', '/admin/products')).status).toBe(403);

    // The same page ends every session of a staff member.
    await page.reload();
    const row = page.getByRole('row').filter({ hasText: shopperEmail('invite') });
    await expect(row).toContainText('1 device');
    await row.getByRole('button', { name: 'Sign Riya Sen out' }).click();
    await shop.dialog().getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(row).toContainText('0 devices');
    expect((await invited.call('GET', '/admin/tickets')).status).toBe(401);
  });

  test('a suspended customer is signed out everywhere and cannot return', async ({ page, shop, another }) => {
    const customer = await another();
    await customer.signIn(shopperEmail('suspend'));
    expect((await customer.call('GET', '/orders')).status).toBe(200);

    await shop.signIn(STAFF.admin);
    await shop.open(`/admin/customers?q=${shopperEmail('suspend')}`);
    await page.getByRole('row').filter({ hasText: shopperEmail('suspend') }).getByRole('link').click();
    await page.getByRole('button', { name: 'Suspend account' }).click();
    await shop.dialog().getByLabel('Reason').fill('Chargeback under review');
    await shop.dialog().getByRole('button', { name: 'Suspend', exact: true }).click();
    const confirm = page.getByRole('dialog', { name: 'Confirm it is you' });
    await confirm.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await confirm.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('button', { name: 'Restore account' })).toBeVisible();

    expect((await customer.call('GET', '/orders')).status).toBe(401);
    expect((await customer.call('POST', '/auth/login', { email: shopperEmail('suspend'), password: PASSWORD })).status).toBeGreaterThanOrEqual(400);
    await page.getByRole('button', { name: 'Restore account' }).click();
    await expect(page.getByRole('button', { name: 'Suspend account' })).toBeVisible();
    await customer.signIn(shopperEmail('suspend'));
  });
});
