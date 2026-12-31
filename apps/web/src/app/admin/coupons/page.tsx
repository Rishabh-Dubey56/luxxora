import type { Metadata } from 'next';
import { CouponsAdmin } from '@/components/admin/coupons';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Coupons' };

export default async function Page() {
  if (!(await requireStaff('coupons:write'))) return null;
  return <CouponsAdmin />;
}
