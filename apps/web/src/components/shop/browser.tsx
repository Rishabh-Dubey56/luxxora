'use client';

import { useOptimistic, useState, useTransition, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { SlidersHorizontal, X } from 'lucide-react';
import { SORTS, type ProductSort } from '@luxora/validation';
import type { Facets } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { activeCount, SORT_LABELS, withQuery, type Filters } from '@/lib/filters';
import { plural, rupees } from '@/lib/format';
import { Button } from '../ui/button';
import { Sheet } from '../ui/dialog';
import { Select } from '../ui/form';
import { FilterPanel } from './filter-panel';

const CLEARED: Partial<Filters> = { category: [], brand: [], minPrice: undefined, maxPrice: undefined, rating: undefined, discount: undefined, inStock: undefined };

/**
 * Filters, chips and order around a grid the server renders. Every change is a new address, so results can
 * be shared, bookmarked and stepped through with the back button.
 */
export function ProductBrowser({ filters, facets, total, defaultSort, hideCategories, children }: { filters: Filters; facets: Facets; total: number; defaultSort: ProductSort; hideCategories?: boolean; children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  // A box ticks at once. The products follow when the server has answered.
  const [f, show] = useOptimistic(filters);
  const [open, setOpen] = useState(false);
  const change = (patch: Partial<Filters>) =>
    start(() => {
      const next = { ...f, page: 1, ...patch };
      show(next);
      router.push(withQuery(path, next), { scroll: false });
    });
  const count = activeCount(f);
  const nameOf = (list: { slug: string; name: string }[], slug: string) => list.find((o) => o.slug === slug)?.name ?? slug;
  const chips: { label: string; clear: Partial<Filters> }[] = [
    ...(hideCategories ? [] : f.category.map((s) => ({ label: nameOf(facets.categories, s), clear: { category: f.category.filter((x) => x !== s) } }))),
    ...f.brand.map((s) => ({ label: nameOf(facets.brands, s), clear: { brand: f.brand.filter((x) => x !== s) } })),
    ...(f.minPrice !== undefined || f.maxPrice !== undefined ? [{ label: f.maxPrice === undefined ? `From ${rupees(f.minPrice!)}` : f.minPrice === undefined ? `Up to ${rupees(f.maxPrice)}` : `${rupees(f.minPrice)} to ${rupees(f.maxPrice)}`, clear: { minPrice: undefined, maxPrice: undefined } }] : []),
    ...(f.rating ? [{ label: `${f.rating} stars and up`, clear: { rating: undefined } }] : []),
    ...(f.discount ? [{ label: f.discount === 1 ? 'On offer' : `${f.discount}% off or more`, clear: { discount: undefined } }] : []),
    ...(f.inStock ? [{ label: 'In stock', clear: { inStock: undefined } }] : []),
  ];
  const panel = <FilterPanel facets={facets} filters={f} onChange={change} hideCategories={hideCategories} />;

  return (
    <div className="grid gap-x-10 lg:grid-cols-[15.5rem_1fr]">
      <aside aria-label="Filters" className="hidden lg:block"><div className="sticky top-[calc(var(--header-h)+1.5rem)] max-h-[calc(100dvh-var(--header-h)-3rem)] overflow-y-auto pr-3 pb-4">{panel}</div></aside>
      <div className="min-w-0">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <Button variant="outline" className="lg:hidden" onClick={() => setOpen(true)}><SlidersHorizontal className="size-4" aria-hidden />Filters{count > 0 && <span className="nums grid size-5 place-items-center rounded-full bg-fill text-xs">{count}</span>}</Button>
          <p role="status" className="nums text-muted max-lg:order-last max-lg:w-full">{plural(total, 'product')}</p>
          <label className="ml-auto flex items-center gap-3">
            <span className="text-sm whitespace-nowrap text-muted max-sm:sr-only">Sort by</span>
            <Select value={f.sort ?? defaultSort} onChange={(e) => change({ sort: e.target.value === defaultSort ? undefined : (e.target.value as ProductSort) })} className="h-11 min-w-44 rounded-full">
              {SORTS.filter((s) => s !== 'relevance' || f.q).map((s) => <option key={s} value={s}>{SORT_LABELS[s]}</option>)}
            </Select>
          </label>
        </div>
        {chips.length > 0 && (
          <ul aria-label="Active filters" className="mb-7 flex flex-wrap items-center gap-2">
            {chips.map((c) => (
              <li key={c.label}><button type="button" onClick={() => change(c.clear)} aria-label={`Remove filter: ${c.label}`} className="inline-flex h-9 items-center gap-2 rounded-full border border-line-strong bg-primary/16 pr-3 pl-4 text-sm font-medium hover:bg-primary/30">{c.label}<X className="size-3.5" aria-hidden /></button></li>
            ))}
            <li><button type="button" onClick={() => change(CLEARED)} className="h-9 px-3 text-sm font-semibold text-neon hover:underline">Clear all</button></li>
          </ul>
        )}
        <div aria-busy={pending} className={cn('transition-opacity duration-200', pending && 'pointer-events-none opacity-45')}>{children}</div>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} side="left" title="Filters" footer={<div className="flex gap-3"><Button variant="outline" className="flex-1" disabled={!count} onClick={() => change(CLEARED)}>Clear all</Button><Button className="flex-1" loading={pending} onClick={() => setOpen(false)}>Show {plural(total, 'product')}</Button></div>}>
        <div className="px-6 pt-2 pb-6">{panel}</div>
      </Sheet>
    </div>
  );
}
