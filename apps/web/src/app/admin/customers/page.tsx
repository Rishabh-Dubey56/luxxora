import type { Metadata } from 'next';
import { CustomersAdmin } from '@/components/admin/customers';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Customers' };

export default async function Page() {
  if (!(await requireStaff('customers:read'))) return null;
  return <CustomersAdmin />;
}
