'use client';

import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { ORDER_STATUS_LABELS, type OrderDetail, type ProductDetail } from '@luxora/shared-types';
import { cancelOrderSchema, RETURN_REASONS, returnRequestSchema } from '@luxora/validation';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useApiForm } from '@/lib/use-api-form';
import { QuantityPicker } from '../product/buy-box';
import { Button } from '../ui/button';
import { Modal } from '../ui/dialog';
import { Checkbox, Field, FormError, Select, Textarea } from '../ui/form';

type Done = (order: OrderDetail) => void;
const CANCEL_REASONS = ['I ordered by mistake', 'I found a better price', 'Delivery takes too long', 'I want to change the order', 'I changed my mind'];

export function CancelDialog({ order, open, onClose, onDone }: { order: OrderDetail; open: boolean; onClose: () => void; onDone: Done }) {
  const [reason, setReason] = useState(CANCEL_REASONS[0]!);
  const form = useApiForm(cancelOrderSchema, {
    defaultValues: { reason: '' },
    onSubmit: async (v) => {
      onDone(await api<OrderDetail>(`/orders/${order.id}/cancel`, { method: 'POST', body: v }));
      onClose();
    },
  });
  const other = reason === 'other';
  const ask = order.canRequestCancel;
  return (
    <Modal open={open} onClose={onClose} title={ask ? 'Ask us to cancel this order?' : 'Cancel this order?'}>
      <form noValidate className="space-y-5" onSubmit={(e) => { if (!other) form.setValue('reason', reason); return form.submit(e); }}>
        <p className="text-muted">{ask ? `It is already ${ORDER_STATUS_LABELS[order.status].toLowerCase()}, so our team has to stop the parcel. We will answer by email.` : order.paymentStatus === 'PAID' ? 'We refund the full amount to the way you paid. Banks usually take 5 to 7 working days.' : 'Nothing has been charged.'}</p>
        <Field label="Reason"><Select value={reason} onChange={(e) => setReason(e.target.value)}>{CANCEL_REASONS.map((r) => <option key={r}>{r}</option>)}<option value="other">Something else</option></Select></Field>
        {other && <Field label="Tell us more" error={form.err('reason')}><Textarea rows={3} {...form.register('reason')} /></Field>}
        <FormError>{form.formError}</FormError>
        <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Keep the order</Button><Button type="submit" variant="danger" loading={form.busy}>{ask ? 'Send request' : 'Cancel order'}</Button></div>
      </form>
    </Modal>
  );
}

export function ReturnDialog({ order, open, onClose, onDone }: { order: OrderDetail; open: boolean; onClose: () => void; onDone: Done }) {
  const items = order.items.filter((i) => i.isReturnable && i.returnedQuantity < i.quantity);
  const form = useApiForm(returnRequestSchema, {
    defaultValues: { type: 'RETURN', details: '', items: items.length === 1 ? [{ orderItemId: items[0]!.id, quantity: 1 }] : [] },
    onSubmit: async (v) => {
      onDone(await api<OrderDetail>(`/orders/${order.id}/returns`, { method: 'POST', body: v }));
      onClose();
    },
  });
  const type = form.watch('type');
  const picked = form.watch('items') as { orderItemId: string; quantity: number; exchangeVariantId?: string }[];
  const setPicked = (next: typeof picked) => form.setValue('items', next, { shouldValidate: form.formState.isSubmitted });
  const change = (id: string, patch: Partial<(typeof picked)[number]>) => setPicked(picked.map((p) => (p.orderItemId === id ? { ...p, ...patch } : p)));

  // Exchanges are for another option of the same product at the same price, so only those are offered.
  const slugs = open && type === 'EXCHANGE' ? [...new Set(items.filter((i) => picked.some((p) => p.orderItemId === i.id)).map((i) => i.slug))] : [];
  const products = useQueries({ queries: slugs.map((slug) => ({ queryKey: ['product', slug], queryFn: () => api<ProductDetail>(`/products/${slug}`), staleTime: 60_000 })) });
  const optionsFor = (item: (typeof items)[number]) =>
    products.find((p) => p.data?.slug === item.slug)?.data?.variants.filter((v) => v.available > 0 && (v.id === item.variantId || v.price === item.unitPrice)) ?? [];

  return (
    <Modal open={open} onClose={onClose} title="Return or exchange" className="w-[min(40rem,calc(100vw-2rem))]">
      <form noValidate className="space-y-6" onSubmit={form.submit}>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">What would you like?</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {([['RETURN', 'Send it back', 'Get your money back.'], ['EXCHANGE', 'Swap it', 'For another option at the same price.']] as const).map(([value, title, text]) => (
              <label key={value} className={cn('rounded-lg border p-4 has-focus-visible:outline-2 has-focus-visible:outline-neon', type === value ? 'border-neon bg-primary/12' : 'border-line hover:border-line-strong')}>
                <input type="radio" value={value} className="sr-only" {...form.register('type')} /><span className="block font-semibold">{title}</span><span className="text-sm text-muted">{text}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">Which items?</legend>
          <ul className="divide-y divide-line">
            {items.map((i) => {
              const pick = picked.find((p) => p.orderItemId === i.id);
              const left = i.quantity - i.returnedQuantity;
              const options = optionsFor(i);
              return (
                <li key={i.id} className="space-y-3 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Checkbox checked={!!pick} onChange={(e) => setPicked(e.target.checked ? [...picked, { orderItemId: i.id, quantity: 1 }] : picked.filter((p) => p.orderItemId !== i.id))}><span className="font-semibold">{i.name}</span>{i.variantLabel && <span className="text-muted">, {i.variantLabel}</span>}</Checkbox>
                    {pick && left > 1 && <QuantityPicker small label={`How many of ${i.name}`} value={pick.quantity} max={left} onChange={(quantity) => change(i.id, { quantity })} />}
                  </div>
                  {pick && type === 'EXCHANGE' && (
                    <Field label="Swap for">
                      <Select value={pick.exchangeVariantId ?? ''} onChange={(e) => change(i.id, { exchangeVariantId: e.target.value || undefined })}>
                        <option value="">{products.some((p) => p.isPending) ? 'Loading options' : options.length ? 'Choose an option' : 'Nothing to swap for right now'}</option>
                        {options.map((v) => <option key={v.id} value={v.id}>{[v.color, v.size].filter(Boolean).join(', ') || 'The same again'}{v.id === i.variantId ? ' (the same again)' : ''}</option>)}
                      </Select>
                    </Field>
                  )}
                </li>
              );
            })}
          </ul>
          {form.err('items') && <p className="text-sm text-bad">{form.err('items')}</p>}
        </fieldset>
        <Field label="Why?" error={form.err('reason')}><Select defaultValue="" {...form.register('reason')}><option value="" disabled>Choose a reason</option>{RETURN_REASONS.map((r) => <option key={r}>{r}</option>)}</Select></Field>
        <Field label="Anything we should know" optional error={form.err('details')}><Textarea rows={3} {...form.register('details')} /></Field>
        <FormError>{form.formError}</FormError>
        <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Go back</Button><Button type="submit" loading={form.busy} disabled={type === 'EXCHANGE' && picked.some((p) => !p.exchangeVariantId)}>Send request</Button></div>
      </form>
    </Modal>
  );
}
