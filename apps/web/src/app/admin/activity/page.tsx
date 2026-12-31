import type { Metadata } from 'next';
import { ActivityAdmin } from '@/components/admin/people';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Activity' };

export default async function Page() {
  if (!(await requireStaff('audit:read'))) return null;
  return <ActivityAdmin />;
}
