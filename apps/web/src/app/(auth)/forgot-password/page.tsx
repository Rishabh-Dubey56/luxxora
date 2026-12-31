import type { Metadata } from 'next';
import Link from 'next/link';
import { ForgotForm } from '@/components/auth/recovery';
import { AuthShell } from '@/components/auth/shell';

export const metadata: Metadata = { title: 'Forgot password', robots: { index: false } };

export default function ForgotPasswordPage() {
  return <AuthShell title="Forgot your password?" intro="Tell us your email and we will send a link to set a new one." footer={<Link href="/login">Back to sign in</Link>}><ForgotForm /></AuthShell>;
}
