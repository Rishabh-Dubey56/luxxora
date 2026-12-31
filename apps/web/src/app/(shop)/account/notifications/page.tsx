import type { Metadata } from 'next';
import { NotificationsView } from '@/components/account/notifications-view';
import { MessagePreferences } from '@/components/account/preferences';
import { SessionRestore } from '@/components/auth/session-restore';
import { PageHead } from '@/components/layout/page-head';
import { Panel } from '@/components/orders/order-view';
import { requireUser } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  const user = await requireUser();
  if (!user) return <SessionRestore />;
  return <><PageHead title="Notifications" /><NotificationsView /><Panel title="What we send you" className="mt-8"><MessagePreferences user={user} /></Panel></>;
}
