import type { Metadata } from 'next';
import { OrdersAdmin } from '@/components/admin/orders';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Orders' };

export default async function Page() {
  if (!(await requireStaff('orders:read'))) return null;
  return <OrdersAdmin />;
}
