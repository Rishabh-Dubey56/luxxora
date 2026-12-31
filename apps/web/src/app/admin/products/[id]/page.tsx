import type { Metadata } from 'next';
import { ProductAdmin } from '@/components/admin/product-form';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Product' };

export default async function Page({ params }: PageProps<'/admin/products/[id]'>) {
  if (!(await requireStaff('products:read'))) return null;
  return <ProductAdmin id={(await params).id} />;
}
