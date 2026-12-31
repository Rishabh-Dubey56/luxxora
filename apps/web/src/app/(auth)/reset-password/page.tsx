import type { Metadata } from 'next';
import Link from 'next/link';
import { ResetForm } from '@/components/auth/recovery';
import { AuthShell } from '@/components/auth/shell';
import { ButtonLink } from '@/components/ui/button';

// The address holds a secret, so it must never travel on to another site.
export const metadata: Metadata = { title: 'Set a new password', robots: { index: false }, referrer: 'no-referrer' };

export default async function ResetPasswordPage({ searchParams }: PageProps<'/reset-password'>) {
  const { token } = (await searchParams) as { token?: string };
  return (
    <AuthShell title="Set a new password" intro={!token && 'This link is not complete. Ask for a new one.'} footer={<Link href="/login">Back to sign in</Link>}>
      {token ? <ResetForm token={token} /> : <ButtonLink href="/forgot-password" size="lg">Ask for a new link</ButtonLink>}
    </AuthShell>
  );
}
