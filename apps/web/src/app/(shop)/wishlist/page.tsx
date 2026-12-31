import type { Metadata } from 'next';
import { Page, PageHead } from '@/components/layout/page-head';
import { WishlistView } from '@/components/product/wishlist-view';

export const metadata: Metadata = { title: 'Wishlist', robots: { index: false } };

export default function WishlistPage() {
  return (
    <Page>
      <PageHead title="Wishlist" crumbs={[{ name: 'Wishlist' }]} />
      <WishlistView />
    </Page>
  );
}
