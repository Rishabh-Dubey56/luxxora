import path from 'node:path';
import type { AdminOrderDetail, OrderDetail } from '@luxora/shared-types';
import { ROOT } from '../stack.ts';
import { expect, test } from '../support/fixtures.ts';
import { readMail } from '../support/mail.ts';
import { shopperEmail, STAFF } from '../support/people.ts';

const PHOTO = path.join(ROOT, 'apps/web/public/brand/og.jpg');

test.describe('after the order', () => {
  test('a shopper cancels, and the stock comes back', async ({ page, shop }) => {
    await shop.signIn(shopperEmail('cancel'));
    // The shop never shows more than 20, so follow the option that is nearly sold out.
    const before = (await shop.product('noctelle-transit-pack')).variants.find((v) => v.lowStock)!;
    const order = await shop.placeOrder('noctelle-transit-pack', {}, before.id);
    const during = (await shop.product('noctelle-transit-pack')).variants.find((v) => v.id === before.id)!;
    expect(during.available).toBe(before.available - 1);

    await shop.open(`/account/orders/${order.id}`);
    await page.getByRole('button', { name: 'Cancel order' }).click();
    const dialog = shop.dialog();
    await dialog.getByLabel('Reason').selectOption({ index: 1 });
    await dialog.getByRole('button', { name: 'Cancel order' }).click();
    await expect(page.getByRole('main').getByText('Cancelled').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel order' })).toBeHidden();
    const after = (await shop.product('noctelle-transit-pack')).variants.find((v) => v.id === before.id)!;
    expect(after.available).toBe(before.available);
    // A cancelled order cannot be cancelled twice.
    expect((await shop.call('POST', `/orders/${order.id}/cancel`, { reason: 'Again' })).status).toBe(409);
  });

  test('once a parcel is packed a shopper asks to cancel, and staff decide', async ({ page, shop, another }) => {
    await shop.signIn(shopperEmail('cancel'));
    const staff = await another();
    await staff.signIn(STAFF.orders);
    const main = page.getByRole('main');
    /** An order that is already packed, and the request a shopper sends for it. */
    const ask = async () => {
      const order = await shop.placeOrder('voltara-volt-20k');
      for (const status of ['CONFIRMED', 'PROCESSING', 'PACKED']) expect((await staff.call('PATCH', `/admin/orders/${order.id}/status`, { status })).status).toBe(200);
      await shop.open(`/account/orders/${order.id}`);
      await page.getByRole('button', { name: 'Ask to cancel' }).click();
      await expect(shop.dialog()).toContainText('already packed');
      await shop.dialog().getByRole('button', { name: 'Send request' }).click();
      await expect(main.getByText('You asked us to cancel this order')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Ask to cancel' })).toBeHidden();
      return order;
    };

    // The dashboard leads staff to the request. "Not possible" lets the parcel go.
    const kept = await ask();
    await staff.open('/admin');
    await staff.page.getByRole('main').getByRole('link', { name: /wants? to cancel/ }).click();
    await expect(staff.page).toHaveURL(/status=CANCEL_REQUESTED/);
    await staff.page.getByRole('row').filter({ hasText: kept.number }).getByRole('link', { name: kept.number }).click();
    await expect(staff.page.getByRole('heading', { name: 'The customer wants to cancel' })).toBeVisible();
    await expect(staff.page.getByRole('button', { name: 'Mark as shipped' })).toHaveCount(0);
    await staff.page.getByRole('button', { name: 'Not possible' }).click();
    await staff.dialog().getByRole('button', { name: 'Send answer' }).click();
    await expect(staff.dialog().getByLabel('Reason for the customer')).toHaveAttribute('aria-invalid', 'true');
    await staff.dialog().getByLabel('Reason for the customer').fill('The courier has already collected it.');
    await staff.dialog().getByRole('button', { name: 'Send answer' }).click();
    await expect(staff.page.getByRole('button', { name: 'Mark as shipped' })).toBeVisible();
    await page.reload();
    await expect(main.getByText('We could not cancel this order')).toBeVisible();
    await expect(main.getByText('The courier has already collected it.').first()).toBeVisible();
    expect(await readMail(shopperEmail('cancel'), 'orderUpdate')).toContain('The courier has already collected it.');

    // Agreeing cancels the order.
    const stopped = await ask();
    await staff.open(`/admin/orders/${stopped.id}`);
    await staff.page.getByRole('button', { name: 'Cancel order' }).click();
    await staff.dialog().getByRole('button', { name: 'Cancel order' }).click();
    await expect(staff.page.getByRole('heading', { name: 'The customer wants to cancel' })).toHaveCount(0);
    await page.reload();
    await expect(main.getByText('This order was cancelled')).toBeVisible();
    await expect(main.getByText('Cancelled at your request').first()).toBeVisible();
  });

  test('a customer returns an item, staff receive it and refund it', async ({ page, shop, another }) => {
    // The demo customer has an order that arrived six days ago.
    await shop.signIn('customer@luxora.test');
    const orders = (await shop.call('GET', '/orders?pageSize=20')).body.items as OrderDetail[];
    let order: OrderDetail | undefined;
    for (const row of orders) {
      const full = (await shop.call<OrderDetail>('GET', `/orders/${row.id}`)).body;
      if (full.canReturn) order = full;
    }
    expect(order).toBeTruthy();
    await shop.open(`/account/orders/${order!.id}`);
    await page.getByRole('button', { name: 'Return or exchange' }).click();
    const dialog = shop.dialog();
    const box = dialog.getByRole('checkbox').first();
    if (!(await box.isChecked())) await box.check();
    await dialog.getByLabel('Why?').selectOption({ index: 1 });
    await dialog.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByRole('main').getByRole('heading', { name: 'Return', exact: true })).toBeVisible();

    const staff = await another();
    await staff.signIn(STAFF.orders);
    await staff.open('/admin/returns');
    await staff.page.getByRole('link', { name: order!.number }).click();
    await expect(staff.page).toHaveURL(/\/admin\/orders\//);
    await staff.page.getByRole('button', { name: 'Approve' }).click();
    await staff.dialog().getByRole('button', { name: 'Approve' }).click();
    await staff.page.getByRole('button', { name: 'Mark as received' }).click();
    await staff.dialog().getByRole('button', { name: 'Mark as received' }).click();
    await staff.page.getByRole('button', { name: 'Refund', exact: true }).click();
    await staff.dialog().getByLabel('Reason').fill('Returned item');
    await staff.dialog().getByRole('button', { name: 'Refund', exact: true }).click();
    // Moving money asks for the password again.
    await staff.page.getByRole('dialog', { name: 'Confirm it is you' }).getByLabel('Password', { exact: true }).fill('Luxora-demo-2026');
    await staff.page.getByRole('button', { name: 'Continue' }).click();
    await expect.poll(async () => (await staff.call<AdminOrderDetail>('GET', `/admin/orders/${order!.id}`)).body.status).toBe('REFUNDED');

    await page.reload();
    await expect(page.getByRole('main').getByText('Refunded').first()).toBeVisible();
  });

  test('a customer swaps an item for another colour, and staff send the replacement', async ({ page, shop, another }) => {
    await shop.signIn(shopperEmail('exchange'));
    const [bought, wanted] = (await shop.product('auralis-aura-one')).variants.filter((v) => v.available > 0);
    const order = await shop.placeOrder('auralis-aura-one', {}, bought!.id);
    expect((await shop.call('POST', `/orders/${order.id}/confirm-cod`)).status).toBe(200);
    const staff = await another();
    await staff.signIn(STAFF.orders);
    for (const body of [{ status: 'PROCESSING' }, { status: 'PACKED' }, { status: 'SHIPPED', carrier: 'BlueDart', trackingNumber: 'BD100200' }, { status: 'OUT_FOR_DELIVERY' }, { status: 'DELIVERED', codCollected: true }]) {
      const moved = await staff.call('PATCH', `/admin/orders/${order.id}/status`, body);
      expect(moved.status, `${body.status}: ${JSON.stringify(moved.body)}`).toBe(200);
    }
    const stock = async () => (await shop.product('auralis-aura-one')).variants.find((v) => v.id === wanted!.id)!;
    expect((await stock()).available).toBeGreaterThan(0);

    await shop.open(`/account/orders/${order.id}`);
    await page.getByRole('button', { name: 'Return or exchange' }).click();
    const dialog = shop.dialog();
    await dialog.getByText('Swap it').click();
    await dialog.getByLabel('Swap for').selectOption(wanted!.id);
    await dialog.getByLabel('Why?').selectOption({ index: 1 });
    await dialog.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByRole('main').getByRole('heading', { name: 'Exchange', exact: true })).toBeVisible();

    await staff.open(`/admin/orders/${order.id}`);
    for (const step of ['Approve', 'Mark as received', 'Send replacement']) {
      await staff.page.getByRole('main').getByRole('button', { name: step }).click();
      if (step === 'Send replacement') {
        // The courier details are needed, so an empty form is refused.
        await staff.dialog().getByRole('button', { name: step }).click();
        await expect(staff.dialog().getByLabel('Carrier')).toHaveAttribute('aria-invalid', 'true');
        await staff.dialog().getByLabel('Carrier').fill('BlueDart');
        await staff.dialog().getByLabel('Tracking number').fill('BD100201');
      }
      await staff.dialog().getByRole('button', { name: step }).click();
      await expect(staff.dialog()).toBeHidden();
    }
    const done = (await staff.call<AdminOrderDetail>('GET', `/admin/orders/${order.id}`)).body;
    expect(done.returns[0]).toMatchObject({ type: 'EXCHANGE', status: 'COMPLETED' });
    expect(done.shipments.some((s) => s.kind === 'REPLACEMENT' && s.trackingNumber === 'BD100201')).toBe(true);
    await page.reload();
    await expect(page.getByRole('main').getByText('BD100201').first()).toBeVisible();
  });

  test('the invoice is a PDF for the buyer only', async ({ shop, another }) => {
    await shop.signIn('customer@luxora.test');
    const orders = (await shop.call('GET', '/orders?pageSize=20')).body.items as OrderDetail[];
    const paid = orders.find((o) => o.status === 'DELIVERED' || o.status === 'RETURN_REQUESTED' || o.status === 'REFUNDED')!;
    const pdf = await shop.page.context().request.get(`/api/v1/orders/${paid.id}/invoice`);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toContain('application/pdf');
    expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
    const stranger = await another();
    await stranger.signIn(shopperEmail('tracking'));
    expect((await stranger.call('GET', `/orders/${paid.id}/invoice`)).status).toBe(404);
  });

  test('a buyer reviews the product, and it appears once staff publish it', async ({ page, shop, another }) => {
    await shop.signIn('customer@luxora.test');
    const orders = (await shop.call('GET', '/orders?pageSize=20')).body.items as OrderDetail[];
    let slug = '';
    for (const row of orders) for (const item of (await shop.call<OrderDetail>('GET', `/orders/${row.id}`)).body.items) if (item.canReview) slug ||= item.slug;
    expect(slug).toBeTruthy();
    await shop.open(`/product/${slug}#reviews`);
    await page.getByRole('button', { name: 'Write a review' }).click();
    const dialog = shop.dialog();
    await dialog.getByRole('button', { name: /send|submit|post/i }).click();
    await expect(dialog.getByLabel('Title')).toHaveAttribute('aria-invalid', 'true');
    await dialog.getByRole('radio', { name: /^5 of 5/ }).check({ force: true });
    await dialog.getByLabel('Title').fill('Better every week');
    await dialog.getByLabel('Your review').fill('I use it every day and it has not let me down once. The finish still looks new.');
    // A text file with a picture's name is refused. A real picture is kept, and shown as a preview.
    await dialog.getByLabel('Add photos').setInputFiles({ name: 'desk.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
    await expect(dialog.getByRole('status').getByText(/photo|picture|image/i)).toBeVisible();
    await dialog.getByRole('button', { name: 'Dismiss' }).click();
    await dialog.getByLabel('Add photos').setInputFiles(PHOTO);
    await expect(dialog.getByRole('button', { name: 'Remove photo 1' })).toBeVisible();
    await dialog.getByRole('button', { name: /send|submit|post/i }).click();
    await expect(page.getByText(/Your review appears once we have checked it/)).toBeVisible();
    await page.reload();
    await expect(page.getByRole('main').getByText('Better every week')).toBeHidden();

    const staff = await another();
    await staff.signIn(STAFF.support);
    await staff.open('/admin/reviews?status=PENDING');
    const card = staff.page.getByRole('listitem').filter({ hasText: 'Better every week' });
    await card.getByRole('button', { name: 'Publish' }).click();
    await expect(card).toBeHidden();
    await expect.poll(async () => (await shop.call('GET', `/products/${slug}/reviews`)).body.items.some((r: { title: string }) => r.title === 'Better every week')).toBe(true);
    await page.reload();
    const photo = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Better every week' }).getByRole('img', { name: /photo/i }).first();
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => photo.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  });
});
