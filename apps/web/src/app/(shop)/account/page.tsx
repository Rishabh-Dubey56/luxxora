import Link from 'next/link';
import { ArrowRight, Bell, Package } from 'lucide-react';
import type { AddressDto, NotificationDto, OrderSummary, Page as PageOf } from '@luxora/shared-types';
import { ACTIVE_STATUSES } from '@luxora/shared-types';
import { AddressLines } from '@/components/account/address';
import { SessionRestore } from '@/components/auth/session-restore';
import { PageHead } from '@/components/layout/page-head';
import { OrderCard } from '@/components/orders/order-card';
import { Panel } from '@/components/orders/order-view';
import { OrderTrack } from '@/components/orders/track';
import { EmptyState } from '@/components/ui/bits';
import { ButtonLink } from '@/components/ui/button';
import { formatDateTime, formatShortDate } from '@/lib/format';
import { requireUser, serverApi } from '@/lib/server-api';

const More = ({ href, children }: { href: string; children: string }) => <Link href={href} className="inline-flex items-center gap-1.5 text-sm font-semibold text-neon hover:underline">{children}<ArrowRight className="size-4" aria-hidden /></Link>;

export default async function AccountPage() {
  const user = await requireUser();
  if (!user) return <SessionRestore />;
  const [orders, addresses, news] = await Promise.all([
    serverApi<PageOf<OrderSummary>>('/orders?pageSize=4', { asUser: true }),
    serverApi<AddressDto[]>('/account/addresses', { asUser: true }),
    serverApi<PageOf<NotificationDto>>('/notifications?pageSize=3', { asUser: true }),
  ]);
  const moving = orders.items.find((o) => ACTIVE_STATUSES.includes(o.status) && o.status !== 'PENDING');
  const home = addresses.find((a) => a.isDefault) ?? addresses[0];
  return (
    <>
      <PageHead title={`Hello, ${user.name.split(' ')[0]}`} />
      <div className="space-y-6">
        {moving && (
          <Panel title={<Link href={`/account/orders/${moving.id}`} className="hover:text-neon">{moving.status === 'SHIPPED' || moving.status === 'OUT_FOR_DELIVERY' ? 'On its way' : 'In progress'}: {moving.firstItemName}</Link>} aside={moving.estimatedTo && <span className="text-sm text-muted">Arrives by <span className="font-semibold text-fg">{formatShortDate(moving.estimatedTo)}</span></span>}>
            <OrderTrack status={moving.status} />
          </Panel>
        )}
        <section aria-labelledby="recent">
          <div className="mb-4 flex items-center justify-between"><h2 id="recent" className="text-xl tracking-tight">Recent orders</h2>{orders.total > 0 && <More href="/account/orders">All orders</More>}</div>
          {orders.items.length ? <div className="space-y-3">{orders.items.map((o) => <OrderCard key={o.id} order={o} />)}</div> : <div className="rounded-xl border border-line bg-surface"><EmptyState icon={Package} title="No orders yet" action={<ButtonLink href="/shop">Start shopping</ButtonLink>} className="py-10" /></div>}
        </section>
        <div className="grid gap-6 md:grid-cols-2">
          <Panel title="Delivery address" aside={<More href="/account/addresses">{home ? 'Manage' : 'Add one'}</More>}>{home ? <AddressLines address={home} /> : <p className="text-muted">Save an address and checkout fills it in for you.</p>}</Panel>
          <Panel title="News" aside={<More href="/account/notifications">See all</More>}>
            {news.items.length ? <ul className="space-y-4">{news.items.map((n) => <li key={n.id} className="flex gap-3"><Bell className={`mt-1 size-4 shrink-0 ${n.readAt ? 'text-muted' : 'text-neon'}`} aria-hidden /><span>{n.link ? <Link href={n.link} className="font-semibold hover:text-neon">{n.title}</Link> : <span className="font-semibold">{n.title}</span>}<span className="nums block text-sm text-muted">{formatDateTime(n.createdAt)}</span></span></li>)}</ul> : <p className="text-muted">Nothing new.</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}
