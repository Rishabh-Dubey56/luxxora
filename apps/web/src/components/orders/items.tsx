import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { OrderItemDto } from '@luxora/shared-types';
import { rupees } from '@/lib/format';

/** What was bought, at the price and under the name it had on that day. */
export function OrderItems({ items, note }: { items: OrderItemDto[]; note?: (item: OrderItemDto) => ReactNode }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => (
        <li key={i.id} className="flex gap-4 py-5 first:pt-0 last:pb-0">
          <span className="plinth relative size-20 shrink-0 overflow-hidden rounded-md border border-line bg-card sm:size-24">{i.image && <Image src={i.image} alt="" fill sizes="96px" className="object-contain p-2" />}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-4">
              <Link href={`/product/${i.slug}`} className="leading-snug font-semibold hover:text-neon">{i.name}</Link>
              <span className="nums shrink-0 font-semibold">{rupees(i.lineTotal)}</span>
            </div>
            <p className="mt-1 text-sm text-muted">{[i.variantLabel, `Qty ${i.quantity}`].filter(Boolean).join(', ')}{i.quantity > 1 && <span className="nums"> at {rupees(i.unitPrice)}</span>}</p>
            {Number(i.discount) > 0 && <p className="nums mt-0.5 text-sm text-good">{rupees(i.discount)} off with your coupon</p>}
            {note?.(i)}
          </div>
        </li>
      ))}
    </ul>
  );
}
