import type { Metadata } from 'next';
import type { AddressDto } from '@luxora/shared-types';
import { AddressesView } from '@/components/account/addresses-view';
import { SessionRestore } from '@/components/auth/session-restore';
import { PageHead } from '@/components/layout/page-head';
import { requireUser, serverApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Saved addresses' };

export default async function AddressesPage() {
  const user = await requireUser();
  if (!user) return <SessionRestore />;
  return <><PageHead title="Saved addresses" /><AddressesView initial={await serverApi<AddressDto[]>('/account/addresses', { asUser: true })} user={user} /></>;
}
