import type { Metadata } from 'next';
import { Page, PageHead } from '@/components/layout/page-head';
import { fetchListing, Listing } from '@/components/shop/listing';
import { activeCount, readFilters } from '@/lib/filters';

export async function generateMetadata({ searchParams }: PageProps<'/shop'>): Promise<Metadata> {
  const f = readFilters(await searchParams);
  return {
    title: f.q ? `Search: ${f.q}` : 'Shop',
    description: 'Audio, phones, laptops, watches, gaming, fashion and home pieces, with filters that keep up with you.',
    alternates: { canonical: '/shop' },
    // Endless filter combinations help nobody in a search index.
    ...((f.q || activeCount(f)) && { robots: { index: false, follow: true } }),
  };
}

export default async function ShopPage({ searchParams }: PageProps<'/shop'>) {
  const filters = readFilters(await searchParams);
  const sort = filters.q ? 'relevance' : 'popular';
  const data = await fetchListing(filters, {}, sort);
  return (
    <Page>
      <PageHead title={filters.q ? `Results for “${filters.q}”` : 'Shop'} crumbs={[{ name: 'Shop' }]}>{!filters.q && 'Everything we carry, in one place.'}</PageHead>
      <Listing data={data} filters={filters} path="/shop" defaultSort={sort} />
    </Page>
  );
}
