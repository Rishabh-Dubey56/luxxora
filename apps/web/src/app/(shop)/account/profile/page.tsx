import type { Metadata } from 'next';
import { ProfileForm } from '@/components/account/profile-form';
import { SessionRestore } from '@/components/auth/session-restore';
import { PageHead } from '@/components/layout/page-head';
import { requireUser } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const user = await requireUser();
  if (!user) return <SessionRestore />;
  return <><PageHead title="Profile" /><ProfileForm user={user} /></>;
}
