'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Check, Clock, LoaderCircle, Mail } from 'lucide-react';
import type { OrderDetail } from '@luxora/shared-types';
import { api } from '@/lib/api';
import { formatShortDate } from '@/lib/format';
import { useChange } from '@/lib/queries';
import { AddressLines } from '../account/address';
import { Logo } from '../brand/logo';
import { Totals } from '../cart/totals';
import { OrderItems } from '../orders/items';
import { PaymentBadge } from '../ui/bits';
import { Button, ButtonLink } from '../ui/button';

const PATIENCE_MS = 120_000;

/** What the shopper sees after ordering. It only says "paid" once the server has checked the payment. */
export function CompleteView({ initial }: { initial: OrderDetail }) {
  const client = useQueryClient();
  const key = ['order', initial.id];
  const [since] = useState(() => Date.now());
  const waiting = (o?: OrderDetail) => o?.paymentMethod === 'RAZORPAY' && o.status === 'PENDING' && o.paymentStatus !== 'PAID';
  const { data: o, dataUpdatedAt } = useQuery({
    queryKey: key,
    queryFn: () => api<OrderDetail>(`/orders/${initial.id}`),
    initialData: initial,
    refetchInterval: (q) => (waiting(q.state.data) && q.state.dataUpdatedAt - since < PATIENCE_MS ? 3000 : false),
  });
  const confirm = useChange((_: void) => api<OrderDetail>(`/orders/${o.id}/confirm-cod`, { method: 'POST' }), { onDone: (order) => client.setQueryData(key, order) });
  const checking = waiting(o);
  const stopped = o.status === 'CANCELLED';
  const Icon = checking ? LoaderCircle : o.needsCodConfirmation ? Mail : stopped ? Clock : Check;
  const title = checking ? 'Checking your payment' : o.needsCodConfirmation ? 'One more step' : stopped ? 'This order was cancelled' : 'Your order is confirmed';
  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-col items-center text-center">
        <motion.div initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 18 }} className="plinth grid h-44 w-52 place-items-center pb-9">
          <span className="grid size-20 place-items-center rounded-full bg-fill shadow-[0_0_70px_rgb(139_92_246/0.9)]"><Icon className={`size-9 text-white ${checking ? 'animate-spin' : ''}`} strokeWidth={checking ? 2 : 2.6} aria-hidden /></span>
        </motion.div>
        <div role="status">
          <h1 className="text-title">{title}</h1>
          <p className="mx-auto mt-4 max-w-xl text-lg text-muted">
            {checking
              ? dataUpdatedAt - since >= PATIENCE_MS ? 'Razorpay has not answered yet. You can close this page, and we will email you as soon as it does.' : 'This takes a few seconds. Please keep this page open.'
              : o.needsCodConfirmation ? <>Confirm the order below, or with the link we sent to <span className="font-semibold text-fg">{o.customer.email}</span>. We start packing after that.</>
              : stopped ? (o.cancelReason ?? 'Nothing was charged.')
              : <>Thank you, {o.customer.name.split(' ')[0]}. The details are on their way to <span className="font-semibold text-fg">{o.customer.email}</span>.</>}
          </p>
        </div>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          {o.needsCodConfirmation && <Button size="lg" loading={confirm.isPending} onClick={() => confirm.mutate()}>Confirm order</Button>}
          <ButtonLink href={`/account/orders/${o.id}`} size="lg" variant={o.needsCodConfirmation ? 'outline' : 'primary'}>Track this order</ButtonLink>
          <ButtonLink href="/shop" size="lg" variant="ghost">Continue shopping</ButtonLink>
        </div>
      </div>

      <section aria-label="Order summary" className="mt-12 rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-5 border-b border-line p-5 sm:px-8">
          <Logo className="h-14" />
          <dl className="flex flex-wrap gap-x-10 gap-y-3">
            <div><dt className="text-sm text-muted">Order number</dt><dd className="nums font-semibold">{o.number}</dd></div>
            <div><dt className="text-sm text-muted">Payment</dt><dd><PaymentBadge status={o.paymentStatus} /></dd></div>
            {o.estimatedFrom && o.estimatedTo && <div><dt className="text-sm text-muted">Arrives</dt><dd className="font-semibold">{formatShortDate(o.estimatedFrom)} to {formatShortDate(o.estimatedTo)}</dd></div>}
          </dl>
        </div>
        <div className="grid gap-10 p-5 sm:p-8 lg:grid-cols-[1fr_20rem]">
          <div><h2 className="mb-5 text-lg tracking-tight">Items</h2><OrderItems items={o.items} /></div>
          <div className="space-y-8">
            <div><h2 className="mb-3 text-lg tracking-tight">Delivery</h2><AddressLines address={o.shippingAddress} /><p className="mt-3 text-sm text-muted">{o.shippingMethod}</p></div>
            <Totals subtotal={o.subtotal} discount={o.discountTotal} coupon={o.couponCode} shipping={o.shippingFee} total={o.total} taxIncluded={o.taxIncluded} />
          </div>
        </div>
      </section>
    </div>
  );
}
