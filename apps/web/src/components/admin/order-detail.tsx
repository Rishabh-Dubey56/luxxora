'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, FileText, Mail, Phone } from 'lucide-react';
import { ORDER_STATUS_LABELS, type AdminOrderDetail, type OrderStatus } from '@luxora/shared-types';
import { cancelAnswerSchema, orderNoteSchema, orderStatusSchema, refundSchema } from '@luxora/validation';
import { api, download, messageOf } from '@/lib/api';
import { formatDate, formatDateTime, rupees } from '@/lib/format';
import { useChange } from '@/lib/queries';
import { useApiForm } from '@/lib/use-api-form';
import { AddressLines } from '../account/address';
import { Totals } from '../cart/totals';
import { OrderItems } from '../orders/items';
import { Panel, REFUND_LABEL, REFUND_TONE, RETURN_LABEL, RETURN_TONE } from '../orders/order-view';
import { OrderTrack } from '../orders/track';
import { Badge, ErrorState, OrderBadge, PaymentBadge, Skeleton } from '../ui/bits';
import { Button } from '../ui/button';
import { Modal } from '../ui/dialog';
import { Checkbox, Field, FormError, Input, Textarea } from '../ui/form';
import { toast } from '../ui/toast';
import { adminKey, AdminHead } from './kit';
import { ReturnActions } from './return-actions';
import { useCan } from './shell';
import { PaymentState } from './status';

type Done = (o: AdminOrderDetail) => void;
const STEP_BUTTON: Partial<Record<OrderStatus, string>> = { CONFIRMED: 'Confirm order', PROCESSING: 'Start processing', PACKED: 'Mark as packed', SHIPPED: 'Mark as shipped', OUT_FOR_DELIVERY: 'Out for delivery', DELIVERED: 'Mark as delivered' };

function StatusForm({ order: o, to, onDone, onClose }: { order: AdminOrderDetail; to: OrderStatus; onDone: Done; onClose: () => void }) {
  const cancel = to === 'CANCELLED';
  const cash = to === 'DELIVERED' && o.paymentMethod === 'COD';
  const form = useApiForm(orderStatusSchema, {
    defaultValues: { status: to, note: cancel && o.cancelRequest?.open ? 'Cancelled at your request' : '', carrier: '', trackingNumber: '', trackingUrl: '', codCollected: false },
    onSubmit: async (v) => onDone(await api<AdminOrderDetail>(`/admin/orders/${o.id}/status`, { method: 'PATCH', body: { ...v, note: v.note || undefined, carrier: v.carrier || undefined, trackingNumber: v.trackingNumber || undefined, codCollected: cash ? v.codCollected : undefined } })),
  });
  return (
    <form noValidate onSubmit={form.submit} className="space-y-5">
      <p className="text-muted">
        {cancel ? (o.paymentStatus === 'PAID' ? `The items go back into stock and ${rupees(o.refundable)} is refunded to the customer.` : 'The items go back into stock and the customer gets an email.')
          : to === 'CONFIRMED' ? 'Use this when the customer has confirmed by phone. They can also confirm from their email.'
          : `${o.customer.name} sees this on the order page${['SHIPPED', 'DELIVERED'].includes(to) ? ' and gets an email' : ''}.`}
      </p>
      {to === 'SHIPPED' && (
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Carrier" error={form.err('carrier')}><Input {...form.register('carrier')} /></Field>
          <Field label="Tracking number" error={form.err('trackingNumber')}><Input {...form.register('trackingNumber')} /></Field>
          <Field label="Tracking link" optional error={form.err('trackingUrl')} className="sm:col-span-2"><Input type="url" placeholder="https://" {...form.register('trackingUrl')} /></Field>
        </div>
      )}
      {cash && <Checkbox error={form.err('codCollected')} {...form.register('codCollected')}>The courier collected {rupees(o.total)} in cash</Checkbox>}
      <Field label={cancel ? 'Reason for the customer' : 'Note for the customer'} optional={!cancel} error={form.err('note')}><Textarea rows={3} {...form.register('note')} /></Field>
      <FormError>{form.formError}</FormError>
      <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Go back</Button><Button type="submit" variant={cancel ? 'danger' : 'primary'} loading={form.busy}>{cancel ? 'Cancel order' : STEP_BUTTON[to]}</Button></div>
    </form>
  );
}

