'use client';

import Image from 'next/image';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CircleCheck } from 'lucide-react';
import { ORDER_STATUS_LABELS, ORDER_STATUSES, type DashboardDto } from '@luxora/shared-types';
import { api, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime, plural, rupees } from '@/lib/format';
import { Panel } from '../orders/order-view';
import { ErrorState, Skeleton } from '../ui/bits';
import { Button } from '../ui/button';
import { RankedBars, TimeChart } from './charts';
import { AdminHead, DataTable, RowLink, useUrlState } from './kit';
import { useCan } from './shell';
import { PaymentState } from './status';

const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '12 months']] as const;
const short = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const label = (d: { date: string }) => day.format(new Date(d.date));
const whole = (n: number) => rupees(Math.round(n));

function Delta({ now, before, days }: { now: number; before: number; days: number }) {
  if (!before) return <span className="text-sm text-muted">No sales in the {days} days before</span>;
  const pct = ((now - before) / before) * 100;
  const Icon = pct >= 0 ? ArrowUpRight : ArrowDownRight;
  return <span className="nums flex items-center gap-1.5 text-sm text-muted"><span className={cn('flex items-center font-semibold', pct >= 0 ? 'text-good' : 'text-bad')}><Icon className="size-4" aria-hidden />{Math.abs(pct).toFixed(pct > -10 && pct < 10 ? 1 : 0)}%<span className="sr-only">{pct >= 0 ? ' up' : ' down'}</span></span> against the {days} days before</span>;
}

const Tile = ({ label: name, value, children, href }: { label: string; value: string; children?: React.ReactNode; href?: string }) => (
  <div className="relative rounded-xl border border-line bg-surface p-5 transition-colors has-[a]:hover:border-line-strong">
    <dt className="text-sm text-muted">{href ? <Link href={href} className="after:absolute after:inset-0 after:rounded-xl">{name}</Link> : name}</dt>
    <dd className="mt-1.5 text-[1.7rem] leading-tight font-semibold tracking-tight">{value}</dd>
    {children && <dd className="mt-1 text-sm text-muted">{children}</dd>}
  </div>
);

