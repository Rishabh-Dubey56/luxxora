import type { Page } from '@playwright/test';
import type { OrderDetail } from '@luxora/shared-types';
import { expect, test, type Shop } from '../support/fixtures.ts';
import { countMail, mailLink, readMail } from '../support/mail.ts';
import { ADDRESS, shopperEmail, type Shopper } from '../support/people.ts';

async function fill(shop: Shop, who: Shopper, slug: string) {
  await shop.signIn(shopperEmail(who));
  const product = await shop.product(slug);
  const r = await shop.call('POST', '/cart/items', { variantId: product.variants.find((v) => v.available > 0)!.id, quantity: 1 });
  expect(r.status).toBe(200);
  await shop.open('/checkout');
}

const next = (page: Page, step: string) => page.getByRole('region', { name: step }).getByRole('button', { name: 'Continue', exact: true }).click();

/** Goes from the first step to the payment step like a new customer. */
async function toPayment(page: Page) {
  await page.getByLabel('Mobile number', { exact: true }).fill(ADDRESS.phone);
  await next(page, 'Your details');
  await page.getByLabel('Name for delivery').fill(ADDRESS.fullName);
  await page.getByLabel('Mobile number for delivery').fill(ADDRESS.phone);
  await page.getByLabel('Address', { exact: true }).fill(ADDRESS.line1);
  await page.getByLabel('PIN code').fill(ADDRESS.postalCode);
  await page.getByLabel('City').fill(ADDRESS.city);
  await page.getByLabel('State').selectOption(ADDRESS.state);
  await next(page, 'Delivery address');
  await expect(page.getByRole('radio', { name: /Standard delivery/ })).toBeAttached();
  await next(page, 'Delivery method');
  await expect(page.getByRole('radio', { name: /Pay online/ })).toBeAttached();
}