function DeclineCancelForm({ id, onDone, onClose }: { id: string; onDone: Done; onClose: () => void }) {
  const form = useApiForm(cancelAnswerSchema, { defaultValues: { answer: '' }, onSubmit: async (v) => onDone(await api<AdminOrderDetail>(`/admin/orders/${id}/decline-cancel`, { method: 'POST', body: v })) });
  return (
    <form noValidate onSubmit={form.submit} className="space-y-5">
      <p className="text-muted">The order goes on as planned. The customer gets your answer by email and on the order page.</p>
      <Field label="Reason for the customer" error={form.err('answer')}><Textarea rows={3} {...form.register('answer')} /></Field>
      <FormError>{form.formError}</FormError>
      <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Go back</Button><Button type="submit" loading={form.busy}>Send answer</Button></div>
    </form>
  );
}

function RefundForm({ order: o, onDone, onClose }: { order: AdminOrderDetail; onDone: () => void; onClose: () => void }) {
  // One key per opened form: a second press can never send the money twice.
  const [key] = useState(() => crypto.randomUUID());
  const form = useApiForm(refundSchema, {
    defaultValues: { amount: o.refundable, reason: '' },
    onSubmit: async (v) => {
      await api(`/payments/${o.id}/refund`, { method: 'POST', body: v, headers: { 'Idempotency-Key': key } });
      onDone();
    },
  });
  return (
    <form noValidate onSubmit={form.submit} className="space-y-5">
      <p className="text-muted">{o.paymentMethod === 'COD' ? 'Record this after you have sent the money by bank transfer. Cash orders have no automatic refund.' : 'Razorpay sends the money back the way the customer paid.'} Up to {rupees(o.refundable)} is left.</p>
      <Field label="Amount in rupees" error={form.err('amount')}><Input inputMode="decimal" {...form.register('amount')} /></Field>
      <Field label="Reason" error={form.err('reason')} hint="The customer sees this."><Input {...form.register('reason')} /></Field>
      <FormError>{form.formError}</FormError>
      <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Go back</Button><Button type="submit" loading={form.busy}>Refund</Button></div>
    </form>
  );
}

function NoteForm({ id, onDone }: { id: string; onDone: Done }) {
  const form = useApiForm(orderNoteSchema, { defaultValues: { note: '' }, onSubmit: async (v) => { onDone(await api<AdminOrderDetail>(`/admin/orders/${id}/notes`, { method: 'POST', body: v })); form.reset(); } });
  return (
    <form noValidate onSubmit={form.submit} className="mb-6 space-y-3">
      <Field label="Internal note" hint="Only staff can read this." error={form.err('note') ?? form.formError}><Textarea rows={2} {...form.register('note')} /></Field>
      <Button type="submit" size="sm" variant="outline" loading={form.busy}>Add note</Button>
    </form>
  );
}

