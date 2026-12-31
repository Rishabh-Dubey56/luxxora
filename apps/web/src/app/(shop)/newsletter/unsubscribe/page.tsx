import type { Metadata } from 'next';
import { LinkAction } from '@/components/auth/recovery';
import { Page, PageHead } from '@/components/layout/page-head';

export const metadata: Metadata = { title: 'Unsubscribe', robots: { index: false }, referrer: 'no-referrer' };

export default async function UnsubscribePage({ searchParams }: PageProps<'/newsletter/unsubscribe'>) {
  return (
    <Page className="max-w-xl">
      <PageHead title="Unsubscribe" />
      <LinkAction path="/newsletter/unsubscribe" token={String((await searchParams).token ?? '')} success="You will not get offers from us any more. Order updates and receipts still arrive." action={{ label: 'Back to the shop', href: '/' }} />
    </Page>
  );
}
