import { expect, LIVE_3D, test } from '../support/fixtures.ts';
import { ADDRESS, shopperEmail, STAFF } from '../support/people.ts';

const PAGES = ['/', '/shop', '/categories', '/category/headphones', '/product/auralis-aura-one', '/cart', '/wishlist', '/login', '/register', '/about', '/support', '/shipping', '/returns'];

test.describe('on a phone', () => {
  test('no page is wider than the screen', async ({ page, shop }) => {
    test.slow();
    for (const width of [360, 412, 820]) {
      await page.setViewportSize({ width, height: 820 });
      for (const path of PAGES) {
        await page.goto(path);
        const spare = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(spare, `${path} at ${width}px`).toBeLessThanOrEqual(0);
      }
    }
    await page.setViewportSize({ width: 360, height: 820 });
    const signedIn = async (paths: string[]) => {
      for (const path of paths) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        const spare = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(spare, path).toBeLessThanOrEqual(0);
      }
    };
    // An order fills these pages, and its unread message shows as a number in the menu that scrolls sideways.
    await shop.signIn(shopperEmail('mobile'));
    const order = await shop.placeOrder('voltara-volt-20k');
    await signedIn(['/account', '/account/orders', `/account/orders/${order.id}`, '/account/tracking', '/account/addresses', '/account/payments', '/account/notifications', '/account/profile', '/account/security']);
    await shop.signIn(STAFF.super);
    await signedIn(['/admin', '/admin/orders', `/admin/orders/${order.id}`, '/admin/returns', '/admin/products', '/admin/inventory', '/admin/customers', '/admin/content', '/admin/reviews', '/admin/support', '/admin/staff', '/admin/activity']);
  });

  test('the menu, filters and a purchase work by touch', async ({ page, shop }) => {
    await shop.open('/');
    await page.getByRole('button', { name: 'Open menu' }).tap();
    const menu = page.getByRole('navigation', { name: 'Mobile' });
    await expect(menu).toBeVisible();
    await menu.getByRole('link', { name: 'Shop', exact: true }).tap();
    await expect(page).toHaveURL(/\/shop$/);
    await expect(menu).toBeHidden();

    await page.getByRole('button', { name: 'Filters' }).tap();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await sheet.getByRole('checkbox', { name: /Voltara/ }).check();
    await sheet.getByRole('button', { name: /^Show \d+ products?$/ }).tap();
    await expect(page).toHaveURL(/brand=voltara/);

    await shop.signIn(shopperEmail('mobile'));
    await shop.open('/product/voltara-volt-20k');
    await page.getByRole('main').getByRole('button', { name: 'Add to cart' }).first().tap();
    await page.getByRole('dialog').getByRole('link', { name: 'Checkout' }).tap();
    const next = (step: string) => page.getByRole('region', { name: step }).getByRole('button', { name: 'Continue', exact: true }).tap();
    await page.getByLabel('Mobile number', { exact: true }).fill(ADDRESS.phone);
    await next('Your details');
    await page.getByLabel('Name for delivery').fill(ADDRESS.fullName);
    await page.getByLabel('Mobile number for delivery').fill(ADDRESS.phone);
    await page.getByLabel('Address', { exact: true }).fill(ADDRESS.line1);
    await page.getByLabel('PIN code').fill(ADDRESS.postalCode);
    await page.getByLabel('City').fill(ADDRESS.city);
    await page.getByLabel('State').selectOption(ADDRESS.state);
    await next('Delivery address');
    await next('Delivery method');
    await page.getByText('Cash on delivery', { exact: true }).tap();
    await expect(page.getByRole('radio', { name: /Cash on delivery/ })).toBeChecked();
    await page.getByRole('button', { name: /^Place order for ₹/ }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'One more step' })).toBeVisible();
    await page.getByRole('main').getByRole('button', { name: 'Confirm order' }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Your order is confirmed' })).toBeVisible();
  });

  test('shows pictures instead of live 3D', async ({ page, shop }) => {
    await shop.open('/');
    await expect(page.locator(LIVE_3D)).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('img').first()).toBeVisible();
  });
});
