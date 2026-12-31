'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, TicketPercent } from 'lucide-react';
import type { AdminCoupon } from '@luxora/shared-types';
import { couponSchema } from '@luxora/validation';
import { api } from '@/lib/api';
import { formatDate, rupees } from '@/lib/format';
import { useApiForm } from '@/lib/use-api-form';
import { Badge } from '../ui/bits';
import { Button } from '../ui/button';
import { ConfirmButton } from '../ui/confirm';
import { Modal } from '../ui/dialog';
import { Checkbox, Field, FormError, Input, Select, Switch } from '../ui/form';
import { toast } from '../ui/toast';
import { ProductPicker, toLocalInput, useCategories, type Picked } from './fields';
import { adminKey, AdminHead, AdminList, RowButton } from './kit';

const worth = (c: AdminCoupon) => (c.type === 'PERCENT' ? `${Number(c.value)}% off` : `${rupees(c.value)} off`);
function state(c: AdminCoupon): [string, 'good' | 'plain' | 'warn'] {
  const now = Date.now();
  if (!c.isActive) return ['Off', 'plain'];
  if (c.expiresAt && Date.parse(c.expiresAt) < now) return ['Expired', 'plain'];
  if (c.startsAt && Date.parse(c.startsAt) > now) return ['Starts later', 'warn'];
  if (c.usageLimit && c.usedCount >= c.usageLimit) return ['Used up', 'plain'];
  return ['Active', 'good'];
}

function CouponForm({ coupon: c, onDone, onClose }: { coupon: AdminCoupon | null; onDone: () => void; onClose: () => void }) {
  const { data: categories = [] } = useCategories();
  const [products, setProducts] = useState<Picked[]>(c?.products ?? []);
  const form = useApiForm(couponSchema, {
    defaultValues: {
      code: c?.code ?? '', description: c?.description ?? '', type: c?.type ?? 'PERCENT', value: c ? String(Number(c.value)) : '', minOrderAmount: c?.minOrderAmount ?? '', maxDiscount: c?.maxDiscount ?? '', startsAt: toLocalInput(c?.startsAt), expiresAt: toLocalInput(c?.expiresAt),
      usageLimit: c?.usageLimit ?? '', perUserLimit: c?.perUserLimit ?? '', isActive: c?.isActive ?? true, productIds: c?.productIds ?? [], categoryIds: c?.categoryIds ?? [],
    },
    onSubmit: async (v) => {
      await api(c ? `/admin/coupons/${c.id}` : '/admin/coupons', { method: c ? 'PATCH' : 'POST', body: v });
      toast.ok('Coupon saved');
      onDone();
    },
  });
  const percent = form.watch('type') === 'PERCENT';
  const chosen = form.watch('categoryIds') ?? [];
  return (
    <form noValidate onSubmit={form.submit} className="grid gap-5 sm:grid-cols-2">
      <Field label="Code" error={form.err('code')} className="sm:col-span-2"><Input autoCapitalize="characters" autoComplete="off" className="uppercase" {...form.register('code')} /></Field>
      <Field label="Description" optional hint="Shoppers see this in the cart." error={form.err('description')} className="sm:col-span-2"><Input {...form.register('description')} /></Field>
      <Field label="Kind"><Select {...form.register('type')}><option value="PERCENT">Percentage</option><option value="FIXED">Fixed amount</option></Select></Field>
      <Field label={percent ? 'Percent off' : 'Rupees off'} error={form.err('value')}><Input inputMode="decimal" {...form.register('value')} /></Field>
      <Field label="Minimum order" optional={percent} error={form.err('minOrderAmount')}><Input inputMode="decimal" {...form.register('minOrderAmount')} /></Field>
      <Field label="Largest discount" optional error={form.err('maxDiscount')}><Input inputMode="decimal" {...form.register('maxDiscount')} /></Field>
      <Field label="Starts" optional error={form.err('startsAt')}><Input type="datetime-local" {...form.register('startsAt')} /></Field>
      <Field label="Ends" optional error={form.err('expiresAt')}><Input type="datetime-local" {...form.register('expiresAt')} /></Field>
      <Field label="Total uses" optional hint="Empty means no limit." error={form.err('usageLimit')}><Input type="number" min={1} {...form.register('usageLimit')} /></Field>
      <Field label="Uses per person" optional error={form.err('perUserLimit')}><Input type="number" min={1} {...form.register('perUserLimit')} /></Field>
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-sm font-semibold">Only for these categories <span className="font-normal text-muted">(optional)</span></legend>
        <div className="grid gap-2.5 sm:grid-cols-2">{categories.map((k) => <Checkbox key={k.id} checked={chosen.includes(k.id)} onChange={(e) => form.setValue('categoryIds', e.target.checked ? [...chosen, k.id] : chosen.filter((x) => x !== k.id), { shouldDirty: true })}>{k.name}</Checkbox>)}</div>
      </fieldset>
      <div className="sm:col-span-2"><ProductPicker label="Only for these products (optional)" hint="With neither chosen, the coupon covers the whole shop." value={products} onChange={(v) => { setProducts(v); form.setValue('productIds', v.map((p) => p.id), { shouldDirty: true }); }} /></div>
      <div className="sm:col-span-2"><Switch label="Active" {...form.register('isActive')} /></div>
      <div className="space-y-4 sm:col-span-2"><FormError>{form.formError}</FormError><div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={form.busy}>Save coupon</Button></div></div>
    </form>
  );
}

