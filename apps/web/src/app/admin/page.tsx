import { redirect } from 'next/navigation';
import { Dashboard } from '@/components/admin/dashboard';
import { allowedLinks } from '@/components/admin/nav';
import { requireStaff } from '@/lib/server-api';

export default async function AdminPage() {
  const user = await requireStaff();
  if (!user) return null;
  // Some roles have no dashboard, so they start on the first page they can use.
  if (!user.permissions.includes('dashboard:read')) redirect(allowedLinks(user.permissions)[0]!.items[0]!.href);
  return <Dashboard />;
}
