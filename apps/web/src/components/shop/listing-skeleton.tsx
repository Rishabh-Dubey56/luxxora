import { Page } from '../layout/page-head';
import { gridClass, ProductCardSkeleton } from '../product/product-card';
import { Skeleton } from '../ui/bits';

/** The shape of a product list while its data loads. */
export function ListingSkeleton() {
  return (
    <Page>
      <div role="status" className="sr-only">Loading products</div>
      <Skeleton className="mt-9 mb-14 h-13 w-56" />
      <div className="grid gap-10 lg:grid-cols-[15rem_1fr]">
        <div className="hidden space-y-4 lg:block">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-9" />)}</div>
        <div className={gridClass}>{Array.from({ length: 6 }, (_, i) => <ProductCardSkeleton key={i} />)}</div>
      </div>
    </Page>
  );
}
