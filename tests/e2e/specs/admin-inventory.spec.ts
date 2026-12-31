import { expect, test } from '../support/fixtures.ts';
import { STAFF } from '../support/people.ts';

test('admin: stock changes reach the shop at once and are recorded', async ({ page, shop, another }) => {
  const visitor = await another();
  const slug = 'noctelle-panel-cap';
  const variant = (await visitor.product(slug)).variants[0]!;

  await shop.signIn(STAFF.inventory);
  const onHand = async () => (await shop.call('GET', `/admin/inventory?q=${variant.sku}`)).body.items[0].onHand as number;
  const start = await onHand();
  await shop.open(`/admin/inventory?q=${variant.sku}`);
  const row = page.getByRole('row').filter({ hasText: variant.sku });
  await row.getByRole('button').first().click();
  const panel = shop.dialog();

  // More than there is cannot leave the shelf.
  await panel.getByLabel('Change by').fill('-100000');
  await panel.getByRole('button', { name: 'Save' }).click();
  await expect(panel.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
  expect(await onHand()).toBe(start);

  await panel.getByLabel('Change by').fill(String(-start));
  await panel.getByLabel('Reason').selectOption('Damaged or lost');
  await panel.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Stock updated').first()).toBeVisible();
  await expect(panel.getByRole('list').getByText('Damaged or lost').first()).toBeVisible();
  const sold = (await visitor.product(slug)).variants.find((v) => v.id === variant.id)!;
  expect(sold.available).toBe(0);
  expect((await visitor.call('POST', '/cart/items', { variantId: variant.id, quantity: 1 })).status).toBe(409);

  await panel.getByLabel('Change by').fill('40');
  await panel.getByLabel('Reason').selectOption('Delivery from supplier');
  await panel.getByRole('button', { name: 'Save' }).click();
  // The public API stops counting at 20.
  await expect.poll(async () => (await visitor.product(slug)).variants.find((v) => v.id === variant.id)!.available).toBe(20);
  expect(await onHand()).toBe(40);

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Movements' }).click();
  await expect(page.getByRole('row').filter({ hasText: variant.sku }).first()).toContainText('+40');

  const admin = await another();
  await admin.signIn(STAFF.admin);
  await admin.open('/admin/activity');
  await expect(admin.page.getByRole('row').filter({ hasText: STAFF.inventory }).first()).toBeVisible();
});
