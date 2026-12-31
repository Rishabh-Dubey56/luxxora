import type { Metadata } from 'next';
import { CartView } from '@/components/cart/cart-view';
import { Page, PageHead } from '@/components/layout/page-head';

export const metadata: Metadata = { title: 'Cart', robots: { index: false } };

export default function CartPage() {
  return (
    <Page>
      <PageHead title="Your cart" crumbs={[{ name: 'Cart' }]} />
      <CartView />
    </Page>
  );
}
