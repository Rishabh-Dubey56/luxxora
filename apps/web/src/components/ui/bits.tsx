import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, CircleAlert, Star, type LucideIcon } from 'lucide-react';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type OrderStatus, type PaymentStatus } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { rupees } from '@/lib/format';

const TONES = {
  violet: 'bg-primary/20 text-lilac',
  good: 'bg-good/14 text-good',
  warn: 'bg-warn/14 text-warn',
  bad: 'bg-bad/14 text-bad',
  plain: 'bg-white/8 text-fg/80',
  solid: 'bg-fill text-white',
  veil: 'bg-bg/75 text-lilac backdrop-blur',
};
export type Tone = keyof typeof TONES;

export function Badge({ tone = 'violet', className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs leading-none font-semibold tracking-normal whitespace-nowrap', TONES[tone], className)}>{children}</span>;
}

const ORDER_TONE: Record<OrderStatus, Tone> = {
  PENDING: 'warn', CONFIRMED: 'violet', PROCESSING: 'violet', PACKED: 'violet', SHIPPED: 'violet', OUT_FOR_DELIVERY: 'violet', DELIVERED: 'good', CANCELLED: 'bad', RETURN_REQUESTED: 'warn', RETURNED: 'plain', REFUNDED: 'plain',
};
const PAYMENT_TONE: Record<PaymentStatus, Tone> = { PENDING: 'warn', PAID: 'good', FAILED: 'bad', COD_DUE: 'plain', PARTIALLY_REFUNDED: 'plain', REFUNDED: 'plain' };
export const OrderBadge = ({ status }: { status: OrderStatus }) => <Badge tone={ORDER_TONE[status]}>{ORDER_STATUS_LABELS[status]}</Badge>;
export const PaymentBadge = ({ status }: { status: PaymentStatus }) => <Badge tone={PAYMENT_TONE[status]}>{PAYMENT_STATUS_LABELS[status]}</Badge>;

export function Price({ price, compareAt, from, className }: { price: string; compareAt?: string | null; from?: boolean; className?: string }) {
  return (
    <span className={cn('nums inline-flex flex-wrap items-baseline gap-x-2', className)}>
      <span className="font-semibold">
        {from && <span className="mr-1 text-[0.8em] font-normal text-muted">From</span>}
        {rupees(price)}
      </span>
      {compareAt && (
        <s className="text-[0.82em] text-muted">
          <span className="sr-only">Original price </span>
          {rupees(compareAt)}
        </s>
      )}
    </span>
  );
}

export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn('relative inline-flex', className)} role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="relative size-[1em]">
            <Star className="absolute inset-0 size-full text-white/20" fill="currentColor" strokeWidth={0} aria-hidden />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star className="size-[1em] max-w-none text-neon" fill="currentColor" strokeWidth={0} aria-hidden />
            </span>
          </span>
        );
      })}
    </span>
  );
}

export function Rating({ value, count, className }: { value: number; count: number; className?: string }) {
  if (!count) return null;
  return (
    <span className={cn('nums inline-flex items-center gap-1.5 text-sm text-muted', className)}>
      <Star className="size-3.5 text-neon" fill="currentColor" strokeWidth={0} aria-hidden />
      <span>
        <span className="sr-only">Rated </span>
        <span className="font-semibold text-fg">{value.toFixed(1)}</span>
        <span className="sr-only"> out of 5 from</span> ({count}
        <span className="sr-only"> reviews</span>)
      </span>
    </span>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn('skeleton', className)} />;

/** An empty shelf, a failed request or a finished task: an icon, one line of help and the next step. */
export function EmptyState({ icon: Icon, title, children, action, className }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-16 text-center', className)}>
      <div className="plinth grid size-32 place-items-center pb-5">
        <Icon className="size-11 text-lilac" strokeWidth={1.4} aria-hidden />
      </div>
      <h2 className="text-2xl tracking-tight">{title}</h2>
      {children && <p className="text-muted">{children}</p>}
      {action && <div className="mt-2 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: ReactNode }) {
  return <EmptyState icon={CircleAlert} title="That did not load" action={retry}>{message}</EmptyState>;
}

export function Breadcrumbs({ items }: { items: { name: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, i) => (
          <li key={item.name} className="flex items-center gap-1.5">
            {i > 0 && <ChevronRight className="size-3.5 opacity-60" aria-hidden />}
            {item.href ? <Link href={item.href} className="hover:text-fg">{item.name}</Link> : <span aria-current="page" className="text-fg/90">{item.name}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Page links as real URLs, so they work without script and can be opened in a new tab. */
export function Pagination({ page, pageCount, href }: { page: number; pageCount: number; href: (page: number) => string }) {
  if (pageCount < 2) return null;
  const around = new Set([1, pageCount, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pageCount));
  const pages = [...around].sort((a, b) => a - b);
  const box = 'grid h-11 min-w-11 place-items-center rounded-full px-3 text-sm font-semibold transition-colors';
  const step = (to: number, label: string, Icon: LucideIcon) =>
    to >= 1 && to <= pageCount ? (
      <Link href={href(to)} aria-label={label} className={cn(box, 'text-muted hover:bg-primary/16 hover:text-fg')}><Icon className="size-4.5" aria-hidden /></Link>
    ) : (
      <span aria-hidden className={cn(box, 'text-muted/40')}><Icon className="size-4.5" /></span>
    );
  return (
    <nav aria-label="Pages" className="nums flex items-center justify-center gap-1">
      {step(page - 1, 'Previous page', ChevronLeft)}
      {pages.map((n, i) => (
        <span key={n} className="flex items-center gap-1">
          {i > 0 && n - pages[i - 1]! > 1 && <span className="px-1 text-muted">…</span>}
          <Link href={href(n)} aria-label={`Page ${n}`} aria-current={n === page ? 'page' : undefined} className={cn(box, n === page ? 'bg-fill text-white' : 'text-muted hover:bg-primary/16 hover:text-fg')}>{n}</Link>
        </span>
      ))}
      {step(page + 1, 'Next page', ChevronRight)}
    </nav>
  );
}
