'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleX, ExternalLink, FileText, PackageCheck, Truck, Undo2 } from 'lucide-react';
import { CANCELLABLE_ON_REQUEST, RETURN_WINDOW_DAYS, type OrderDetail, type OrderStatus, type PublicConfig, type ReturnStatus } from '@luxora/shared-types';
import { api, download } from '@/lib/api';
import { formatDate, formatDateTime, formatShortDate, rupees } from '@/lib/format';
import { usePayOrder } from '@/lib/pay';
import { useChange } from '@/lib/queries';
import { AddressLines } from '../account/address';
import { Totals } from '../cart/totals';
import { PageHead } from '../layout/page-head';
import { Badge, OrderBadge, PaymentBadge, type Tone } from '../ui/bits';
import { Button } from '../ui/button';
import { toast } from '../ui/toast';
import { CancelDialog, ReturnDialog } from './order-dialogs';
import { OrderItems } from './items';
import { OrderTrack } from './track';

export const RETURN_TONE: Record<ReturnStatus, Tone> = { REQUESTED: 'warn', APPROVED: 'violet', REJECTED: 'bad', RECEIVED: 'violet', COMPLETED: 'good' };
export const RETURN_LABEL: Record<ReturnStatus, string> = { REQUESTED: 'Waiting for us', APPROVED: 'Approved', REJECTED: 'Declined', RECEIVED: 'Received', COMPLETED: 'Done' };
export const REFUND_TONE = { PENDING: 'warn', PROCESSED: 'good', FAILED: 'bad' } as const;
export const REFUND_LABEL = { PENDING: 'On its way', PROCESSED: 'Refunded', FAILED: 'Needs attention' } as const;

