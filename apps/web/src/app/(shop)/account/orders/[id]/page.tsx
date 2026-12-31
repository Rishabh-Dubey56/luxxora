import type { Metadata } from 'next';
import type { OrderDetail, PublicConfig } from '@luxora/shared-types';
import { SessionRestore } from '@/components/auth/session-restore';
import { OrderView } from '@/components/orders/order-view';
import { Breadcrumbs } from '@/components/ui/bits';
import { requireUser, serverApi, serverApiOr404 } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Order' };

export default async function OrderPage({ params }: PageProps<'/account/orders/[id]'>) {
  if (!(await requireUser())) return <SessionRestore />;
  const { id } = await params;
  const [order, config] = await Promise.all([serverApiOr404<OrderDetail>(`/orders/${id}`, { asUser: true }), serverApi<PublicConfig>('/content/config')]);
  return (
    <>
      <div className="mb-5"><Breadcrumbs items={[{ name: 'My orders', href: '/account/orders' }, { name: order.number }]} /></div>
      <OrderView initial={order} config={config} />
    </>
  );
}
