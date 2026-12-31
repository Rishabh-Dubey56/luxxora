'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import type { ProductDetail, VariantDto } from '@luxora/shared-types';
import { api, messageOf } from '@/lib/api';
import { useUi } from '@/lib/ui-store';
import { ErrorState, Rating, Skeleton } from '../ui/bits';
import { Button } from '../ui/button';
import { Modal } from '../ui/dialog';
import { BuyBox, leadVariant } from './buy-box';
import { imagesFor } from './images';

function Body({ product: p }: { product: ProductDetail }) {
  const [variant, setVariant] = useState<VariantDto | undefined>(() => leadVariant(p));
  const main = imagesFor(p, variant)[0];
  return (
    <div className="grid md:grid-cols-[1fr_1.05fr]">
      <div className="plinth relative aspect-square md:aspect-auto md:min-h-[32rem]">
        {main && <Image key={main.url} src={main.url} alt={main.alt} fill sizes="(min-width: 768px) 28rem, 100vw" className="object-contain p-[10%] pb-[14%]" />}
      </div>
      <div className="p-6 md:p-8 md:pt-10">
        <p className="text-sm text-muted">{p.brand.name}</p>
        <h3 className="mt-1 text-heading">{p.name}</h3>
        <Rating value={p.ratingAvg} count={p.ratingCount} className="mt-2" />
        <p className="mt-3 mb-6 text-fg/80">{p.tagline}</p>
        <BuyBox product={p} variant={variant} onVariant={setVariant} compact />
      </div>
    </div>
  );
}

export function QuickView() {
  const slug = useUi((s) => s.quickView);
  const view = useUi((s) => s.view);
  const { data, error, refetch } = useQuery({ queryKey: ['product', slug], enabled: !!slug, queryFn: () => api<ProductDetail>(`/products/${slug}`), staleTime: 30_000 });
  return (
    <Modal open={!!slug} onClose={() => view(null)} title={data ? `Quick view of ${data.name}` : 'Quick view'} hideTitle className="w-[min(58rem,calc(100vw-2rem))]">
      {error ? (
        <ErrorState message={messageOf(error)} retry={<Button onClick={() => void refetch()}>Try again</Button>} />
      ) : data ? (
        <Body key={data.id} product={data} />
      ) : (
        <div className="grid gap-6 p-6 md:grid-cols-2"><Skeleton className="aspect-square" /><div className="space-y-4 pt-8"><Skeleton className="h-8 w-3/4" /><Skeleton className="h-6 w-1/3" /><Skeleton className="h-24" /><Skeleton className="h-13" /></div></div>
      )}
    </Modal>
  );
}
