'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes } from 'lucide-react';
import type { InventoryRow, Page, StockMovementRow } from '@luxora/shared-types';
import { stockAdjustSchema } from '@luxora/validation';
import { api, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { useApiForm } from '@/lib/use-api-form';
import { Badge, Skeleton } from '../ui/bits';
import { Button } from '../ui/button';
import { Sheet } from '../ui/dialog';
import { Field, FormError, Input, Select } from '../ui/form';
import { toast } from '../ui/toast';
import { adminKey, AdminHead, AdminList, RowButton, type Column } from './kit';
import { useCan } from './shell';

const STATE = { OK: ['In stock', 'good'], LOW: ['Low', 'warn'], OUT: ['Sold out', 'bad'] } as const;
const MOVE: Record<string, string> = { RECEIPT: 'Opening stock', SALE: 'Sold', RESERVATION: 'Held for an order', RELEASE: 'Released', RESTOCK: 'Back in stock', ADJUSTMENT: 'Adjusted', EXCHANGE: 'Sent as exchange' };
const REASONS = ['Delivery from supplier', 'Stock count', 'Damaged or lost', 'Found in the warehouse', 'Other'];
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

const movementColumns = (withProduct: boolean): Column<StockMovementRow>[] => [
  { head: 'When', cell: (m) => <span className="nums whitespace-nowrap text-muted">{formatDateTime(m.createdAt)}</span> },
  ...(withProduct ? [{ head: 'Product', cell: (m: StockMovementRow) => <><span className="line-clamp-1">{m.productName}</span><span className="nums text-sm text-muted">{m.sku}</span></> }] : []),
  { head: 'What', cell: (m) => <><span className="block">{MOVE[m.type] ?? m.type}</span><span className="block text-sm text-muted">{[m.orderNumber, m.reason, m.actor].filter(Boolean).join(', ')}</span></> },
  { head: 'Change', cell: (m) => <><span className={cn('font-semibold', m.onHandDelta > 0 ? 'text-good' : m.onHandDelta < 0 ? 'text-bad' : '')}>{m.onHandDelta ? signed(m.onHandDelta) : '0'}</span>{m.reservedDelta !== 0 && <span className="block text-sm text-muted">{signed(m.reservedDelta)} held</span>}</>, num: true },
  { head: 'After', cell: (m) => m.onHandAfter, num: true },
];

function Adjust({ row, onDone }: { row: InventoryRow; onDone: (row: InventoryRow) => void }) {
  const [reason, setReason] = useState(REASONS[0]!);
  const form = useApiForm(stockAdjustSchema, {
    defaultValues: { delta: '', reason: REASONS[0]!, lowStockThreshold: row.lowStockThreshold },
    onSubmit: async (v) => {
      onDone(await api<InventoryRow>(`/admin/inventory/${row.variantId}`, { method: 'PATCH', body: v }));
      form.reset({ delta: '', reason: form.getValues('reason'), lowStockThreshold: v.lowStockThreshold });
    },
  });
  const delta = Number(form.watch('delta')) || 0;
  return (
    <form noValidate onSubmit={form.submit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Change by" error={form.err('delta')} hint={delta ? `${row.onHand} becomes ${row.onHand + delta}` : 'For example 20 or -1'}><Input inputMode="numeric" {...form.register('delta')} /></Field>
        <Field label="Warn me below" error={form.err('lowStockThreshold')}><Input type="number" min={0} {...form.register('lowStockThreshold')} /></Field>
      </div>
      <Field label="Reason"><Select value={reason} onChange={(e) => { setReason(e.target.value); form.setValue('reason', e.target.value === 'Other' ? '' : e.target.value); }}>{REASONS.map((r) => <option key={r}>{r}</option>)}</Select></Field>
      {reason === 'Other' && <Field label="Tell us more" error={form.err('reason')}><Input {...form.register('reason')} /></Field>}
      <FormError>{form.formError}</FormError>
      <Button type="submit" className="w-full" loading={form.busy}>Save</Button>
    </form>
  );
}

function History({ variantId }: { variantId: string }) {
  const { data, error } = useQuery({ queryKey: [...adminKey('/admin/inventory/movements'), variantId], queryFn: () => api<Page<StockMovementRow>>(`/admin/inventory/movements?pageSize=30&variantId=${variantId}`) });
  if (error) return <FormError>{messageOf(error)}</FormError>;
  if (!data) return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>;
  return (
    <ol className="space-y-4">
      {data.items.map((m) => <li key={m.id} className="flex items-start justify-between gap-4 text-[0.94rem]"><span><span className="block">{MOVE[m.type] ?? m.type}{m.orderNumber && <span className="nums text-muted">, {m.orderNumber}</span>}</span><span className="nums block text-sm text-muted">{formatDateTime(m.createdAt)}{m.reason && `, ${m.reason}`}{m.actor && `, ${m.actor}`}</span></span><span className="nums shrink-0 text-right"><span className={cn('font-semibold', m.onHandDelta > 0 ? 'text-good' : m.onHandDelta < 0 ? 'text-bad' : 'text-muted')}>{m.onHandDelta ? signed(m.onHandDelta) : `${signed(m.reservedDelta)} held`}</span><span className="block text-sm text-muted">{m.onHandAfter} left</span></span></li>)}
    </ol>
  );
}

export function InventoryAdmin() {
  const can = useCan();
  const client = useQueryClient();
  const [view, setView] = useState<'stock' | 'moves'>('stock');
  const [row, setRow] = useState<InventoryRow | null>(null);
  return (
    <>
      <AdminHead title="Inventory" aside={<div role="group" aria-label="View" className="flex rounded-full border border-line p-1">{([['stock', 'Stock'], ['moves', 'Movements']] as const).map(([k, text]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={cn('rounded-full px-4 py-1.5 text-sm font-semibold', view === k ? 'bg-fill text-white' : 'text-muted hover:text-fg')}>{text}</button>)}</div>} />
      {view === 'stock' ? (
        <AdminList<InventoryRow & { id?: string }>
          path="/admin/inventory"
          label="Stock"
          rowKey={(r) => r.variantId}
          search="Search product or SKU"
          filters={[{ name: 'state', label: 'Any level', options: [['LOW', 'Running low'], ['OUT', 'Sold out']] }]}
          empty={{ icon: Boxes, title: 'Nothing in stock yet', text: 'Stock appears here when you add products.' }}
          columns={[
            { head: 'Product', cell: (r) => <span className="flex items-center gap-3.5"><span className="plinth relative size-11 shrink-0 rounded-md bg-card" aria-hidden>{r.image && <Image src={r.image} alt="" fill sizes="44px" className="object-contain p-1" />}</span><span><RowButton onClick={() => setRow(r)}>{r.productName}</RowButton><span className="block text-sm text-muted">{r.variantLabel}</span></span></span> },
            { head: 'SKU', cell: (r) => <span className="nums text-sm whitespace-nowrap text-muted">{r.sku}</span>, className: 'hidden lg:table-cell' },
            { head: 'Level', cell: (r) => <Badge tone={STATE[r.state][1]}>{STATE[r.state][0]}</Badge>, className: 'hidden sm:table-cell' },
            { head: 'In stock', cell: (r) => r.onHand, num: true, className: 'hidden md:table-cell' },
            { head: 'Held', cell: (r) => r.reserved, num: true, className: 'hidden md:table-cell' },
            { head: 'Free to sell', cell: (r) => <span className="font-semibold">{r.available}</span>, num: true },
          ]}
        />
      ) : (
        <AdminList<StockMovementRow> path="/admin/inventory/movements" label="Stock movements" columns={movementColumns(true)} empty={{ icon: Boxes, title: 'No movements yet' }} />
      )}
      <Sheet open={!!row} onClose={() => setRow(null)} title={row?.productName ?? ''} className="w-[min(30rem,100vw)]">
        {row && (
          <div className="space-y-8 px-5 pb-8 sm:px-6">
            <div>
              <p className="nums text-sm text-muted">{[row.variantLabel, row.sku].filter(Boolean).join(', ')}</p>
              <dl className="mt-4 grid grid-cols-3 gap-3 text-center">{[['In stock', row.onHand], ['Held', row.reserved], ['Free to sell', row.available]].map(([k, n]) => <div key={k} className="rounded-lg border border-line py-3"><dd className="text-2xl font-semibold">{n}</dd><dt className="text-sm text-muted">{k}</dt></div>)}</dl>
            </div>
            {can('inventory:write') && <Adjust key={row.variantId} row={row} onDone={(next) => { setRow(next); toast.ok('Stock updated'); void client.invalidateQueries({ queryKey: adminKey('/admin/inventory') }); void client.invalidateQueries({ queryKey: adminKey('/admin/inventory/movements') }); }} />}
            <div><h3 className="mb-4 text-lg tracking-tight">History</h3><History variantId={row.variantId} /></div>
          </div>
        )}
      </Sheet>
    </>
  );
}
