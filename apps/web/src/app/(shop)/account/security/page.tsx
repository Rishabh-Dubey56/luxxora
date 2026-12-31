import type { Metadata } from 'next';
import { SecurityView } from '@/components/account/security-view';
import { SessionRestore } from '@/components/auth/session-restore';
import { PageHead } from '@/components/layout/page-head';
import { requireUser } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Security' };

export default async function SecurityPage() {
  const user = await requireUser();
  if (!user) return <SessionRestore />;
  return <><PageHead title="Security" /><SecurityView user={user} /></>;
}
