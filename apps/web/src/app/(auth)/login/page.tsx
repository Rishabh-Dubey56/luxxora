import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { PublicConfig } from '@luxora/shared-types';
import { GoogleSignIn } from '@/components/auth/google';
import { LoginForm } from '@/components/auth/login-form';
import { AuthShell } from '@/components/auth/shell';
import { safeNext } from '@/lib/nav';
import { getVisitor, serverApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { next, error } = (await searchParams) as { next?: string; error?: string };
  const [visitor, config] = await Promise.all([getVisitor(), serverApi<PublicConfig>('/content/config')]);
  if (visitor.state === 'user') redirect(safeNext(next));
  return (
    <AuthShell title="Welcome back" intro={next === '/checkout' ? 'Sign in to finish your order. Your cart comes with you.' : 'Sign in to your account.'} footer={<>New here? <Link href={next ? `/register?next=${encodeURIComponent(next)}` : '/register'}>Create an account</Link></>}>
      {config.googleLogin && <GoogleSignIn next={next} />}
      <LoginForm next={next} reason={error} />
    </AuthShell>
  );
}
