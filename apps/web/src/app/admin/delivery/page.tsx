import type { Metadata } from 'next';
import { DeliveryAdmin } from '@/components/admin/content';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Delivery' };

export default async function Page() {
  if (!(await requireStaff('content:write'))) return null;
  return <DeliveryAdmin />;
}
