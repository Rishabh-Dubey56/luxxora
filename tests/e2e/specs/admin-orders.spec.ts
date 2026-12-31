import type { AdminOrderDetail } from '@luxora/shared-types';
import { expect, test } from '../support/fixtures.ts';
import { readMail } from '../support/mail.ts';
import { shopperEmail, STAFF } from '../support/people.ts';

test('admin: an order travels from confirmed to delivered, and the customer can follow it', async ({ page, shop, another }) => {
  const customer = await another();
  await customer.signIn(shopperEmail('tracking'));
  const order = await customer.placeOrder('phantix-specter');

  await shop.signIn(STAFF.orders);
  await shop.open('/admin/orders');
  await page.getByPlaceholder('Search number, name, email or phone').fill(order.number);
  await expect(page.getByRole('row')).toHaveCount(2);
  await page.getByRole('link', { name: order.number }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(order.number);

  const step = async (button: string, fill?: () => Promise<void>) => {
    await page.getByRole('button', { name: button }).first().click();
    await fill?.();
    await shop.dialog().getByRole('button', { name: button }).click();
    await expect(shop.dialog()).toBeHidden();
  };
  await step('Confirm order');
  await step('Start processing');
  await step('Mark as packed');

  // Shipping needs a carrier and a tracking number.
  await page.getByRole('button', { name: 'Mark as shipped' }).first().click();
  await shop.dialog().getByRole('button', { name: 'Mark as shipped' }).click();
  await expect(shop.dialog().getByLabel('Tracking number')).toHaveAttribute('aria-invalid', 'true');
  await shop.dialog().getByLabel('Carrier').fill('BlueRoute');
  await shop.dialog().getByLabel('Tracking number').fill('BR-778-204');
  await shop.dialog().getByRole('button', { name: 'Mark as shipped' }).click();
  await expect(shop.dialog()).toBeHidden();

  await customer.open(`/account/orders/${order.id}`);
  await expect(customer.page.getByRole('main')).toContainText('BR-778-204');
  expect(await readMail(shopperEmail('tracking'), 'orderShipped')).toContain('BR-778-204');

  await step('Out for delivery');
  // Cash has to be collected before the order counts as delivered.
  await page.getByRole('button', { name: 'Mark as delivered' }).first().click();
  await shop.dialog().getByRole('button', { name: 'Mark as delivered' }).click();
  await expect(shop.dialog()).toBeVisible();
  await shop.dialog().getByRole('checkbox', { name: /collected/ }).check();
  await shop.dialog().getByRole('button', { name: 'Mark as delivered' }).click();
  await expect(shop.dialog()).toBeHidden();
  const done = (await shop.call<AdminOrderDetail>('GET', `/admin/orders/${order.id}`)).body;
  expect(done).toMatchObject({ status: 'DELIVERED', paymentStatus: 'PAID', nextStatus: null });
  // Steps cannot be skipped or taken back.
  expect((await shop.call('PATCH', `/admin/orders/${order.id}/status`, { status: 'PACKED' })).status).toBe(409);

  await customer.page.reload();
  await expect(customer.page.getByRole('main').getByText('Delivered').first()).toBeVisible();
  await customer.open('/account/notifications');
  await expect(customer.page.getByRole('main').getByText(/delivered/i).first()).toBeVisible();
});
