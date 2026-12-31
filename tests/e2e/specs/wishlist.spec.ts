import { expect, test } from '../support/fixtures.ts';
import { shopperEmail } from '../support/people.ts';

test('the wishlist counts, moves to the cart and follows the account', async ({ page, shop, another }) => {
  await shop.open('/product/auralis-aura-one');
  await page.getByRole('main').getByRole('button', { name: 'Save Aura One Wireless Headphones to wishlist' }).first().click();
  await expect(page.getByRole('link', { name: 'Wishlist, 1 saved' })).toBeVisible();
  // The heart fills before the server has answered, so wait for the answer before leaving the page.
  await expect.poll(async () => (await shop.call('GET', '/wishlist')).body.items.length).toBe(1);
  await shop.open('/product/lumeo-halo-lamp');
  await page.getByRole('main').getByRole('button', { name: /^Save Halo .* to wishlist$/ }).first().click();
  await expect(page.getByRole('link', { name: 'Wishlist, 2 saved' })).toBeVisible();

  // What a guest saved is still there after signing in.
  await shop.open('/login?next=/wishlist');
  await page.getByLabel('Email').fill(shopperEmail('wishlist'));
  await page.getByLabel('Password', { exact: true }).fill('Luxora-demo-2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/wishlist$/);
  const main = page.getByRole('main');
  await expect(main.getByRole('listitem').filter({ has: page.getByRole('button', { name: /^Remove .* from wishlist$/ }) })).toHaveCount(2);

  await main.getByRole('button', { name: /^Remove Halo .* from wishlist$/ }).click();
  await expect(page.getByRole('link', { name: 'Wishlist, 1 saved' })).toBeVisible();

  const other = await another();
  await other.signIn(shopperEmail('wishlist'));
  expect((await other.call('GET', '/wishlist')).body.items).toHaveLength(1);

  // Aura One comes in several colours, so the shopper picks one first.
  await main.getByRole('listitem').filter({ hasText: 'Aura One' }).getByRole('button', { name: 'Choose options', exact: true }).click();
  await shop.dialog().getByRole('button', { name: 'Add to cart' }).click();
  await expect.poll(async () => (await shop.call('GET', '/cart')).body.itemCount).toBe(1);
});
