import type { Metadata } from 'next';
import { LinkAction } from '@/components/auth/recovery';
import { Page, PageHead } from '@/components/layout/page-head';

export const metadata: Metadata = { title: 'Confirm your order', robots: { index: false }, referrer: 'no-referrer' };

export default async function ConfirmCodPage({ searchParams }: PageProps<'/orders/confirm-cod'>) {
  const token = String((await searchParams).token ?? '');
  return (
    <Page className="max-w-xl">
      <PageHead title="Confirm your order" />
      <LinkAction path="/orders/confirm-cod" token={token} success="Thank you. Your order is confirmed and we are getting it ready. Please keep the amount ready for the courier." action={{ label: 'See my orders', href: '/account/orders' }} />
    </Page>
  );
}
