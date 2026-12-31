import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { PublicConfig } from '@luxora/shared-types';
import { GoogleSignIn } from '@/components/auth/google';
import { RegisterForm } from '@/components/auth/register-form';
import { AuthShell } from '@/components/auth/shell';
import { safeNext } from '@/lib/nav';
import { getVisitor, serverApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Create an account', robots: { index: false } };

export default async function RegisterPage({ searchParams }: PageProps<'/register'>) {
  const { next } = (await searchParams) as { next?: string };
  const [visitor, config] = await Promise.all([getVisitor(), serverApi<PublicConfig>('/content/config')]);
  if (visitor.state === 'user') redirect(safeNext(next));
  return (
    <AuthShell title="Create an account" intro="Track orders, save addresses and keep your wishlist everywhere." footer={<>Already have one? <Link href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'}>Sign in</Link></>}>
      <RegisterForm google={config.googleLogin && <GoogleSignIn next={next} />} />
    </AuthShell>
  );
}
