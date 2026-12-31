import type { Metadata } from 'next';
import { StaffAdmin } from '@/components/admin/people';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Staff' };

export default async function Page() {
  if (!(await requireStaff('staff:write'))) return null;
  return <StaffAdmin />;
}
