'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ProductListing } from '@luxora/shared-types';
import { api } from '@/lib/api';
import { idsIn, rememberViewed, storedViews } from '@/lib/viewed';
import { Section } from '../home/section';
import { Rail } from '../ui/rail';
import { ProductCard } from './product-card';

/** Nothing changes this list while the page is open. */
const never = () => () => {};

export function RecentlyViewed({ current }: { current?: string }) {
  const stored = useSyncExternalStore(never, storedViews, () => null);
  const ids = useMemo(() => idsIn(stored).filter((id) => id !== current), [stored, current]);
  useEffect(() => {
    if (current) rememberViewed(current);
  }, [current]);
  const { data } = useQuery({ queryKey: ['viewed', ids], enabled: ids.length > 0, queryFn: () => api<ProductListing>(`/products?ids=${ids.join(',')}&pageSize=12`), staleTime: 60_000 });
  const products = ids.flatMap((id) => data?.items.find((p) => p.id === id) ?? []);
  if (!products.length) return null;
  return <Section label="Recently viewed"><Rail title="Recently viewed">{products.map((p) => <ProductCard key={p.id} product={p} />)}</Rail></Section>;
}
