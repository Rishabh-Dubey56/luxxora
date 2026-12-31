import type { Metadata } from 'next';
import type { OrderDetail } from '@luxora/shared-types';
import { SessionRestore } from '@/components/auth/session-restore';
import { CompleteView } from '@/components/checkout/complete-view';
import { Page } from '@/components/layout/page-head';
import { requireUser, serverApiOr404 } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Your order', robots: { index: false } };

export default async function CompletePage({ params }: PageProps<'/checkout/complete/[id]'>) {
  if (!(await requireUser())) return <SessionRestore />;
  return <Page><CompleteView initial={await serverApiOr404<OrderDetail>(`/orders/${(await params).id}`, { asUser: true })} /></Page>;
}
