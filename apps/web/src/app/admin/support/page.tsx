import type { Metadata } from 'next';
import { SupportAdmin } from '@/components/admin/people';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Support' };

export default async function Page() {
  if (!(await requireStaff('support:write'))) return null;
  return <SupportAdmin />;
}
