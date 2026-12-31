import type { Metadata } from 'next';
import { ReturnsAdmin } from '@/components/admin/orders';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Returns' };

export default async function Page() {
  if (!(await requireStaff('orders:read'))) return null;
  return <ReturnsAdmin />;
}
