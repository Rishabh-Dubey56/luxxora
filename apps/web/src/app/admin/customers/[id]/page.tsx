import type { Metadata } from 'next';
import { CustomerAdmin } from '@/components/admin/customers';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Customer' };

export default async function Page({ params }: PageProps<'/admin/customers/[id]'>) {
  if (!(await requireStaff('customers:read'))) return null;
  return <CustomerAdmin id={(await params).id} />;
}
