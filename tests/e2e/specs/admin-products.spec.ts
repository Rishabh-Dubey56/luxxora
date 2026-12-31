import path from 'node:path';
import { expect, test } from '../support/fixtures.ts';
import { STAFF } from '../support/people.ts';

const PICTURE = path.join(import.meta.dirname, '../../../apps/web/public/products');

test.describe('admin: products', () => {
  test('a product goes from draft to the shop to the archive', async ({ page, shop, another }) => {
    const name = `Nimbus Desk Lamp ${Date.now() % 100_000}`;
    await shop.signIn(STAFF.products);
    await shop.open('/admin/products');
    await page.getByRole('link', { name: 'Add product' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Add a product' })).toBeVisible();
    await shop.ready();

    // Nothing is saved while required fields are empty.
    await page.getByRole('button', { name: 'Add product' }).first().click();
    await expect(page.getByText('Some fields need another look')).toBeVisible();
    await expect(page.getByLabel('Name', { exact: true })).toHaveAttribute('aria-invalid', 'true');

    await page.getByLabel('Name', { exact: true }).fill(name);
    await expect(page.getByLabel('Web address')).toHaveValue(/^nimbus-desk-lamp-\d+$/);
    const slug = await page.getByLabel('Web address').inputValue();
    await page.getByLabel('Short line').fill('Light that follows the evening.');
    await page.getByLabel('Description', { exact: true }).fill('A small lamp with a warm, even light and a dial that remembers where you left it.');
    await page.getByLabel('Highlights').fill('Remembers its last setting\nUSB-C power');
    await page.getByLabel('Brand').selectOption({ label: 'Lumeo' });
    await page.getByLabel('Category').selectOption({ label: 'Lighting & Clocks' });
    await page.getByLabel('SKU').fill(`NIM-${Date.now() % 100_000}`);
    await page.getByLabel('Colour name').fill('Graphite');
    await page.getByLabel('Colour code').fill('#2A2838');
    await page.getByLabel('Price', { exact: true }).fill('2499');
    await page.getByLabel('Original price').fill('2999');
    await page.getByLabel('Opening stock').fill('12');
    await page.getByRole('button', { name: 'Add specification' }).click();
    await page.getByLabel('Name 1').fill('Power');
    await page.getByLabel('Value 1').fill('USB-C, 9 W');
    await page.getByTestId('upload-images').setInputFiles(path.join(PICTURE, 'lumeo-halo-lamp-black-front.webp'));
    await expect(page.getByLabel('Description of picture 1')).toBeVisible();
    await page.getByRole('button', { name: 'Add product' }).first().click();
    await expect(page.getByText('Product added')).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/products\/[0-9a-f-]{36}$/);

    // A draft stays out of the shop.
    const visitor = await another();
    expect((await visitor.call('GET', `/products/${slug}`)).status).toBe(404);

    await page.getByLabel('Status').selectOption({ label: 'On sale' });
    await page.getByRole('button', { name: 'Save changes' }).first().click();
    await expect(page.getByText('Product saved')).toBeVisible();
    await visitor.open(`/product/${slug}`);
    await expect(visitor.page.getByRole('heading', { level: 1 })).toContainText('Nimbus');
    await expect(visitor.page.getByRole('main')).toContainText('₹2,499');
    await expect(visitor.page.getByRole('main').getByRole('img', { name: new RegExp(name) }).first()).toBeVisible();
    await visitor.open(`/shop?q=${encodeURIComponent(name)}`);
    await expect(visitor.page.getByRole('main').getByRole('link', { name }).first()).toBeVisible();

    // Nobody ordered it, so deleting removes it for good.
    await page.getByRole('button', { name: 'Delete' }).click();
    await shop.dialog().getByRole('button', { name: 'Delete' }).click();
    await expect(page).toHaveURL(/\/admin\/products$/);
    expect((await visitor.call('GET', `/products/${slug}`)).status).toBe(404);
  });

  test('a duplicate web address is refused with a clear message', async ({ page, shop }) => {
    await shop.signIn(STAFF.products);
    const { items } = (await shop.call('GET', '/admin/products?q=Halo')).body;
    await shop.open(`/admin/products/${items[0].id}`);
    await page.getByLabel('Web address').fill('auralis-aura-one');
    await page.getByRole('button', { name: 'Save changes' }).first().click();
    await expect(page.getByLabel('Web address')).toHaveAttribute('aria-invalid', 'true');
    expect((await shop.call('GET', `/admin/products/${items[0].id}`)).body.slug).toBe('lumeo-halo-lamp');
  });

  test('categories and brands can be added, but not deleted while in use', async ({ page, shop }) => {
    await shop.signIn(STAFF.products);
    await shop.open('/admin/categories');
    await page.getByRole('button', { name: 'Add category' }).click();
    await shop.dialog().getByLabel('Name').fill('Travel Gear');
    await expect(shop.dialog().getByLabel('Web address')).toHaveValue('travel-gear');
    await shop.dialog().getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('button', { name: 'Travel Gear', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Delete Travel Gear' }).click();
    await shop.dialog().getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('button', { name: 'Travel Gear', exact: true })).toBeHidden();

    await page.getByRole('button', { name: 'Delete Earbuds' }).click();
    await shop.dialog().getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText(/product/i).filter({ hasText: /use|move|has/i }).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Earbuds', exact: true })).toBeVisible();
  });
});
