import type { CategoryDto } from '@luxora/shared-types';
import { CartDrawer } from '@/components/cart/cart-drawer';
import { Footer } from '@/components/layout/footer';
import { Header } from '@/components/layout/header';
import { Search } from '@/components/layout/search';
import { QuickView } from '@/components/product/quick-view';
import { serverApi } from '@/lib/server-api';

export default async function ShopLayout({ children }: LayoutProps<'/'>) {
  // The menu is a convenience. If the API is down, the page's own error boundary explains it.
  const categories = await serverApi<CategoryDto[]>('/categories').catch(() => []);
  return (
    <>
      <Header categories={categories} />
      <main id="main" tabIndex={-1} className="min-h-[70dvh] outline-none">{children}</main>
      <Footer categories={categories} />
      <CartDrawer />
      <Search categories={categories} />
      <QuickView />
    </>
  );
}
