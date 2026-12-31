import type { Metadata } from 'next';
import { ProductsAdmin } from '@/components/admin/products';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Products' };

export default async function Page() {
  if (!(await requireStaff('products:read'))) return null;
  return <ProductsAdmin />;
}
