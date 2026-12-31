import type { Metadata } from 'next';
import { LinkAction } from '@/components/auth/recovery';
import { AuthShell } from '@/components/auth/shell';
import { ButtonLink } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Verify your email', robots: { index: false }, referrer: 'no-referrer' };

export default async function VerifyEmailPage({ searchParams }: PageProps<'/verify-email'>) {
  const { token } = (await searchParams) as { token?: string };
  return (
    <AuthShell title="Verify your email" intro={!token && 'Open the link in the email we sent you. If it is lost, sign in and we will offer to send another.'}>
      {token ? <LinkAction path="/auth/verify-email" token={token} success="Your email is verified. You can sign in now." action={{ label: 'Sign in', href: '/login' }} /> : <ButtonLink href="/login" size="lg">Go to sign in</ButtonLink>}
    </AuthShell>
  );
}
