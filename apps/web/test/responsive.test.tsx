import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BannerDto, CategoryDto } from '@luxora/shared-types';
import { Hero } from '@/components/hero/hero';
import { MobileMenu } from '@/components/layout/mobile-menu';
import { Modal } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast';
import { useUi } from '@/lib/ui-store';
import { use3d } from '@/lib/use-3d';
import { media, nav } from './setup';
import { me, on, show } from './support';

const DESKTOP = '(min-width: 768px) and (prefers-reduced-motion: no-preference)';

/** Pretends that the computer has a graphics chip with this name. */
function graphics(name: string | null) {
  const gl = { getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1, loseContext() {} }), getParameter: () => name };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) => (kind === 'webgl2' && name ? gl : null)) as never);
}

describe('when live 3D runs', () => {
  beforeEach(() => {
    vi.stubGlobal('requestIdleCallback', (run: () => void) => (run(), 1));
    vi.stubGlobal('cancelIdleCallback', () => undefined);
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8, configurable: true });
  });

  it('runs on a large screen with a graphics chip', () => {
    media.add(DESKTOP);
    graphics('Apple M3');
    expect(renderHook(use3d).result.current).toMatchObject({ on: true, possible: true });
  });

  it('stays off on phones, with reduced motion, without WebGL and with software drawing', () => {
    graphics('Apple M3');
    expect(renderHook(use3d).result.current).toMatchObject({ on: false, possible: false });
    media.add(DESKTOP);
    for (const name of [null, 'Google SwiftShader', 'llvmpipe (LLVM 17)']) {
      graphics(name);
      expect(renderHook(use3d).result.current.on).toBe(false);
    }
  });

  it('keeps the choice a visitor made with the button', () => {
    media.add(DESKTOP);
    graphics('Apple M3');
    const first = renderHook(use3d);
    act(() => first.result.current.toggle());
    expect(first.result.current.on).toBe(false);
    first.unmount();
    expect(renderHook(use3d).result.current).toMatchObject({ on: false, possible: true });
  });
});

const category = (name: string): CategoryDto => ({ id: name, name, slug: name.toLowerCase(), description: '', imageUrl: null, productCount: 3, children: [] }) as unknown as CategoryDto;

describe('phone menu', () => {
  it('lists the pages and categories, marks the current one and closes when a link is used', async () => {
    nav.path = '/shop';
    const { user } = show(<MobileMenu categories={[category('Headphones'), category('Laptops')]} />);
    act(() => useUi.getState().show('menu'));
    const menu = await screen.findByRole('dialog', { name: 'Menu' });
    expect(within(menu).getAllByRole('link').map((l) => l.textContent)).toEqual(expect.arrayContaining(['Home', 'Shop', 'New Arrivals', 'Categories', 'About', 'Support', 'Headphones', 'Laptops', 'Sign in', 'Wishlist', 'Orders']));
    expect(within(menu).getByRole('link', { name: 'Shop' })).toHaveAttribute('aria-current', 'page');
    await user.click(within(menu).getByRole('link', { name: 'Laptops' }));
    expect(useUi.getState().menuOpen).toBe(false);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument());
  });

  it('shows the account to people who are signed in', async () => {
    on('GET /auth/me', () => me());
    show(<MobileMenu categories={[]} />, { signedIn: true });
    act(() => useUi.getState().show('menu'));
    expect(await screen.findByRole('link', { name: 'My account' })).toHaveAttribute('href', '/account');
  });
});

describe('hero', () => {
  const banner = (id: string, title: string): BannerDto => ({ id, title, eyebrow: 'Next-gen audio', subtitle: 'Immersive sound.', ctaLabel: 'Shop Now', ctaHref: '/shop', secondaryLabel: 'Explore Collection', secondaryHref: '/categories', imageUrl: '/hero/a.webp', product: { id, slug: id, name: title, tagline: '', price: '24999.00', image: { id, url: '/products/a.webp', alt: title, isCutout: true, variantId: null }, modelUrl: null, highlights: ['Forty hours'], specs: [{ label: 'Battery', value: '40 hours' }] } }) as unknown as BannerDto;

  it('reads as one heading, works without WebGL, and changes with the product that is picked', async () => {
    graphics(null);
    const { user } = show(<Hero banners={[banner('aura', 'Wireless Headphones'), banner('orbit', 'Smart Watch')]} intro={false} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Wireless Headphones' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shop Now' })).toHaveAttribute('href', '/shop');
    expect(screen.queryByRole('button', { name: /3D/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Smart Watch' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Smart Watch' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Smart Watch' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('dialogs and messages', () => {
  it('shows a message inside the open dialog, where it can be read and dismissed, and keeps it after closing', async () => {
    function Page() {
      const [open, setOpen] = useState(true);
      return <Modal open={open} onClose={() => setOpen(false)} title="Quick view"><button data-autofocus type="button">First</button></Modal>;
    }
    const { user } = show(<Page />);
    const dialog = screen.getByRole('dialog', { name: 'Quick view' });
    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus();
    act(() => toast.ok('Saved to your wishlist'));
    expect(await within(dialog).findByText('Saved to your wishlist')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.getByText('Saved to your wishlist')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByText('Saved to your wishlist')).not.toBeInTheDocument());
  });

  it('keeps the words of a closed dialog while it leaves, and starts a form afresh when it opens again at once', async () => {
    function Page() {
      const [row, setRow] = useState<string | null>(null);
      return (
        <>
          <button type="button" onClick={() => setRow('Obsidian')}>Edit Obsidian</button>
          <button type="button" onClick={() => setRow('Pearl')}>Edit Pearl</button>
          <Modal open={!!row} onClose={() => setRow(null)} title={`Edit ${row}`}><input aria-label="Name" defaultValue={row ?? ''} /></Modal>
        </>
      );
    }
    const { user } = show(<Page />);
    await user.click(screen.getByRole('button', { name: 'Edit Obsidian' }));
    const first = screen.getByRole('dialog', { name: 'Edit Obsidian' });
    await user.type(within(first).getByLabelText('Name'), ' black');
    await user.click(within(first).getByRole('button', { name: 'Close' }));
    // On its way out: closed for everyone, but still itself.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(first).toHaveTextContent('Edit Obsidian');
    expect(first).toHaveAttribute('inert');
    await user.click(screen.getByRole('button', { name: 'Edit Pearl' }));
    expect(within(screen.getByRole('dialog', { name: 'Edit Pearl' })).getByLabelText('Name')).toHaveValue('Pearl');
    await waitFor(() => expect(first).not.toBeInTheDocument());
  });
});
