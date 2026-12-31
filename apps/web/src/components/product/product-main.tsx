'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { RETURN_WINDOW_DAYS, type ProductDetail, type VariantDto } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { useAddToCart } from '@/lib/queries';
import { Price, Rating } from '../ui/bits';
import { Button } from '../ui/button';
import { BuyBox, leadVariant } from './buy-box';
import { Gallery } from './gallery';
import { imagesFor } from './images';

export function ProductMain({ product: p }: { product: ProductDetail }) {
  const [variant, setVariant] = useState<VariantDto | undefined>(() => leadVariant(p));
  const images = useMemo(() => imagesFor(p, variant), [p, variant]);
  const box = useRef<HTMLDivElement>(null);
  const [past, setPast] = useState(false);
  const add = useAddToCart();

  // On a phone the button scrolls away quickly, so a slim bar takes over once it has.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new IntersectionObserver(([entry]) => setPast(!entry!.isIntersecting && entry!.boundingClientRect.top < 0));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const promises = [
    { Icon: Truck, text: 'Delivered across India. Dates and fees show at checkout.' },
    { Icon: RotateCcw, text: p.isReturnable ? `Returns and exchanges within ${RETURN_WINDOW_DAYS} days of delivery` : 'This item cannot be returned unless it arrives damaged' },
    { Icon: ShieldCheck, text: 'Pay by UPI, card, netbanking or wallet, or in cash on delivery' },
  ];
  return (
    <div className="grid gap-10 lg:grid-cols-[1.12fr_1fr] lg:gap-16">
      {/* In a low window the lower edge stays in view instead of the upper one, with the small pictures and "View in 3D". */}
      <div className="min-w-0 lg:sticky lg:top-[min(calc(var(--header-h)+1.5rem),calc(100svh-50rem))] lg:self-start"><Gallery images={images} modelUrl={p.modelUrl} name={p.name} /></div>
      <div className="min-w-0">
        <Link href={`/shop?brand=${p.brand.slug}`} className="font-semibold text-neon hover:underline">{p.brand.name}</Link>
        <h1 className="mt-2 text-title">{p.name}</h1>
        {p.ratingCount > 0 && <a href="#reviews" className="mt-3 inline-block hover:underline"><Rating value={p.ratingAvg} count={p.ratingCount} className="text-base" /></a>}
        <p className="mt-4 mb-8 text-lg text-fg/75">{p.tagline}</p>
        <div ref={box}><BuyBox product={p} variant={variant} onVariant={setVariant} /></div>
        <ul className="mt-8 space-y-3.5 border-t border-line pt-7">
          {promises.map(({ Icon, text }) => <li key={text} className="flex items-start gap-3.5 text-fg/80"><Icon className="mt-0.5 size-5 shrink-0 text-neon" aria-hidden />{text}</li>)}
        </ul>
        {variant && <p className="nums mt-6 text-sm text-muted">SKU {variant.sku}</p>}
      </div>
      {variant && (
        <div inert={!past} className={cn('glass fixed inset-x-3 bottom-3 z-(--z-raised) flex items-center justify-between gap-4 rounded-full py-2 pr-2 pl-6 transition-[translate,opacity] duration-300 lg:hidden', !past && 'translate-y-24 opacity-0')}>
          <Price price={variant.price} className="text-lg" />
          <Button loading={add.isPending} disabled={!variant.available} onClick={() => add.mutate({ variantId: variant.id })}>{variant.available ? 'Add to cart' : 'Sold out'}</Button>
        </div>
      )}
    </div>
  );
}
