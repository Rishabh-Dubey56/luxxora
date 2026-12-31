import type { Metadata } from 'next';
import { Lock } from 'lucide-react';
import { BRAND } from '@luxora/shared-types';
import { PaymentPreference } from '@/components/account/preferences';
import { SessionRestore } from '@/components/auth/session-restore';
import { PageHead } from '@/components/layout/page-head';
import { requireUser } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Payment preferences' };

export default async function PaymentsPage() {
  const user = await requireUser();
  if (!user) return <SessionRestore />;
  return (
    <>
      <PageHead title="Payment">Choose what checkout should pick for you.</PageHead>
      <PaymentPreference user={user} />
      <p className="mt-6 flex max-w-xl gap-3 text-sm text-muted"><Lock className="mt-0.5 size-4 shrink-0 text-neon" aria-hidden />{BRAND.name} never sees or stores card numbers. Razorpay takes the payment and tells us whether it went through.</p>
    </>
  );
}
