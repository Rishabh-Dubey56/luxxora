import { Check } from 'lucide-react';
import { DELIVERY_STEPS, ORDER_STATUS_LABELS, type OrderDetail, type OrderStatus } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';

const AFTER_DELIVERY: OrderStatus[] = ['RETURN_REQUESTED', 'RETURNED', 'REFUNDED'];

/** The parcel's way as a line of light. It fills up to where the order is now. */
export function OrderTrack({ status, events = [], className }: { status: OrderStatus; events?: OrderDetail['events']; className?: string }) {
  const steps = DELIVERY_STEPS.map((step) => ({ step, at: events.find((e) => e.status === step)?.at }));
  const now = AFTER_DELIVERY.includes(status) ? steps.length - 1 : DELIVERY_STEPS.indexOf(status as (typeof DELIVERY_STEPS)[number]);
  const finished = now === steps.length - 1;
  return (
    <ol aria-label="Order progress" className={cn('relative grid gap-y-6 sm:grid-cols-6 sm:gap-y-0', className)}>
      {steps.map(({ step, at }, i) => {
        const done = i < now || finished;
        const here = i === now && !finished;
        return (
          <li key={step} aria-current={i === now ? 'step' : undefined} className="relative flex gap-4 sm:flex-col sm:items-center sm:gap-3 sm:text-center">
            {i > 0 && <span aria-hidden className={cn('absolute left-[1.0625rem] -top-6 h-6 w-0.5 sm:top-[1.0625rem] sm:right-1/2 sm:left-auto sm:h-0.5 sm:w-full', i <= now ? 'bg-neon shadow-[0_0_12px_rgb(168_85_247)]' : 'bg-white/12')} />}
            <span aria-hidden className={cn('relative z-1 grid size-9 shrink-0 place-items-center rounded-full border-2', done ? 'border-neon bg-fill text-white' : here ? 'border-neon bg-bg shadow-[0_0_22px_rgb(168_85_247/0.9)]' : 'border-white/14 bg-bg')}>
              {done ? <Check className="size-4" strokeWidth={3} /> : <span className={cn('size-2.5 rounded-full', here ? 'bg-neon' : 'bg-white/16')} />}
            </span>
            <span className="pt-1.5 sm:px-1 sm:pt-0">
              <span className={cn('block text-sm font-semibold', i > now && 'text-muted')}>{ORDER_STATUS_LABELS[step]}<span className="sr-only">{done ? ', done' : here ? ', now' : ', to come'}</span></span>
              {at && <span className="nums mt-0.5 block text-xs text-muted">{formatDateTime(at)}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
