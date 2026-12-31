import type { Metadata } from 'next';
import { ReviewsAdmin } from '@/components/admin/people';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Reviews' };

export default async function Page() {
  if (!(await requireStaff('reviews:write'))) return null;
  return <ReviewsAdmin />;
}
