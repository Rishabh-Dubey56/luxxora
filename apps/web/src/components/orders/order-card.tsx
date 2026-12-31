import Image from 'next/image';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { OrderSummary } from '@luxora/shared-types';
import { formatDate, plural, rupees } from '@/lib/format';
import { OrderBadge } from '../ui/bits';

export function OrderCard({ order: o }: { order: OrderSummary }) {
  const more = o.previewImages.length > 3 ? o.previewImages.length - 2 : 0;
  return (
    <article className="group relative flex flex-wrap items-center gap-x-6 gap-y-4 rounded-xl border border-line bg-surface p-4 transition-colors hover:border-line-strong sm:p-5">
      <div className="flex shrink-0 -space-x-7" aria-hidden>
        {o.previewImages.slice(0, more ? 2 : 3).map((src, i) => <span key={src + i} className="plinth relative size-20 rounded-lg border border-line bg-card" style={{ zIndex: 3 - i }}><Image src={src} alt="" fill sizes="80px" className="object-contain p-2" /></span>)}
      </div>
      <div className="min-w-44 flex-1">
        <h3 className="font-sans text-base leading-snug font-semibold">
          <Link href={`/account/orders/${o.id}`} className="after:absolute after:inset-0 after:rounded-xl">{o.firstItemName}{o.itemCount > 1 && <span className="font-normal text-muted"> and {plural(o.itemCount - 1, 'more item')}</span>}</Link>
        </h3>
        <p className="nums mt-1 text-sm text-muted">{o.number}, {formatDate(o.createdAt)}</p>
      </div>
      <div className="flex w-full items-center justify-between gap-5 sm:w-auto">
        <OrderBadge status={o.status} />
        <span className="nums font-semibold">{rupees(o.total)}</span>
        <ChevronRight className="hidden size-5 text-muted transition-transform group-hover:translate-x-1 group-hover:text-neon sm:block" aria-hidden />
      </div>
    </article>
  );
}