test.describe('checkout', () => {
  test('cash on delivery: checks every field, places the order and waits for confirmation by email', async ({ page, shop }) => {
    await fill(shop, 'cod', 'voltara-volt-20k');
    await page.getByLabel('Mobile number', { exact: true }).fill('12345');
    await next(page, 'Your details');
    await expect(page.getByLabel('Mobile number', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await page.getByLabel('Mobile number', { exact: true }).fill(ADDRESS.phone);
    await next(page, 'Your details');

    await page.getByLabel('PIN code').fill('99');
    await next(page, 'Delivery address');
    await expect(page.getByLabel('PIN code')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('City')).toHaveAttribute('aria-invalid', 'true');
    await page.getByLabel('Name for delivery').fill(ADDRESS.fullName);
    await page.getByLabel('Mobile number for delivery').fill(ADDRESS.phone);
    await page.getByLabel('Address', { exact: true }).fill(ADDRESS.line1);
    await page.getByLabel('Landmark').fill('Opposite the lake');
    await page.getByLabel('PIN code').fill(ADDRESS.postalCode);
    await page.getByLabel('City').fill(ADDRESS.city);
    await page.getByLabel('State').selectOption(ADDRESS.state);
    await next(page, 'Delivery address');

    await page.getByRole('radio', { name: /Express delivery/ }).check({ force: true });
    await next(page, 'Delivery method');
    await page.getByText('Cash on delivery', { exact: true }).click();
    await expect(page.getByRole('radio', { name: /Cash on delivery/ })).toBeChecked();
    await page.getByRole('button', { name: /^Place order for ₹/ }).click();

    await expect(page).toHaveURL(/\/checkout\/complete\//);
    await expect(page.getByRole('heading', { level: 1, name: 'One more step' })).toBeVisible();
    const id = page.url().split('/').at(-1)!;
    const order = (await shop.call<OrderDetail>('GET', `/orders/${id}`)).body;
    expect(order).toMatchObject({ status: 'PENDING', paymentMethod: 'COD', needsCodConfirmation: true });
    expect((await shop.call('GET', '/cart')).body.itemCount).toBe(0);

    const link = await mailLink(shopperEmail('cod'), 'codConfirm', '/orders/confirm-cod');
    await shop.open(link);
    await page.getByRole('main').getByRole('button', { name: /confirm/i }).click().catch(() => {});
    await expect.poll(async () => (await shop.call<OrderDetail>('GET', `/orders/${id}`)).body.status).toBe('CONFIRMED');
    expect(await readMail(shopperEmail('cod'), 'orderConfirmed')).toContain(order.number);

    // The address was kept for next time.
    await shop.open('/account/addresses');
    await expect(page.getByRole('main')).toContainText('14 Lake View Road');
  });

  test('online payment: an order is paid only after the server has checked it', async ({ page, shop }) => {
    await fill(shop, 'online', 'auralis-aura-one');
    await toPayment(page);
    await page.getByRole('radio', { name: /Pay online/ }).check({ force: true });
    await page.getByRole('button', { name: /^Pay ₹/ }).click();
    await page.getByRole('button', { name: 'Pay successfully' }).click();
    await expect(page).toHaveURL(/\/checkout\/complete\//);
    await expect(page.getByRole('heading', { level: 1, name: 'Your order is confirmed' })).toBeVisible();
    const id = page.url().split('/').at(-1)!;
    const order = (await shop.call<OrderDetail>('GET', `/orders/${id}`)).body;
    expect(order).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID', paymentMethod: 'RAZORPAY' });

    await page.getByRole('link', { name: 'Track this order' }).click();
    await expect(page.getByRole('heading', { name: 'Tracking' })).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Invoice' }).click();
    expect((await download).suggestedFilename()).toMatch(/\.pdf$/);

    await readMail(shopperEmail('online'), 'orderConfirmed');
    expect(await countMail(shopperEmail('online'), 'orderConfirmed')).toBe(1);
  });

  test('a declined card keeps the order unpaid, and a second try can still pay it', async ({ page, shop }) => {
    await fill(shop, 'declined', 'chronova-s2');
    await toPayment(page);
    await page.getByRole('radio', { name: /Pay online/ }).check({ force: true });
    await page.getByRole('button', { name: /^Pay ₹/ }).click();
    await page.getByRole('button', { name: 'Decline the payment' }).click();
    const [order] = (await shop.call('GET', '/orders')).body.items as OrderDetail[];
    expect(order).toMatchObject({ status: 'PENDING' });
    expect(order!.paymentStatus).not.toBe('PAID');

    await page.getByRole('button', { name: 'Close without paying' }).click();
    await expect(page).toHaveURL(new RegExp(`/account/orders/${order!.id}`));
    await page.getByRole('main').getByRole('button', { name: /^Pay ₹/ }).click();
    await page.getByRole('button', { name: 'Pay successfully' }).click();
    await expect.poll(async () => (await shop.call<OrderDetail>('GET', `/orders/${order!.id}`)).body.paymentStatus).toBe('PAID');
    await expect(page.getByRole('main').getByText('Paid').first()).toBeVisible();
    expect((await shop.call('GET', '/orders')).body.total).toBe(1);
  });

  test('a made-up success message from the browser is worth nothing', async ({ shop }) => {
    await shop.signIn(shopperEmail('abandoned'));
    const order = await shop.placeOrder('lumeo-drift-diffuser', { paymentMethod: 'RAZORPAY' });
    const created = await shop.call('POST', '/payments/create', { orderId: order.id });
    expect(created.status, JSON.stringify(created.body)).toBeLessThan(300);
    const forged = await shop.call('POST', '/payments/verify', { orderId: order.id, razorpay_order_id: created.body.razorpayOrderId, razorpay_payment_id: 'pay_forged123', razorpay_signature: 'a'.repeat(64) });
    expect(forged.status).toBeGreaterThanOrEqual(400);
    expect((await shop.call<OrderDetail>('GET', `/orders/${order.id}`)).body.status).toBe('PENDING');
    // Someone else can neither see nor pay it.
    await shop.signIn(shopperEmail('access'));
    expect((await shop.call('GET', `/orders/${order.id}`)).status).toBe(404);
  });
});
