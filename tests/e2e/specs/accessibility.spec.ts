import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test, type Shop } from '../support/fixtures.ts';
import { shopperEmail, STAFF } from '../support/people.ts';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

const problems = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return violations.map((v) => `${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
};

/** Every page's problems at once, so one run shows all of them. */
async function survey(page: Page, shop: Shop, paths: string[]) {
  const found: Record<string, string[]> = {};
  for (const path of paths) {
    await shop.open(path);
    await page.waitForLoadState('networkidle');
    const list = await problems(page);
    if (list.length) found[path] = list;
  }
  return found;
}

test.describe('accessibility (WCAG 2.1 A and AA rules)', () => {
  for (const path of ['/', '/shop', '/product/auralis-aura-one', '/categories', '/login', '/register', '/about', '/support', '/cart'])
    test(`visitors: ${path}`, async ({ page, shop }) => {
      await shop.open(path);
      expect(await problems(page)).toEqual([]);
    });

  test('customers: account and checkout', async ({ page, shop }) => {
    await shop.signIn(shopperEmail('a11y'));
    const p = await shop.product('voltara-volt-20k');
    await shop.call('POST', '/cart/items', { variantId: p.variants[0]!.id, quantity: 1 });
    expect(await survey(page, shop, ['/account', '/account/orders', '/account/tracking', '/account/addresses', '/account/security', '/account/profile', '/account/payments', '/account/notifications', '/wishlist', '/cart', '/checkout'])).toEqual({});
  });

  test('staff: the admin area', async ({ page, shop }) => {
    test.slow();
    await shop.signIn(STAFF.admin);
    expect(await survey(page, shop, ['/admin', '/admin/orders', '/admin/returns', '/admin/products', '/admin/products/new', '/admin/inventory', '/admin/categories', '/admin/customers', '/admin/coupons', '/admin/content', '/admin/delivery', '/admin/reviews', '/admin/support', '/admin/activity'])).toEqual({});
  });

  test('the keyboard reaches the content, the search and closes dialogs', async ({ page, shop }) => {
    await shop.open('/shop');
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toHaveText(/skip/i);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#/);
    await page.getByRole('banner').getByRole('button', { name: 'Search' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('combobox', { name: 'Search products' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('combobox', { name: 'Search products' })).toBeHidden();
    await expect(page.getByRole('banner').getByRole('button', { name: 'Search' })).toBeFocused();
  });

  test('buttons keep the focus while they work, so the keyboard never loses its place', async ({ page, shop }) => {
    const main = page.getByRole('main');
    await shop.open('/product/voltara-volt-20k');
    const add = main.getByRole('button', { name: 'Add to cart', exact: true });
    await add.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Cart (1)' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(add).toBeFocused();
    await shop.open('/cart');
    const more = main.getByRole('button', { name: 'One more' });
    await more.focus();
    for (const count of ['2', '3']) {
      await page.keyboard.press('Enter');
      await expect(main.getByRole('group', { name: /^Quantity of/ }).getByRole('status')).toHaveText(count);
    }
    await expect(more).toBeFocused();
  });
});
