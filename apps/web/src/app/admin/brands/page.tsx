import type { Metadata } from 'next';
import { BrandsAdmin } from '@/components/admin/taxonomy';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Brands' };

export default async function Page() {
  if (!(await requireStaff('products:write'))) return null;
  return <BrandsAdmin />;
}
