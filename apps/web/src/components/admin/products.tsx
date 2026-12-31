'use client';

import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { Plus, Sparkles, Tag } from 'lucide-react';
import type { AdminProductRow, BrandDto } from '@luxora/shared-types';
import { api } from '@/lib/api';
import { plural, rupees } from '@/lib/format';
import { ButtonLink } from '../ui/button';
import { useCategories } from './fields';
import { AdminHead, AdminList, RowLink } from './kit';
import { useCan } from './shell';
import { PRODUCT_STATUS, ProductState } from './status';

export const useBrands = () => useQuery({ queryKey: ['admin', '/brands/all'], queryFn: () => api<BrandDto[]>('/brands/all'), staleTime: 60_000 });

export function ProductsAdmin() {
  const can = useCan();
  const { data: categories = [] } = useCategories();
  const { data: brands = [] } = useBrands();
  const add = can('products:write') && <ButtonLink href="/admin/products/new"><Plus className="size-4.5" aria-hidden />Add product</ButtonLink>;
  return (
    <>
      <AdminHead title="Products" aside={add} />
      <AdminList<AdminProductRow>
        path="/admin/products"
        label="Products"
        search="Search name or SKU"
        filters={[
          { name: 'status', label: 'Any status', options: Object.entries(PRODUCT_STATUS).map(([k, [text]]) => [k, text] as const) },
          { name: 'categoryId', label: 'Any category', options: categories.flatMap((c) => [[c.id, c.name] as const, ...c.children.map((k) => [k.id, `${c.name}: ${k.name}`] as const)]) },
          { name: 'brandId', label: 'Any brand', options: brands.map((b) => [b.id, b.name] as const) },
        ]}
        empty={{ icon: Tag, title: 'No products yet', text: 'Add the first one to open the shop.', action: add || undefined }}
        columns={[
          { head: 'Product', cell: (p) => <span className="flex items-center gap-3.5"><span className="plinth relative size-12 shrink-0 rounded-md bg-card" aria-hidden>{p.image && <Image src={p.image} alt="" fill sizes="48px" className="object-contain p-1" />}</span><span className="min-w-0"><RowLink href={`/admin/products/${p.id}`}>{p.name}</RowLink><span className="flex items-center gap-2 text-sm text-muted">{p.brand}{p.isFeatured && <><Sparkles className="size-3.5 text-neon" aria-hidden /><span className="sr-only">Featured</span></>}</span></span></span> },
          { head: 'Category', cell: (p) => p.category, className: 'hidden lg:table-cell text-muted' },
          { head: 'Status', cell: (p) => <ProductState status={p.status} />, className: 'hidden sm:table-cell' },
          { head: 'Stock', cell: (p) => <><span className={p.stock ? '' : 'font-semibold text-bad'}>{p.stock.toLocaleString('en-IN')}</span><span className="block text-sm text-muted">{plural(p.variantCount, 'option')}</span></>, num: true },
          { head: 'Sold', cell: (p) => p.soldCount.toLocaleString('en-IN'), num: true, className: 'hidden md:table-cell' },
          { head: 'Price', cell: (p) => rupees(p.price), num: true },
        ]}
      />
    </>
  );
}
