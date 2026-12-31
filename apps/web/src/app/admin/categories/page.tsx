import type { Metadata } from 'next';
import { CategoriesAdmin } from '@/components/admin/taxonomy';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Categories' };

export default async function Page() {
  if (!(await requireStaff('categories:write'))) return null;
  return <CategoriesAdmin />;
}
