import type { Metadata } from 'next';
import { BRAND } from '@luxora/shared-types';
import { AdminShell } from '@/components/admin/shell';
import { SessionRestore } from '@/components/auth/session-restore';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: { default: 'Admin', template: `%s | ${BRAND.name} admin` }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: LayoutProps<'/admin'>) {
  const user = await requireStaff();
  if (!user) return <SessionRestore />;
  return <AdminShell user={user}>{children}</AdminShell>;
}
