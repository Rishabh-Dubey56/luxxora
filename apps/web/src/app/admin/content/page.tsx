import type { Metadata } from 'next';
import { ContentAdmin } from '@/components/admin/content';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Homepage' };

export default async function Page() {
  if (!(await requireStaff('content:write'))) return null;
  return <ContentAdmin />;
}