export function Dashboard() {
  const can = useCan();
  const { values, set } = useUrlState(['days']);
  const days = Number(values.days) || 30;
  const { data: d, error, isPlaceholderData, refetch } = useQuery({ queryKey: ['admin', 'dashboard', days], queryFn: () => api<DashboardDto>(`/admin/dashboard?days=${days}`), placeholderData: keepPreviousData });
  const ranges = (
    <div role="group" aria-label="Time range" className="flex rounded-full border border-line p-1">
      {RANGES.map(([n, text]) => <button key={n} type="button" aria-pressed={days === n} onClick={() => set({ days: n === 30 ? '' : n })} className={cn('rounded-full px-4 py-1.5 text-sm font-semibold transition-colors', days === n ? 'bg-fill text-white' : 'text-muted hover:text-fg')}>{text}</button>)}
    </div>
  );
  if (error && !d) return <><AdminHead title="Dashboard" aside={ranges} /><ErrorState message={messageOf(error)} retry={<Button onClick={() => void refetch()}>Try again</Button>} /></>;
  if (!d) return <><AdminHead title="Dashboard" aside={ranges} /><div role="status" className="space-y-5"><span className="sr-only">Loading</span><Skeleton className="h-96" /><div className="grid gap-5 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div></div></>;

  const todo = [
    [d.attention.cancelRequests, 'customer wants to cancel', 'customers want to cancel', '/admin/orders?status=CANCEL_REQUESTED', 'orders:read'],
    [d.attention.codToConfirm, 'order to confirm', 'orders to confirm', '/admin/orders?status=PENDING', 'orders:read'],
    [d.attention.returns, 'open return', 'open returns', '/admin/returns', 'orders:read'],
    [d.attention.failedRefunds, 'failed refund', 'failed refunds', '/admin/orders?status=CANCELLED', 'orders:refund'],
    [d.attention.tickets, 'support request to answer', 'support requests to answer', '/admin/support?status=OPEN', 'support:write'],
    [d.attention.reviews, 'review to check', 'reviews to check', '/admin/reviews?status=PENDING', 'reviews:write'],
    [d.lowStock.length, 'product option running low', 'product options running low', '/admin/inventory?state=LOW', 'inventory:read'],
  ] as const;
  const open = todo.filter(([n, , , , needs]) => n > 0 && can(needs));
  return (
    <>
      <AdminHead title="Dashboard" aside={ranges} />
      <div className={cn('space-y-6 transition-opacity', isPlaceholderData && 'opacity-60')}>
        <div className="grid gap-6 *:min-w-0 xl:grid-cols-[1fr_20rem]">
          <section aria-labelledby="revenue" className="rounded-xl border border-line bg-surface p-5 sm:p-7">
            <h2 id="revenue" className="font-sans text-sm font-medium text-muted">Revenue</h2>
            <p className="mt-1 font-sans text-[clamp(2.4rem,5vw,3.4rem)] leading-tight font-semibold tracking-tight">{whole(Number(d.revenue.current))}</p>
            <Delta now={Number(d.revenue.current)} before={Number(d.revenue.previous)} days={d.range.days} />
            <div className="mt-9"><TimeChart data={d.series} x={label} y={(s) => s.revenue} name="Revenue per day" format={whole} tick={(n) => `₹${short.format(n)}`} height={230} /></div>
          </section>
          <section aria-labelledby="todo" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
            <h2 id="todo" className="text-lg tracking-tight">Waiting for you</h2>
            {open.length ? (
              <ul className="mt-4 divide-y divide-line">{open.map(([n, one, many, href]) => <li key={href}><Link href={href} className="group flex items-center gap-4 py-3.5"><span className="nums min-w-9 text-2xl font-semibold text-neon">{n}</span><span className="flex-1 text-[0.95rem] leading-snug">{n === 1 ? one : many}</span><ArrowRight className="size-4 text-muted transition-transform group-hover:translate-x-1 group-hover:text-neon" aria-hidden /></Link></li>)}</ul>
            ) : <p className="mt-6 flex items-center gap-3 text-muted"><CircleCheck className="size-5 text-good" aria-hidden />All clear.</p>}
          </section>
        </div>

        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3 2xl:grid-cols-6">
          <Tile label="Orders" value={d.orders.current.toLocaleString('en-IN')} href={can('orders:read') ? '/admin/orders' : undefined}>{d.orders.previous.toLocaleString('en-IN')} before</Tile>
          <Tile label="Average order" value={whole(Number(d.averageOrderValue))} />
          <Tile label="Pending orders" value={d.pendingOrders.toLocaleString('en-IN')} href={can('orders:read') ? '/admin/orders?status=PENDING' : undefined}>Now</Tile>
          <Tile label="Cancelled orders" value={d.cancelledOrders.toLocaleString('en-IN')} href={can('orders:read') ? '/admin/orders?status=CANCELLED' : undefined}>In this range</Tile>
          <Tile label="Customers" value={d.customers.total.toLocaleString('en-IN')} href={can('customers:read') ? '/admin/customers' : undefined}>{d.customers.new} new</Tile>
          <Tile label="Products" value={d.products.total.toLocaleString('en-IN')} href={can('products:read') ? '/admin/products' : undefined}>{d.products.active} on sale</Tile>
        </dl>

        <div className="grid gap-6 *:min-w-0 xl:grid-cols-2">
          <Panel title="Orders per day"><TimeChart data={d.series} x={label} y={(s) => s.orders} name="Orders per day" kind="bars" format={(n) => plural(n, 'order')} tick={(n) => (Number.isInteger(n) ? String(n) : '')} height={190} /></Panel>
          <Panel title="Best sellers">
            {d.bestSellers.length ? <RankedBars label="Best sellers by units" format={(n) => plural(n, 'unit')} rows={d.bestSellers.map((b) => ({ key: b.productId ?? b.name, name: b.name, value: b.units, note: whole(Number(b.revenue)), lead: <span className="plinth relative size-11 shrink-0 rounded-md bg-card" aria-hidden>{b.image && <Image src={b.image} alt="" fill sizes="44px" className="object-contain p-1" />}</span> }))} /> : <p className="text-muted">No sales in this range.</p>}
          </Panel>
          <Panel title="Revenue by category">{d.byCategory.length ? <RankedBars label="Revenue by category" format={whole} rows={d.byCategory.map((c) => ({ key: c.name, name: c.name, value: c.revenue }))} /> : <p className="text-muted">No sales in this range.</p>}</Panel>
          <Panel title="Orders by status">{d.byStatus.length ? <RankedBars label="Orders by status" format={(n) => n.toLocaleString('en-IN')} rows={ORDER_STATUSES.flatMap((k) => d.byStatus.filter((s) => s.status === k)).map((s) => ({ key: s.status, name: can('orders:read') ? <Link href={`/admin/orders?status=${s.status}`} className="hover:text-neon">{ORDER_STATUS_LABELS[s.status]}</Link> : ORDER_STATUS_LABELS[s.status], value: s.count }))} /> : <p className="text-muted">No orders in this range.</p>}</Panel>
        </div>

        <section aria-labelledby="recent" className="overflow-hidden rounded-xl border border-line bg-surface">
          <h2 id="recent" className="px-5 pt-5 pb-2 text-lg tracking-tight">Recent transactions</h2>
          <DataTable label="Recent transactions" rows={d.recentTransactions} rowKey={(t) => t.id} columns={[
            { head: 'Order', cell: (t) => (can('orders:read') ? <RowLink href={`/admin/orders/${t.orderId}`} className="nums whitespace-nowrap">{t.orderNumber}</RowLink> : <span className="nums">{t.orderNumber}</span>) },
            { head: 'Customer', cell: (t) => t.customer, className: 'hidden sm:table-cell' },
            { head: 'Method', cell: (t) => (t.provider === 'COD' ? 'Cash on delivery' : 'Razorpay'), className: 'hidden md:table-cell text-muted' },
            { head: 'Status', cell: (t) => <PaymentState status={t.status} /> },
            { head: 'Date', cell: (t) => <span className="nums whitespace-nowrap text-muted">{formatDateTime(t.createdAt)}</span>, className: 'hidden lg:table-cell' },
            { head: 'Amount', cell: (t) => rupees(t.amount), num: true },
          ]} />
        </section>
      </div>
    </>
  );
}
