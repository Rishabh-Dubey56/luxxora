import { expect, test } from '../support/fixtures.ts';
import { PASSWORD, shopperEmail } from '../support/people.ts';

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

test.describe('cart', () => {
  test('adds, changes and removes items, and every amount comes from the server', async ({ page, shop }) => {
    const p = await shop.product('voltara-volt-20k');
    const price = Number(p.variants[0]!.price);
    await shop.open('/product/voltara-volt-20k');
    await page.getByRole('main').getByRole('button', { name: 'Add to cart' }).first().click();
    const drawer = shop.dialog();
    await expect(drawer.getByRole('heading', { name: 'Cart (1)' })).toBeVisible();
    await drawer.getByRole('link', { name: 'View cart' }).click();
    await expect(page).toHaveURL(/\/cart$/);

    const main = page.getByRole('main');
    const summary = main.getByRole('region', { name: 'Summary' });
    await main.getByRole('group', { name: /Quantity of/ }).getByRole('button', { name: 'One more' }).click();
    await expect(summary).toContainText(rupees(price * 2));
    await page.reload();
    await expect(summary).toContainText(rupees(price * 2));
    await main.getByRole('group', { name: /Quantity of/ }).getByRole('button', { name: 'One fewer' }).click();
    await expect(summary).toContainText(rupees(price));

    await main.getByRole('button', { name: /^Remove / }).click();
    await expect(main.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
  });

  test('explains why a coupon does not work and applies one that does', async ({ page, shop }) => {
    const p = await shop.product('voltara-volt-20k');
    await shop.call('POST', '/cart/items', { variantId: p.variants[0]!.id, quantity: 2 });
    await shop.open('/cart');
    const main = page.getByRole('main');
    await main.getByLabel('Coupon code').fill('NOPE');
    await main.getByRole('button', { name: 'Apply' }).click();
    await expect(main.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
    await main.getByLabel('Coupon code').fill('extra500');
    await main.getByRole('button', { name: 'Apply' }).click();
    await expect(main.getByText('EXTRA500').first()).toBeVisible();
    await expect(main.getByRole('region', { name: 'Summary' })).toContainText(rupees(Number(p.variants[0]!.price) * 2 - 500));
    await main.getByRole('button', { name: 'Remove coupon EXTRA500' }).click();
    await expect(main.getByLabel('Coupon code')).toBeVisible();
  });

  test('a CSRF token from before the shop changed its secret is replaced quietly', async ({ page, shop, context }) => {
    await shop.open('/product/voltara-volt-20k');
    await context.addCookies([{ name: 'lx_csrf', value: `old.${'0'.repeat(64)}`, url: new URL(page.url()).origin }]);
    await page.getByRole('main').getByRole('button', { name: 'Add to cart' }).first().click();
    await expect(shop.dialog().getByRole('heading', { name: 'Cart (1)' })).toBeVisible();
  });

  test('ignores prices from the browser and refuses more than there is', async ({ shop }) => {
    const p = await shop.product('auralis-aura-one');
    const v = p.variants[0]!;
    const cheap = await shop.call('POST', '/cart/items', { variantId: v.id, quantity: 1, price: 1, unitPrice: '1.00' });
    if (cheap.status === 200) expect(Number(cheap.body.lines[0].unitPrice)).toBe(Number(v.price));
    else expect(cheap.status).toBe(400);
    expect((await shop.call('POST', '/cart/items', { variantId: v.id, quantity: 500 })).status).toBe(400);
    expect((await shop.call('POST', '/cart/items', { variantId: v.id, quantity: -3 })).status).toBe(400);
  });

  test('a guest cart joins the account after signing in', async ({ page, shop, another }) => {
    const mine = await another();
    await mine.signIn(shopperEmail('cart'));
    const lamp = await mine.product('lumeo-halo-lamp');
    await mine.call('POST', '/cart/items', { variantId: lamp.variants.find((v) => v.available > 0)!.id, quantity: 1 });

    await shop.open('/product/voltara-volt-20k');
    await page.getByRole('main').getByRole('button', { name: 'Add to cart' }).first().click();
    await expect(shop.dialog().getByRole('heading', { name: 'Cart (1)' })).toBeVisible();
    await shop.dialog().getByRole('link', { name: 'Checkout' }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    await shop.ready();
    await page.getByLabel('Email').fill(shopperEmail('cart'));
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/checkout$/);
    await expect.poll(async () => (await mine.call('GET', '/cart')).body.itemCount).toBe(2);
  });
});
