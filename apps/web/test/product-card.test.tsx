import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProductCard } from '@/components/product/product-card';
import { useUi } from '@/lib/ui-store';
import { card, cart, on, refuse, sent, show } from './support';

const empty = () => ({ items: [], productIds: [] });

describe('product card', () => {
  it('shows the name, brand, both prices, the saving and the rating', () => {
    on('GET /wishlist', empty);
    show(<ProductCard product={card()} />);
    expect(screen.getByRole('link', { name: 'Aura One Wireless Headphones' })).toHaveAttribute('href', '/product/auralis-aura-one');
    expect(screen.getByRole('img', { name: 'Aura One in black' })).toBeInTheDocument();
    for (const text of ['Auralis', '₹24,999', '₹29,999', '16% off', '4.7']) expect(screen.getByText(text, { exact: false })).toBeInTheDocument();
  });

  it('adds a product with one option straight to the cart, and asks first when there are several', async () => {
    on('GET /wishlist', empty);
    on('POST /cart/items', () => cart());
    const { user, unmount } = show(<ProductCard product={card()} />);
    await user.click(screen.getByRole('button', { name: 'Add to cart: Aura One Wireless Headphones' }));
    await waitFor(() => expect(useUi.getState().cartOpen).toBe(true));
    expect(sent('POST /cart/items')[0]?.body).toEqual({ variantId: 'v1' });
    unmount();
    const again = show(<ProductCard product={card({ defaultVariantId: null })} />);
    await again.user.click(screen.getByRole('button', { name: /^Choose options/ }));
    expect(useUi.getState().quickView).toBe('auralis-aura-one');
    expect(sent('POST /cart/items')).toHaveLength(1);
  });

  it('marks a sold-out product and does not let anyone add it', () => {
    on('GET /wishlist', empty);
    show(<ProductCard product={card({ inStock: false })} />);
    expect(screen.getByText('Sold out')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Add to cart/ })).toBeDisabled();
  });

  it('fills the heart at once, and empties it again when the server refuses', async () => {
    let refused = false;
    on('GET /wishlist', empty);
    on('POST /wishlist', () => (refused ? refuse(404, 'NOT_FOUND', 'That product is gone') : { items: [], productIds: ['p1'] }));
    on('DELETE /wishlist/p1', empty);
    const { user } = show(<ProductCard product={card()} />);
    const save = () => screen.getByRole('button', { name: 'Save Aura One Wireless Headphones to wishlist' });
    const remove = () => screen.findByRole('button', { name: 'Remove Aura One Wireless Headphones from wishlist' });
    await waitFor(() => expect(sent('GET /wishlist')).toHaveLength(1));
    await user.click(save());
    expect(await remove()).toHaveAttribute('aria-pressed', 'true');
    await waitFor(async () => expect(await remove()).toBeEnabled());
    await user.click(await remove());
    await waitFor(() => expect(save()).toBeEnabled());
    refused = true;
    await user.click(save());
    expect(await screen.findByText('That product is gone')).toBeInTheDocument();
    expect(save()).toHaveAttribute('aria-pressed', 'false');
  });
});
