'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Minus, Plus } from 'lucide-react';
import { MAX_QTY_PER_LINE, type ProductDetail, type VariantDto } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { rupees } from '@/lib/format';
import { useAddToCart } from '@/lib/queries';
import { useUi } from '@/lib/ui-store';
import { Badge, Price } from '../ui/bits';
import { Button, off } from '../ui/button';
import { Countdown } from './countdown';
import { WishButton } from './wish-button';

const uniq = <T,>(items: T[], key: (t: T) => string | null) => [...new Map(items.filter((i) => key(i)).map((i) => [key(i)!, i])).values()];

/** The variant to show first: the cheapest one that can be bought, like the product card. */
export const leadVariant = (p: ProductDetail): VariantDto | undefined =>
  [...p.variants].sort((a, b) => Number(b.available > 0) - Number(a.available > 0) || Number(a.price) - Number(b.price))[0];

export function QuantityPicker({ value, max, onChange, label = 'Quantity', disabled, busy, small }: { value: number; max: number; onChange: (n: number) => void; label?: string; disabled?: boolean; busy?: boolean; small?: boolean }) {
  const button = cn('grid place-items-center text-fg/80 hover:text-fg off:opacity-30', small ? 'size-9' : 'size-11');
  return (
    <div role="group" aria-label={label} className="inline-flex items-center rounded-full border border-line-strong">
      <button type="button" aria-label="One fewer" className={button} disabled={disabled} onClick={() => onChange(value - 1)} {...off(busy || value <= 1)}><Minus className="size-4" aria-hidden /></button>
      <output className="nums min-w-6 text-center font-semibold" aria-live="polite">{value}</output>
      <button type="button" aria-label="One more" className={button} disabled={disabled} onClick={() => onChange(value + 1)} {...off(busy || value >= max)}><Plus className="size-4" aria-hidden /></button>
    </div>
  );
}

export function BuyBox({ product: p, variant, onVariant, compact }: { product: ProductDetail; variant: VariantDto | undefined; onVariant: (v: VariantDto) => void; compact?: boolean }) {
  const router = useRouter();
  const add = useAddToCart();
  const buy = useAddToCart({ quiet: true });
  const [quantity, setQuantity] = useState(1);
  const colors = useMemo(() => uniq(p.variants, (v) => v.color), [p]);
  const sizes = useMemo(() => uniq(p.variants, (v) => v.size), [p]);
  const find = (color: string | null | undefined, size: string | null | undefined) => p.variants.find((v) => v.color === (color ?? null) && v.size === (size ?? null));

  if (!variant) return <p className="text-muted">This product is not available right now.</p>;
  const max = Math.min(variant.available, MAX_QTY_PER_LINE);
  const soldOut = max === 0;
  const qty = Math.min(quantity, Math.max(1, max));
  const line = { variantId: variant.id, quantity: qty };
  const sizeName = /\d\s?(GB|TB)$/.test(variant.size ?? '') ? 'Capacity' : 'Size';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Price price={variant.price} compareAt={variant.compareAtPrice} className="text-[1.75rem]" />
        {variant.discountPct > 0 && <Badge tone="solid" className="nums">{variant.discountPct}% off</Badge>}
        <span className="w-full text-sm text-muted">Inclusive of all taxes</span>
      </div>

      {variant.saleEndsAt && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface px-4 py-3">
          <span className="text-sm font-semibold text-lilac">Offer price ends in</span>
          <Countdown until={variant.saleEndsAt} compact className="font-display text-lg font-semibold" />
        </div>
      )}

      {colors.length > 0 && (
        <fieldset>
          <legend className="mb-3 text-sm text-muted">Colour <span className="ml-1 font-semibold text-fg">{variant.color}</span></legend>
          <div className="flex flex-wrap gap-3">
            {colors.map((v) => {
              const target = find(v.color, variant.size) ?? v;
              return (
                <label key={v.color} title={v.color!} className={cn('relative grid size-11 place-items-center rounded-full border-2 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-neon', v.color === variant.color ? 'border-neon' : 'border-transparent hover:border-line-strong')}>
                  <input type="radio" name={`color-${p.id}`} className="sr-only" checked={v.color === variant.color} onChange={() => onVariant(target)} aria-label={v.color!} />
                  <span className="size-8 rounded-full border border-white/25" style={{ background: v.colorHex ?? '#444' }} />
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      {sizes.length > 0 && (
        <fieldset>
          <legend className="mb-3 text-sm text-muted">{sizeName}</legend>
          <div className="flex flex-wrap gap-2.5">
            {sizes.map((v) => {
              const target = find(variant.color, v.size);
              const none = !target?.available;
              return (
                <label key={v.size} className={cn('relative rounded-full border px-4.5 py-2.5 text-sm font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-neon', v.size === variant.size ? 'border-neon bg-primary/20' : 'border-line hover:border-line-strong', none && 'text-muted line-through decoration-muted/60')}>
                  <input type="radio" name={`size-${p.id}`} className="sr-only" checked={v.size === variant.size} disabled={!target} onChange={() => target && onVariant(target)} aria-label={`${v.size}${none ? ', sold out' : ''}`} />
                  {v.size}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      <p role="status" className={cn('flex items-center gap-2 text-sm font-semibold', soldOut ? 'text-bad' : variant.lowStock ? 'text-warn' : 'text-good')}>
        <span className="size-2 rounded-full bg-current" aria-hidden />
        {soldOut ? 'Sold out in this option' : variant.lowStock ? `Only ${variant.available} left` : 'In stock'}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <QuantityPicker value={qty} max={max} onChange={setQuantity} disabled={soldOut} />
        <Button size="lg" className="min-w-40 flex-1" loading={add.isPending} disabled={soldOut} onClick={() => add.mutate(line)}>{soldOut ? 'Sold out' : 'Add to cart'}</Button>
        <WishButton productId={p.id} name={p.name} className="size-13 border border-line-strong" />
        <Button size="lg" variant="outline" className="w-full" loading={buy.isPending} disabled={soldOut} onClick={() => buy.mutate(line, { onSuccess: () => { useUi.getState().view(null); router.push('/checkout'); } })}>
          Buy now{qty > 1 && <span className="nums font-normal text-muted">{rupees(Number(variant.price) * qty)} for {qty}</span>}
        </Button>
      </div>
      {compact && <Link href={`/product/${p.slug}`} className="self-start font-semibold text-neon hover:underline">See full details</Link>}
    </div>
  );
}
