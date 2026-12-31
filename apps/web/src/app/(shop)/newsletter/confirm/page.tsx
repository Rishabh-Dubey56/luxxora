import type { Metadata } from 'next';
import { BRAND } from '@luxora/shared-types';
import { LinkAction } from '@/components/auth/recovery';
import { Page, PageHead } from '@/components/layout/page-head';

export const metadata: Metadata = { title: 'Confirm your subscription', robots: { index: false }, referrer: 'no-referrer' };

export default async function ConfirmNewsletterPage({ searchParams }: PageProps<'/newsletter/confirm'>) {
  return (
    <Page className="max-w-xl">
      <PageHead title={`${BRAND.name} news`} />
      <LinkAction path="/newsletter/confirm" token={String((await searchParams).token ?? '')} success="You are on the list. New arrivals and offers will reach you first." action={{ label: 'See what is new', href: '/new-arrivals' }} failureAction={{ label: 'Back to the shop', href: '/' }} />
    </Page>
  );
}
