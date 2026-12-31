import type { Metadata } from 'next';
import type { AddressDto, PublicConfig } from '@luxora/shared-types';
import { SessionRestore } from '@/components/auth/session-restore';
import { CheckoutView } from '@/components/checkout/checkout-view';
import { Page, PageHead } from '@/components/layout/page-head';
import { requireUser, serverApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };

export default async function CheckoutPage() {
  const user = await requireUser();
  if (!user) return <SessionRestore />;
  const [addresses, config] = await Promise.all([serverApi<AddressDto[]>('/account/addresses', { asUser: true }), serverApi<PublicConfig>('/content/config')]);
  return (
    <Page>
      <PageHead title="Checkout" />
      <CheckoutView user={user} addresses={addresses} config={config} />
    </Page>
  );
}
