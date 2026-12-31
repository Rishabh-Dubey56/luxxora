import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CartDrawer } from '@/components/cart/cart-drawer';
import { CartView } from '@/components/cart/cart-view';
import { useUi } from '@/lib/ui-store';
import { cart, line, on, refuse, sent, show } from './support';

describe('cart', () => {
  it('says when it is empty and where to go next', async () => {
    on('GET /cart', () => cart({ lines: [] }));
    show(<CartView />);
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start shopping' })).toHaveAttribute('href', '/shop');
  });

  it('offers another try when the server cannot be reached', async () => {
    let up = false;
    on('GET /cart', () => (up ? cart() : refuse(500, 'INTERNAL', 'Something went wrong on our side')));
    const { user } = show(<CartView />);
    await user.click(await screen.findByRole('button', { name: 'Try again' }).then((button) => ((up = true), button)));
    expect(await screen.findByText('Aura One Wireless Headphones')).toBeInTheDocument();
  });

  it('changes a quantity through the server and shows the server\'s total, up to the stock', async () => {
    on('GET /cart', () => cart());
    on('PATCH /cart/items/l1', ({ quantity }) => cart({ lines: [line({ quantity, lineTotal: String(24999 * quantity) })], total: '74997.00' }));
    const { user } = show(<CartView />);
    const picker = within(await screen.findByRole('group', { name: 'Quantity of Aura One Wireless Headphones' }));
    expect(picker.getByRole('button', { name: 'One fewer' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(picker.getByRole('button', { name: 'One more' }));
    await waitFor(() => expect(picker.getByRole('status')).toHaveTextContent('2'));
    await user.click(picker.getByRole('button', { name: 'One more' }));
    await waitFor(() => expect(picker.getByRole('status')).toHaveTextContent('3'));
    // At the limit the button is off, but it keeps the focus.
    expect(picker.getByRole('button', { name: 'One more' })).toHaveAttribute('aria-disabled', 'true');
    expect(picker.getByRole('button', { name: 'One more' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(sent('PATCH /cart/items/l1').map((r) => r.body)).toEqual([{ quantity: 2 }, { quantity: 3 }]);
    // Only the quantity is ever sent. Prices come back from the server.
    expect(within(screen.getByRole('region', { name: 'Summary' })).getAllByText('₹74,997').length).toBeGreaterThan(0);
  });

  it('explains a refused change and reads the cart again', async () => {
    on('GET /cart', () => cart());
    on('PATCH /cart/items/l1', () => refuse(409, 'OUT_OF_STOCK', 'Only 1 left'));
    const { user } = show(<CartView />);
    await user.click(await screen.findByRole('button', { name: 'One more' }));
    expect(await screen.findByText('Only 1 left')).toBeInTheDocument();
    await waitFor(() => expect(sent('GET /cart')).toHaveLength(2));
  });

  it('removes a line', async () => {
    on('GET /cart', () => cart());
    on('DELETE /cart/items/l1', () => cart({ lines: [] }));
    const { user } = show(<CartView />);
    await user.click(await screen.findByRole('button', { name: 'Remove Aura One Wireless Headphones' }));
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
  });

  it('will not go to checkout with something that is sold out', async () => {
    on('GET /cart', () => cart({ lines: [line({ issue: 'OUT_OF_STOCK', available: 0, maxQuantity: 0 })], hasIssues: true }));
    show(<CartView />);
    expect(await screen.findByText('Sold out')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Checkout' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Checkout' })).not.toBeInTheDocument();
  });

  it('shows a price that moved since the item was added', async () => {
    on('GET /cart', () => cart({ lines: [line({ previousPrice: '27999.00' })] }));
    show(<CartView />);
    expect(await screen.findByText('Price dropped from ₹27,999')).toBeInTheDocument();
  });
});

describe('coupon', () => {
  it('shows why a code was refused, then applies a good one and takes it off again', async () => {
    on('GET /cart', () => cart());
    on('POST /cart/coupon', ({ code }) => (code === 'WELCOME10' ? cart({ coupon: { code, description: '', discount: '2499.90' }, discount: '2499.90', total: '22499.10' }) : refuse(409, 'COUPON', 'This code has expired')));
    on('DELETE /cart/coupon', () => cart());
    const { user } = show(<CartView />);
    const field = await screen.findByLabelText('Coupon code');
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
    await user.type(field, 'summer{Enter}');
    expect(await screen.findByText('This code has expired')).toBeInTheDocument();
    expect(sent('POST /cart/coupon')[0]?.body).toEqual({ code: 'SUMMER' });
    await user.clear(field);
    expect(screen.queryByText('This code has expired')).not.toBeInTheDocument();
    await user.type(field, 'welcome10');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('₹22,499.10')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove coupon WELCOME10' }));
    expect(await screen.findByLabelText('Coupon code')).toBeInTheDocument();
  });
});

describe('cart drawer', () => {
  it('opens, shows how far free delivery is, and closes when a link is followed', async () => {
    on('GET /cart', () => cart({ freeShippingGap: '500.00' }));
    const { user } = show(<CartDrawer />);
    useUi.getState().show('cart');
    const drawer = await screen.findByRole('dialog', { name: 'Cart (1)' });
    expect(within(drawer).getByText('₹500')).toBeInTheDocument();
    await user.click(within(drawer).getByRole('link', { name: 'View cart' }));
    expect(useUi.getState().cartOpen).toBe(false);
  });
});