export function Panel({ title, aside, children, className }: { title: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-surface p-5 sm:p-6 ${className ?? ''}`}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg tracking-tight">{title}</h2>{aside}</div>
      {children}
    </section>
  );
}

const CLOSED: OrderStatus[] = ['CANCELLED', 'REFUNDED'];

/** What the order waits for, above everything else. */
function Notice({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-warn/40 bg-warn/8 p-5">
      <p><span className="block font-semibold">{title}</span><span className="text-sm text-fg/80">{children}</span></p>
      {action}
    </div>
  );
}

export function OrderView({ initial, config }: { initial: OrderDetail; config: PublicConfig }) {
  const client = useQueryClient();
  const key = ['order', initial.id];
  const { data: o } = useQuery({ queryKey: key, queryFn: () => api<OrderDetail>(`/orders/${initial.id}`), initialData: initial, staleTime: 15_000, refetchInterval: (q) => (q.state.data?.canPay ? 20_000 : false) });
  const [dialog, setDialog] = useState<'cancel' | 'return' | null>(null);
  const { pay, busy } = usePayOrder(config.razorpay.scriptUrl);
  const save = (order: OrderDetail) => client.setQueryData(key, order);
  const confirm = useChange((_: void) => api<OrderDetail>(`/orders/${o.id}/confirm-cod`, { method: 'POST' }), { done: 'Order confirmed', onDone: save });
  const invoice = useChange((_: void) => download(`/orders/${o.id}/invoice`));
  const payNow = async () => {
    try {
      const result = await pay(o.id);
      if (result === 'paid') toast.ok('Payment received. Thank you!');
      if (result === 'confirming') toast.ok('We are checking your payment. This page updates by itself.');
    } catch (err) {
      toast.error(err);
    }
    await client.invalidateQueries({ queryKey: key });
  };
  const cancelled = CLOSED.includes(o.status) && !o.events.some((e) => e.status === 'DELIVERED');
  const confirmed = o.events.some((e) => e.status === 'CONFIRMED');

  return (
    <>
      <PageHead
        className="mb-6 md:mb-8"
        title={<span className="text-heading">Order {o.number}</span>}
        aside={
          <div className="flex flex-wrap gap-3">
            {confirmed && <Button variant="outline" loading={invoice.isPending} onClick={() => invoice.mutate()}><FileText className="size-4.5" aria-hidden />Invoice</Button>}
            {o.canReturn && <Button variant="outline" onClick={() => setDialog('return')}><Undo2 className="size-4.5" aria-hidden />Return or exchange</Button>}
            {(o.canCancel || o.canRequestCancel) && <Button variant="danger" onClick={() => setDialog('cancel')}>{o.canCancel ? 'Cancel order' : 'Ask to cancel'}</Button>}
          </div>
        }
      >
        <span className="flex flex-wrap items-center gap-3 text-base">Placed {formatDateTime(o.createdAt)}<OrderBadge status={o.status} /></span>
      </PageHead>

      {o.canPay && (
        <Notice title="This order is not paid yet" action={<Button loading={busy} onClick={() => void payNow()}>Pay {rupees(o.total)}</Button>}>We are holding your items for a short while. Pay to confirm the order.</Notice>
      )}
      {o.needsCodConfirmation && (
        <Notice title="Confirm your cash on delivery order" action={<Button loading={confirm.isPending} onClick={() => confirm.mutate()}>Confirm order</Button>}>We start packing once you confirm, here or with the link in your email.</Notice>
      )}
      {o.cancelRequest?.open && <Notice title="You asked us to cancel this order">We are checking whether the parcel can still be stopped and will answer by email.</Notice>}
      {o.cancelRequest?.answer && CANCELLABLE_ON_REQUEST.includes(o.status) && (
        <Notice title="We could not cancel this order">{o.cancelRequest.answer}{o.items.some((i) => i.isReturnable) && <span className="mt-1 block">Once it arrives, you have {RETURN_WINDOW_DAYS} days to return it.</span>}</Notice>
      )}

      {cancelled ? (
        <div className="mb-6 flex gap-4 rounded-xl border border-bad/35 bg-bad/8 p-5"><CircleX className="mt-0.5 size-6 shrink-0 text-bad" aria-hidden /><p><span className="block font-semibold">This order was cancelled</span>{o.cancelReason && <span className="text-sm text-fg/80">{o.cancelReason}</span>}</p></div>
      ) : (
        <Panel title="Tracking" className="mb-6" aside={o.estimatedTo && !o.events.some((e) => e.status === 'DELIVERED') && <span className="text-sm text-muted">Arrives <span className="font-semibold text-fg">{o.estimatedFrom && `${formatShortDate(o.estimatedFrom)} to `}{formatShortDate(o.estimatedTo)}</span></span>}>
          <OrderTrack status={o.status} events={o.events} />
          {o.shipments.length > 0 && (
            <ul className="mt-7 space-y-3 border-t border-line pt-5">
              {o.shipments.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.95rem]">
                  {s.deliveredAt ? <PackageCheck className="size-5 text-good" aria-hidden /> : <Truck className="size-5 text-neon" aria-hidden />}
                  <span>{s.kind === 'REPLACEMENT' && 'Replacement with '}{s.carrier}, <span className="nums font-semibold">{s.trackingNumber}</span></span>
                  <span className="text-sm text-muted">Sent {formatDate(s.shippedAt)}</span>
                  {s.trackingUrl && <a href={s.trackingUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1.5 font-semibold text-neon hover:underline">Track with {s.carrier}<ExternalLink className="size-4" aria-hidden /></a>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Panel title="Items">
            <OrderItems items={o.items} note={(i) => (
              <>
                {i.returnedQuantity > 0 && <p className="mt-1 text-sm text-warn">{i.returnedQuantity} in a return or exchange</p>}
                {i.canReview && <Link href={`/product/${i.slug}#reviews`} className="mt-2 inline-block text-sm font-semibold text-neon hover:underline">Write a review</Link>}
              </>
            )} />
          </Panel>
          {o.returns.map((r) => (
            <Panel key={r.id} title={r.type === 'RETURN' ? 'Return' : 'Exchange'} aside={<Badge tone={RETURN_TONE[r.status]}>{RETURN_LABEL[r.status]}</Badge>}>
              <ul className="space-y-1">{r.items.map((i) => <li key={i.orderItemId}>{i.quantity} × {i.name}{i.exchangeFor ? <span className="text-muted">, swap for {i.exchangeFor}</span> : i.variantLabel && <span className="text-muted">, {i.variantLabel}</span>}</li>)}</ul>
              <p className="mt-3 text-sm text-muted">Requested {formatDate(r.createdAt)}. {r.reason}.</p>
              {r.staffNote && <p className="mt-3 rounded-md bg-raised px-4 py-3 text-sm">{r.staffNote}</p>}
            </Panel>
          ))}
          <Panel title="History">
            <ol className="relative space-y-5 border-l border-line pl-6">
              {[...o.events].reverse().map((e, i) => <li key={e.id} className="relative"><span aria-hidden className={`absolute top-1.5 -left-[1.8rem] size-2.5 rounded-full ${i ? 'bg-raised ring-1 ring-line-strong' : 'bg-neon shadow-[0_0_12px_rgb(192_132_252)]'}`} /><p>{e.message}</p><p className="nums mt-0.5 text-sm text-muted">{formatDateTime(e.at)}</p></li>)}
            </ol>
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Payment" aside={<PaymentBadge status={o.paymentStatus} />}>
            <p className="mb-5 text-[0.95rem] text-muted">{o.paymentMethod === 'COD' ? 'Cash on delivery' : 'Paid online through Razorpay'}</p>
            <Totals subtotal={o.subtotal} discount={o.discountTotal} coupon={o.couponCode} shipping={o.shippingFee} total={o.total} taxIncluded={o.taxIncluded} refunded={o.refundedTotal} />
            {o.refunds.length > 0 && (
              <ul className="mt-5 space-y-3 border-t border-line pt-5">
                {o.refunds.map((r) => <li key={r.id} className="flex items-start justify-between gap-4 text-sm"><span><span className="nums font-semibold">{rupees(r.amount)}</span> refund<span className="block text-muted">{r.reason}, {formatDate(r.processedAt ?? r.createdAt)}</span></span><Badge tone={REFUND_TONE[r.status]}>{REFUND_LABEL[r.status]}</Badge></li>)}
              </ul>
            )}
          </Panel>
          <Panel title="Delivery"><AddressLines address={o.shippingAddress} /><p className="mt-4 text-sm text-muted">{o.shippingMethod}</p></Panel>
          <p className="px-1 text-sm text-muted">{o.canReturn && o.returnWindowEndsAt && <>You can return this order until {formatDate(o.returnWindowEndsAt)}. </>}Something wrong? <Link href={`/support?order=${o.number}`} className="font-semibold text-neon hover:underline">Contact support</Link></p>
        </div>
      </div>
      <CancelDialog order={o} open={dialog === 'cancel'} onClose={() => setDialog(null)} onDone={(order) => { save(order); toast.ok(order.cancelRequest?.open ? 'Request sent. We will answer by email.' : 'Your order is cancelled'); }} />
      <ReturnDialog key={o.returns.length} order={o} open={dialog === 'return'} onClose={() => setDialog(null)} onDone={(order) => { save(order); toast.ok('Request sent. We will answer within one working day.'); }} />
    </>
  );
}
