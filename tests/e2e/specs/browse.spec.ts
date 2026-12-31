import { expect, test } from '../support/fixtures.ts';

test.describe('browsing', () => {
  test('leads from the homepage to a product', async ({ page, shop }) => {
    await shop.open('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Wireless');
    await expect(page.getByRole('img', { name: 'LUXORA' }).first()).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Shop Now' }).first().click();
    await expect(page).toHaveURL(/\/shop/);

    await page.goto('/categories');
    await page.getByRole('main').getByRole('link', { name: /Headphones/ }).first().click();
    await expect(page).toHaveURL(/\/category\/headphones/);
    await expect(page.getByRole('heading', { level: 1, name: 'Headphones' })).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Aura One Wireless Headphones' }).first().click();
    await expect(page).toHaveURL(/\/product\/auralis-aura-one/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Aura One');
    await expect(page.getByRole('heading', { name: 'Specifications' })).toBeVisible();
  });

  test('changing the option changes the price, stock and pictures', async ({ page, shop }) => {
    const p = await shop.product('kairon-x1-lite');
    const sizes = [...new Set(p.variants.map((v) => v.size))];
    expect(sizes.length).toBeGreaterThan(1);
    await shop.open('/product/kairon-x1-lite');
    const main = page.getByRole('main');
    const seen: string[] = [];
    for (const size of sizes) {
      await main.getByRole('radio', { name: new RegExp(`^${size}`) }).first().check({ force: true });
      seen.push(await main.locator('.nums').filter({ hasText: '₹' }).first().innerText());
    }
    expect(new Set(seen).size).toBeGreaterThan(1);
    const colour = main.getByRole('group', { name: /Colour/ }).getByRole('radio').nth(1);
    const name = await colour.getAttribute('aria-label');
    await colour.check({ force: true });
    await expect(main.getByRole('group', { name: /Colour/ })).toContainText(name!);
  });

  test('quick view shows a product without leaving the page', async ({ page, shop }) => {
    await shop.open('/shop');
    const card = page.getByRole('main').locator('article, li').filter({ hasText: 'Pulse Buds ANC' }).first();
    await card.hover();
    await card.getByRole('button', { name: 'Quick view of Pulse Buds ANC' }).click();
    const dialog = shop.dialog();
    await expect(dialog.getByRole('heading', { name: 'Pulse Buds ANC', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Add to cart' }).click();
    await expect(page.getByRole('dialog').getByText('Pulse Buds ANC').last()).toBeVisible();
    await expect.poll(async () => (await shop.call('GET', '/cart')).body.itemCount).toBe(1);
    await expect(page).toHaveURL(/\/shop$/);
  });

  test('says so when a page or product does not exist', async ({ page }) => {
    for (const path of ['/no/such/page', '/product/never-made', '/category/nothing']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByRole('main').getByRole('link').first()).toBeVisible();
    }
  });

  test('information pages and the sitemap answer', async ({ page, request }) => {
    for (const [path, title] of [['/about', /everyday/], ['/shipping', /Delivery/i], ['/returns', /Returns/i], ['/privacy', /Privacy/], ['/terms', /Terms/]] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    }
    const map = await request.get('/sitemap.xml');
    expect(await map.text()).toContain('/product/auralis-aura-one');
  });
});
