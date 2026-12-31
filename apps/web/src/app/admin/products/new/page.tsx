import type { Metadata } from 'next';
import { ProductAdmin } from '@/components/admin/product-form';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Add a product' };

export default async function Page() {
  if (!(await requireStaff('products:write'))) return null;
  return <ProductAdmin id="new" />;
}
