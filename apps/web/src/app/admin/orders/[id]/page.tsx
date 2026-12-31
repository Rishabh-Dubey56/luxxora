import type { Metadata } from 'next';
import { OrderAdmin } from '@/components/admin/order-detail';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Order' };

export default async function Page({ params }: PageProps<'/admin/orders/[id]'>) {
  if (!(await requireStaff('orders:read'))) return null;
  return <OrderAdmin id={(await params).id} />;
}
