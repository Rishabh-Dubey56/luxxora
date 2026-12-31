import type { Metadata } from 'next';
import { TicketAdmin } from '@/components/admin/people';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Support request' };

export default async function Page({ params }: PageProps<'/admin/support/[id]'>) {
  if (!(await requireStaff('support:write'))) return null;
  return <TicketAdmin id={(await params).id} />;
}
