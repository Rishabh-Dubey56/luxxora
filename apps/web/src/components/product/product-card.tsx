'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Eye, LoaderCircle, ShoppingBag } from 'lucide-react';
import type { ProductCard as Product } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { useAddToCart } from '@/lib/queries';
import { useUi } from '@/lib/ui-store';
import { Badge, Price, Rating } from '../ui/bits';
import { off } from '../ui/button';
import { Tilt } from './tilt';
import { WishButton } from './wish-button';

const SIZES = '(min-width: 1280px) 20rem, (min-width: 1024px) 24vw, (min-width: 640px) 33vw, 50vw';

export function ProductCard({ product: p, sizes = SIZES, priority, className }: { product: Product; sizes?: string; priority?: boolean; className?: string }) {
  const add = useAddToCart();
  const view = useUi((s) => s.view);
  const pick = () => (p.defaultVariantId && p.inStock ? add.mutate({ variantId: p.defaultVariantId }) : view(p.slug));
  const pickLabel = p.defaultVariantId ? 'Add to cart' : 'Choose options';
  const action = 'grid h-10 place-items-center rounded-full bg-bg/80 text-fg backdrop-blur transition-colors hover:bg-fill hover:text-white off:opacity-60';

  return (
    <article className={cn('group relative flex min-w-0 flex-col', className)}>
      <Tilt>
        <div className="plinth aspect-[5/6] overflow-hidden rounded-lg border border-line bg-surface transition-[border-color] duration-300 group-hover:border-line-strong">
          {p.image && (
            <Image src={p.image.url} alt={p.image.alt} fill sizes={sizes} priority={priority} className={cn('object-contain p-[9%] pb-[13%] transition-[opacity,scale,translate] duration-500 ease-out group-hover:-translate-y-1.5 group-hover:scale-[1.04]', p.hoverImage && 'group-hover:opacity-0', !p.inStock && 'opacity-45')} />
          )}
          {p.hoverImage && p.inStock && (
            <Image src={p.hoverImage.url} alt="" fill sizes={sizes} loading="lazy" className="object-contain p-[9%] pb-[13%] opacity-0 transition-[opacity,scale,translate] duration-500 ease-out group-hover:-translate-y-1.5 group-hover:scale-[1.04] group-hover:opacity-100" />
          )}
          <div className="absolute top-3 left-3 flex flex-col items-start gap-1.5">
            {!p.inStock ? <Badge tone="veil">Sold out</Badge> : p.discountPct > 0 ? <Badge tone="solid" className="nums">{p.discountPct}% off</Badge> : p.isNew ? <Badge tone="veil">New</Badge> : null}
          </div>
        </div>
      </Tilt>
      <WishButton productId={p.id} name={p.name} className="absolute top-2 right-2 z-10 bg-bg/40 backdrop-blur" />
      <div className="mt-3.5 flex flex-1 flex-col px-0.5">
        <div className="flex items-center justify-between gap-2 text-sm text-muted">
          <span className="truncate">{p.brand.name}</span>
          <Rating value={p.ratingAvg} count={p.ratingCount} className="shrink-0" />
        </div>
        <h3 className="mt-1 text-[1.02rem] leading-snug tracking-tight">
          <Link href={`/product/${p.slug}`} className="after:absolute after:inset-0">{p.name}</Link>
        </h3>
        <Price price={p.price} compareAt={p.compareAtPrice} from={p.priceVaries} className="mt-1.5" />
        <div className="mt-3 flex items-center justify-between gap-2">
          <ul className="flex items-center gap-1.5" aria-label="Colours">
            {p.colors.slice(0, 4).map((c) => <li key={c.name} title={c.name} className="size-3.5 rounded-full border border-white/25" style={{ background: c.hex }}><span className="sr-only">{c.name}</span></li>)}
          </ul>
          <div className="relative z-10 flex gap-1.5">
            <button type="button" onClick={() => view(p.slug)} aria-label={`Quick view of ${p.name}`} title="Quick view" className={cn(action, 'w-10 border border-line')}><Eye className="size-4.5" aria-hidden /></button>
            <button type="button" onClick={pick} disabled={!p.inStock} {...off(add.isPending)} aria-label={`${pickLabel}: ${p.name}`} title={pickLabel} className={cn(action, 'w-10 border border-line')}>
              {add.isPending ? <LoaderCircle className="size-4.5 animate-spin" aria-hidden /> : <ShoppingBag className="size-4.5" aria-hidden />}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export function ProductCardSkeleton() {
  return (
    <div aria-hidden>
      <div className="skeleton aspect-[5/6] rounded-lg" />
      <div className="skeleton mt-4 h-3.5 w-1/3" />
      <div className="skeleton mt-2.5 h-4.5 w-4/5" />
      <div className="skeleton mt-2.5 h-4 w-1/2" />
    </div>
  );
}

export const gridClass = 'grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-5 md:grid-cols-3 xl:grid-cols-4';
export const ProductGrid = ({ products, className }: { products: Product[]; className?: string }) => (
  <ul className={cn(gridClass, className)}>
    {products.map((p, i) => <li key={p.id} className="flex min-w-0 [&>*]:flex-1"><ProductCard product={p} priority={i < 4} /></li>)}
  </ul>
);