export function OrderAdmin({ id }: { id: string }) {
  const can = useCan();
  const client = useQueryClient();
  const key = ['admin', 'order', id];
  const { data: o, error, refetch } = useQuery({ queryKey: key, queryFn: () => api<AdminOrderDetail>(`/admin/orders/${id}`) });
  const [dialog, setDialog] = useState<OrderStatus | 'refund' | 'decline' | null>(null);
  const invoice = useChange((_: void) => download(`/admin/orders/${id}/invoice`));
  const retry = useChange((refundId: string) => api<AdminOrderDetail>(`/admin/refunds/${refundId}/retry`, { method: 'POST' }), { done: 'Refund sent again', refresh: [key] });
  const save: Done = (order) => {
    client.setQueryData(key, order);
    void client.invalidateQueries({ queryKey: adminKey('/admin/orders') });
    void client.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    toast.ok('Saved');
  };
  const back = { label: 'Orders', href: '/admin/orders' };
  if (error && !o) return <><AdminHead title="Order" back={back} /><ErrorState message={messageOf(error)} retry={<Button onClick={() => void refetch()}>Try again</Button>} /></>;
  if (!o) return <div role="status" className="space-y-5"><span className="sr-only">Loading</span><Skeleton className="h-12 w-72" /><Skeleton className="h-36" /><Skeleton className="h-80" /></div>;
  const close = () => setDialog(null);
  const dueReturn = o.returns.some((r) => r.type === 'RETURN' && r.status === 'RECEIVED');
  const cancelled = o.status === 'CANCELLED' || (o.status === 'REFUNDED' && !o.events.some((e) => e.status === 'DELIVERED'));
  return (
    <>
      <AdminHead
        back={back}
        title={<span className="flex flex-wrap items-center gap-3">{o.number}<OrderBadge status={o.status} /></span>}
        aside={
          <>
            {o.events.some((e) => e.status === 'CONFIRMED') && <Button variant="ghost" loading={invoice.isPending} onClick={() => invoice.mutate()}><FileText className="size-4.5" aria-hidden />Invoice</Button>}
            {can('orders:refund') && Number(o.refundable) > 0 && <Button variant={dueReturn ? 'primary' : 'outline'} onClick={() => setDialog('refund')}><Banknote className="size-4.5" aria-hidden />Refund</Button>}
            {can('orders:write') && o.canStaffCancel && !o.cancelRequest?.open && <Button variant="danger" onClick={() => setDialog('CANCELLED')}>Cancel order</Button>}
            {can('orders:write') && o.nextStatus && <Button onClick={() => setDialog(o.nextStatus)}>{STEP_BUTTON[o.nextStatus]}</Button>}
          </>
        }
      >
        Placed {formatDateTime(o.createdAt)}
      </AdminHead>

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {o.cancelRequest?.open && (
            <section className="rounded-xl border border-warn/40 bg-warn/8 p-5 sm:p-6">
              <h2 className="text-lg tracking-tight">The customer wants to cancel</h2>
              <p className="mt-2">{o.cancelRequest.reason}</p>
              <p className="nums mt-1 text-sm text-fg/80">Asked {formatDateTime(o.cancelRequest.at)}.{o.status === 'PACKED' && ' Keep the parcel here until you have answered.'}</p>
              {can('orders:write') && <div className="mt-5 flex flex-wrap gap-3"><Button size="sm" variant="danger" onClick={() => setDialog('CANCELLED')}>Cancel order</Button><Button size="sm" variant="outline" onClick={() => setDialog('decline')}>Not possible</Button></div>}
            </section>
          )}
          {cancelled ? <p className="rounded-xl border border-bad/35 bg-bad/8 p-5"><span className="font-semibold">Cancelled.</span> {o.cancelReason}</p> : (
            <Panel title="Progress" aside={o.estimatedTo && <span className="text-sm text-muted">Promised by {formatDate(o.estimatedTo)}</span>}>
              <OrderTrack status={o.status} events={o.events} />
              {o.status === 'PENDING' && o.paymentMethod === 'RAZORPAY' && <p className="mt-5 text-sm text-warn">Waiting for the payment. Only a payment that Razorpay has verified confirms this order.</p>}
              {o.shipments.length > 0 && <ul className="mt-6 space-y-2 border-t border-line pt-5 text-[0.95rem]">{o.shipments.map((s) => <li key={s.id}>{s.kind === 'REPLACEMENT' ? 'Replacement' : 'Parcel'} with {s.carrier}, <span className="nums font-semibold">{s.trackingUrl ? <a href={s.trackingUrl} target="_blank" rel="noreferrer" className="text-neon hover:underline">{s.trackingNumber}</a> : s.trackingNumber}</span><span className="text-muted">, sent {formatDate(s.shippedAt)}{s.deliveredAt && `, delivered ${formatDate(s.deliveredAt)}`}</span></li>)}</ul>}
            </Panel>
          )}
          {o.returns.map((r) => (
            <Panel key={r.id} title={r.type === 'RETURN' ? 'Return request' : 'Exchange request'} aside={<Badge tone={RETURN_TONE[r.status]}>{RETURN_LABEL[r.status]}</Badge>}>
              <ul className="space-y-1">{r.items.map((i) => <li key={i.orderItemId}>{i.quantity} × {i.name}{i.variantLabel && <span className="text-muted">, {i.variantLabel}</span>}{i.exchangeFor && <span className="text-muted">, wants {i.exchangeFor}</span>}</li>)}</ul>
              <p className="mt-3 text-sm text-muted">{formatDateTime(r.createdAt)}. {r.reason}.</p>
              {r.details && <blockquote className="mt-3 border-l-2 border-line-strong pl-4 text-[0.95rem] whitespace-pre-line">{r.details}</blockquote>}
              {r.staffNote && <p className="mt-3 text-sm">Our answer: {r.staffNote}</p>}
              {r.type === 'RETURN' && r.status === 'RECEIVED' && <p className="mt-3 text-sm text-warn">Refund the customer to finish this return.</p>}
              {can('orders:write') && <div className="mt-5"><ReturnActions request={r} onDone={save} /></div>}
            </Panel>
          ))}
          <Panel title="Items"><OrderItems items={o.items} note={(i) => <><p className="nums mt-0.5 text-sm text-muted">SKU {i.sku}</p>{i.returnedQuantity > 0 && <p className="text-sm text-warn">{i.returnedQuantity} in a return or exchange</p>}</>} /></Panel>
          <Panel title="History">
            {(can('orders:write') || can('support:write')) && <NoteForm id={o.id} onDone={save} />}
            <ol className="relative space-y-5 border-l border-line pl-6">
              {[...o.internalEvents].reverse().map((e, i) => (
                <li key={e.id} className="relative">
                  <span aria-hidden className={`absolute top-1.5 -left-[1.8rem] size-2.5 rounded-full ${i ? 'bg-raised ring-1 ring-line-strong' : 'bg-neon shadow-[0_0_12px_rgb(192_132_252)]'}`} />
                  <p>{e.message}{!e.isPublic && <Badge tone="plain" className="ml-2">Staff only</Badge>}</p>
                  <p className="nums mt-0.5 text-sm text-muted">{formatDateTime(e.at)}, {e.actor}{e.status && `, ${ORDER_STATUS_LABELS[e.status].toLowerCase()}`}</p>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Customer" aside={can('customers:read') && <Link href={`/admin/customers/${o.userId}`} className="text-sm font-semibold text-neon hover:underline">Open profile</Link>}>
            <p className="font-semibold">{o.customer.name}</p>
            <p className="mt-2 flex items-center gap-2.5 text-[0.95rem]"><Mail className="size-4 shrink-0 text-muted" aria-hidden /><a href={`mailto:${o.customer.email}`} className="truncate hover:text-neon">{o.customer.email}</a></p>
            <p className="nums mt-1.5 flex items-center gap-2.5 text-[0.95rem]"><Phone className="size-4 shrink-0 text-muted" aria-hidden /><a href={`tel:${o.customer.phone}`} className="hover:text-neon">{o.customer.phone}</a></p>
          </Panel>
          <Panel title="Deliver to"><AddressLines address={o.shippingAddress} /><p className="mt-4 text-sm text-muted">{o.shippingMethod}</p></Panel>
          <Panel title="Payment" aside={<PaymentBadge status={o.paymentStatus} />}>
            <Totals subtotal={o.subtotal} discount={o.discountTotal} coupon={o.couponCode} shipping={o.shippingFee} total={o.total} taxIncluded={o.taxIncluded} refunded={o.refundedTotal} />
            <ul className="mt-6 space-y-4 border-t border-line pt-5">
              {o.payments.map((p) => (
                <li key={p.id} className="text-sm">
                  <div className="flex items-center justify-between gap-3"><span className="font-semibold">{p.provider === 'COD' ? 'Cash on delivery' : 'Razorpay'}{p.instrument && <span className="font-normal text-muted">, {p.instrument}</span>}</span><PaymentState status={p.status} /></div>
                  {p.providerPaymentId && <p className="mt-1 truncate font-mono text-xs text-muted">{p.providerPaymentId}</p>}
                  {p.errorMessage && <p className="mt-1 text-bad">{p.errorMessage}</p>}
                  {p.events.length > 0 && <details className="mt-2"><summary className="list-none text-muted hover:text-fg hover:underline [&::-webkit-details-marker]:hidden">Payment record</summary><ul className="nums mt-2 space-y-1 text-xs text-muted">{p.events.map((e) => <li key={e.id}>{formatDateTime(e.at)}: {e.type} ({e.source.toLowerCase()})</li>)}</ul></details>}
                </li>
              ))}
            </ul>
            {o.refunds.length > 0 && (
              <ul className="mt-5 space-y-3 border-t border-line pt-5">
                {o.refunds.map((r) => <li key={r.id} className="text-sm"><span className="flex items-start justify-between gap-4"><span><span className="nums font-semibold">{rupees(r.amount)}</span> refund<span className="block text-muted">{r.reason}, {formatDate(r.processedAt ?? r.createdAt)}</span></span><Badge tone={REFUND_TONE[r.status]}>{REFUND_LABEL[r.status]}</Badge></span>{r.status === 'FAILED' && can('orders:refund') && <Button size="sm" variant="outline" className="mt-2" loading={retry.isPending} onClick={() => retry.mutate(r.id)}>Send again</Button>}</li>)}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Modal open={!!dialog} onClose={close} title={dialog === 'refund' ? 'Refund this order' : dialog === 'decline' ? 'Keep this order?' : dialog === 'CANCELLED' ? 'Cancel this order?' : dialog ? STEP_BUTTON[dialog] : ''}>
        {dialog === 'refund' ? <RefundForm order={o} onClose={close} onDone={() => { close(); toast.ok('Refund started'); void client.invalidateQueries({ queryKey: key }); }} /> : dialog === 'decline' ? <DeclineCancelForm id={o.id} onClose={close} onDone={(x) => { close(); save(x); }} /> : dialog && <StatusForm order={o} to={dialog} onClose={close} onDone={(x) => { close(); save(x); }} />}
      </Modal>
    </>
  );
}