export function CouponsAdmin() {
  const client = useQueryClient();
  const [editing, setEditing] = useState<AdminCoupon | 'new' | null>(null);
  const reload = () => client.invalidateQueries({ queryKey: adminKey('/admin/coupons') });
  const add = <Button onClick={() => setEditing('new')}><Plus className="size-4.5" aria-hidden />Add coupon</Button>;
  return (
    <>
      <AdminHead title="Coupons" aside={add} />
      <AdminList<AdminCoupon>
        path="/admin/coupons"
        label="Coupons"
        empty={{ icon: TicketPercent, title: 'No coupons yet', action: add }}
        columns={[
          { head: 'Code', cell: (c) => <><RowButton onClick={() => setEditing(c)} className="nums">{c.code}</RowButton><span className="line-clamp-1 max-w-md text-sm text-muted">{c.description}</span></> },
          { head: 'Discount', cell: (c) => <><span className="block whitespace-nowrap">{worth(c)}</span><span className="block text-sm text-muted">{c.minOrderAmount ? `from ${rupees(c.minOrderAmount)}` : 'any order'}</span></>, className: 'hidden sm:table-cell' },
          { head: 'Ends', cell: (c) => <span className="nums whitespace-nowrap text-muted">{c.expiresAt ? formatDate(c.expiresAt) : 'Never'}</span>, className: 'hidden lg:table-cell' },
          { head: 'State', cell: (c) => { const [text, tone] = state(c); return <Badge tone={tone}>{text}</Badge>; } },
          { head: 'Used', cell: (c) => <>{c.usedCount}{c.usageLimit && <span className="text-muted"> of {c.usageLimit}</span>}</>, num: true },
          { head: <span className="sr-only">Actions</span>, cell: (c) => <ConfirmButton size="sm" variant="ghost" className="relative z-1" label={`Delete ${c.code}`} title={`Delete ${c.code}?`} body="A coupon that has been used stays in the records and is switched off instead." action="Delete" onConfirm={async () => { await api(`/admin/coupons/${c.id}`, { method: 'DELETE' }); await reload(); }}>Delete</ConfirmButton>, className: 'hidden w-px md:table-cell' },
        ]}
      />
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add a coupon' : 'Edit coupon'} className="w-[min(42rem,calc(100vw-2rem))]">{editing && <CouponForm coupon={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); void reload(); }} />}</Modal>
    </>
  );
}
