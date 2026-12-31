import type { Metadata } from 'next';
import { Package } from 'lucide-react';
import type { OrderSummary, Page as PageOf } from '@luxora/shared-types';
import { SessionRestore } from '@/components/auth/session-restore';
import { PageHead } from '@/components/layout/page-head';
import { OrderCard } from '@/components/orders/order-card';
import { EmptyState, Pagination } from '@/components/ui/bits';
import { ButtonLink } from '@/components/ui/button';
import { requireUser, serverApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'My orders' };

export default async function OrdersPage({ searchParams }: PageProps<'/account/orders'>) {
  if (!(await requireUser())) return <SessionRestore />;
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const orders = await serverApi<PageOf<OrderSummary>>(`/orders?page=${page}`, { asUser: true });
  return (
    <>
      <PageHead title="My orders" />
      {orders.items.length ? (
        <><div className="space-y-3">{orders.items.map((o) => <OrderCard key={o.id} order={o} />)}</div><div className="mt-8"><Pagination page={orders.page} pageCount={orders.pageCount} href={(n) => `/account/orders?page=${n}`} /></div></>
      ) : (
        <EmptyState icon={Package} title="No orders yet" action={<ButtonLink href="/shop">Start shopping</ButtonLink>}>Everything you buy shows up here, with tracking, invoices and returns.</EmptyState>
      )}
    </>
  );
}
