import type { Metadata } from 'next';
import { SubscribersAdmin } from '@/components/admin/people';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Subscribers' };

export default async function Page() {
  if (!(await requireStaff('content:write'))) return null;
  return <SubscribersAdmin />;
}
