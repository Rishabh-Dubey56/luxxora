import type { Metadata } from 'next';
import { BRAND } from '@luxora/shared-types';
import { AccountNav } from '@/components/account/account-nav';
import { SessionRestore } from '@/components/auth/session-restore';
import { Page } from '@/components/layout/page-head';
import { requireUser } from '@/lib/server-api';

export const metadata: Metadata = { title: { default: 'My account', template: `%s | ${BRAND.name}` }, robots: { index: false } };

export default async function AccountLayout({ children }: LayoutProps<'/account'>) {
  if (!(await requireUser())) return <SessionRestore />;
  return (
    <Page className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-14">
      <div className="stays lg:-mx-1 lg:px-1"><AccountNav /></div>
      <div className="min-w-0">{children}</div>
    </Page>
  );
}
