import type { Metadata } from 'next';
import { BRAND } from '@luxora/shared-types';
import { Page, PageHead } from '@/components/layout/page-head';
import { fetchListing, Listing } from '@/components/shop/listing';
import { readFilters } from '@/lib/filters';

export const metadata: Metadata = { title: 'New Arrivals', description: `The latest pieces to join ${BRAND.name}, newest first.`, alternates: { canonical: '/new-arrivals' } };

export default async function NewArrivalsPage({ searchParams }: PageProps<'/new-arrivals'>) {
  const filters = readFilters(await searchParams);
  const data = await fetchListing(filters, {}, 'newest');
  return (
    <Page>
      <PageHead title="New arrivals" crumbs={[{ name: 'New arrivals' }]}>Newest first. If you saw it here, you saw it early.</PageHead>
      <Listing data={data} filters={filters} path="/new-arrivals" defaultSort="newest" />
    </Page>
  );
}
