import { PackageSearch } from 'lucide-react';
import type { ProductListing } from '@luxora/shared-types';
import type { ProductSort } from '@luxora/validation';
import { toQuery, withQuery, type Filters } from '@/lib/filters';
import { serverApi } from '@/lib/server-api';
import { ProductGrid } from '../product/product-card';
import { EmptyState, Pagination } from '../ui/bits';
import { ButtonLink } from '../ui/button';
import { ProductBrowser } from './browser';

export const fetchListing = (f: Filters, fixed: Partial<Filters> = {}, sort: ProductSort = 'popular') => serverApi<ProductListing>(`/products?${toQuery({ ...f, ...fixed, sort: f.sort ?? sort, page: f.page })}`);

/** The product grid with its filters. Shared by the shop, category and new arrivals pages. */
export function Listing({ data, filters: f, path, defaultSort = 'popular', hideCategories }: { data: ProductListing; filters: Filters; path: string; defaultSort?: ProductSort; hideCategories?: boolean }) {
  return (
    <ProductBrowser filters={f} facets={data.facets} total={data.total} defaultSort={defaultSort} hideCategories={hideCategories}>
      {data.items.length > 0 ? (
        <>
          <ProductGrid products={data.items} />
          <div className="mt-14"><Pagination page={data.page} pageCount={data.pageCount} href={(page) => withQuery(path, { ...f, page })} /></div>
        </>
      ) : (
        <EmptyState icon={PackageSearch} title="Nothing matches" action={<ButtonLink href={path} variant="outline">Clear search and filters</ButtonLink>}>
          {f.q ? `We found nothing for “${f.q}”. Check the spelling, or try a broader word.` : 'Loosen a filter or two and more will show up here.'}
        </EmptyState>
      )}
    </ProductBrowser>
  );
}
