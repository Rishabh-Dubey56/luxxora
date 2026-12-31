import type { Metadata } from 'next';
import Link from 'next/link';
import { Truck } from 'lucide-react';
import type { OrderSummary, Page as PageOf } from '@luxora/shared-types';
import { SessionRestore } from '@/components/auth/session-restore';
import { PageHead } from '@/components/layout/page-head';
import { Panel } from '@/components/orders/order-view';
import { OrderTrack } from '@/components/orders/track';
import { EmptyState, OrderBadge } from '@/components/ui/bits';
import { ButtonLink } from '@/components/ui/button';
import { formatShortDate, plural } from '@/lib/format';
import { requireUser, serverApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Order tracking' };

export default async function TrackingPage() {
  if (!(await requireUser())) return <SessionRestore />;
  const orders = await serverApi<PageOf<OrderSummary>>('/orders?active=true&pageSize=50', { asUser: true });
  return (
    <>
      <PageHead title="Tracking">Orders that are still moving.</PageHead>
      {orders.items.length ? (
        <div className="space-y-5">
          {orders.items.map((o) => (
            <Panel key={o.id} title={<Link href={`/account/orders/${o.id}`} className="hover:text-neon">{o.firstItemName}{o.itemCount > 1 && ` and ${plural(o.itemCount - 1, 'more item')}`}</Link>} aside={<OrderBadge status={o.status} />}>
              <OrderTrack status={o.status} />
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm text-muted">
                <span className="nums">{o.number}{o.estimatedTo && o.status !== 'RETURN_REQUESTED' && <>, arrives by <span className="font-semibold text-fg">{formatShortDate(o.estimatedTo)}</span></>}</span>
                <Link href={`/account/orders/${o.id}`} className="font-semibold text-neon hover:underline">See details</Link>
              </div>
            </Panel>
          ))}
        </div>
      ) : (
        <EmptyState icon={Truck} title="Nothing on the way" action={<ButtonLink href="/account/orders" variant="outline">See all orders</ButtonLink>}>Orders show up here from the moment you place them until they reach you.</EmptyState>
      )}
    </>
  );
}
