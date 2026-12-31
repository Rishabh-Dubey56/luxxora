import { expect, test } from '../support/fixtures.ts';

test.describe('search and filters', () => {
  test('suggests while typing, survives a typo and lists the results', async ({ page, shop }) => {
    await shop.open('/');
    await page.getByRole('banner').getByRole('button', { name: 'Search' }).click();
    const box = page.getByRole('combobox', { name: 'Search products' });
    await box.fill('headfones');
    await expect(page.getByRole('listbox').getByRole('option').first()).toContainText(/head/i);
    await box.fill('keyboard');
    await expect(page.getByRole('option', { name: /Strike 75/ })).toBeVisible();
    await box.press('Enter');
    await expect(page).toHaveURL(/\/shop\?q=keyboard/);
    await expect(page.getByRole('main').getByRole('link', { name: /Strike 75/ }).first()).toBeVisible();
  });

  test('filters and sorting live in the address and can be undone', async ({ page, shop }) => {
    await shop.open('/shop');
    const main = page.getByRole('main');
    const count = main.getByRole('status').filter({ hasText: /product/ });
    await expect(count).toHaveText('35 products');

    await main.getByRole('group', { name: 'Brand' }).getByRole('checkbox', { name: /Auralis/ }).check();
    await expect(page).toHaveURL(/brand=auralis/);
    await expect(count).toHaveText('4 products');
    await main.getByLabel('Sort by').selectOption({ label: 'Price: low to high' });
    await expect(page).toHaveURL(/sort=price/);
    const prices = await main.locator('article .nums').filter({ hasText: /^₹/ }).allInnerTexts();
    const first = prices.map((p) => Number(p.split('\n')[0]!.replace(/[^\d.]/g, '')));
    expect(first.slice(0, 4)).toEqual([...first.slice(0, 4)].sort((a, b) => a - b));

    // The same address gives the same list to someone else.
    await page.reload();
    await expect(count).toHaveText('4 products');
    await main.getByRole('button', { name: 'Remove filter: Auralis' }).click();
    await expect(count).toHaveText('35 products');
    await page.goBack();
    await expect(count).toHaveText('4 products');
    await main.getByRole('button', { name: 'Clear all' }).click();
    await expect(count).toHaveText('35 products');
  });

  test('an empty result offers a way on', async ({ page, shop }) => {
    await shop.open('/shop?q=zzzzqqqq');
    await expect(page.getByRole('main').getByRole('heading', { name: /nothing|no /i })).toBeVisible();
    await page.getByRole('main').getByRole('link').or(page.getByRole('main').getByRole('button', { name: /clear/i })).first().click();
    await expect(page.getByRole('main').getByRole('link', { name: /./ }).first()).toBeVisible();
  });

  test('odd filter values never break the page', async ({ page }) => {
    for (const query of ['minPrice=abc', 'page=-4', 'page=99999', 'sort=sideways', "q=%27%3B%20DROP%20TABLE%20users", 'rating=9&discount=-1', 'brand=../../etc']) {
      const response = await page.goto(`/shop?${query}`);
      expect(response?.status(), query).toBeLessThan(500);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }
  });
});
