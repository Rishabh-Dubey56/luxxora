'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MailCheck } from 'lucide-react';
import { registerSchema } from '@luxora/validation';
import { api } from '@/lib/api';
import { useApiForm } from '@/lib/use-api-form';
import { Button } from '../ui/button';
import { Checkbox, Field, FormError, Input, PasswordInput } from '../ui/form';
import { ResendVerification } from './resend';

export function RegisterForm({ google }: { google: React.ReactNode }) {
  const [sent, setSent] = useState<string>();
  const form = useApiForm(registerSchema, {
    defaultValues: { name: '', email: '', phone: '', password: '', confirmPassword: '', acceptTerms: false, marketing: false },
    onSubmit: async (v) => {
      await api('/auth/register', { method: 'POST', body: v });
      setSent(v.email);
      scrollTo({ top: 0 });
    },
  });
  if (sent)
    return (
      <div role="status" className="rounded-xl border border-line bg-surface p-7">
        <MailCheck className="size-9 text-neon" strokeWidth={1.5} aria-hidden />
        <h2 className="mt-5 text-2xl tracking-tight">Check your inbox</h2>
        <p className="mt-2 mb-6 text-muted">We sent a link to <strong className="font-semibold text-fg">{sent}</strong>. Open it within 24 hours to finish.</p>
        <ResendVerification email={sent} />
      </div>
    );
  return (
    <>
      {google}
      <form onSubmit={form.submit} noValidate className="flex flex-col gap-5">
        <Field label="Full name" error={form.err('name')}><Input autoComplete="name" {...form.register('name')} /></Field>
        <Field label="Email" error={form.err('email')}><Input type="email" autoComplete="email" inputMode="email" {...form.register('email')} /></Field>
        <Field label="Mobile number" optional error={form.err('phone')}><Input type="tel" autoComplete="tel" inputMode="tel" placeholder="98765 43210" {...form.register('phone')} /></Field>
        <Field label="Password" error={form.err('password')} hint="At least 10 characters, with a letter and a number."><PasswordInput autoComplete="new-password" {...form.register('password')} /></Field>
        <Field label="Confirm password" error={form.err('confirmPassword')}><PasswordInput autoComplete="new-password" {...form.register('confirmPassword')} /></Field>
        <Checkbox error={form.err('acceptTerms')} {...form.register('acceptTerms')}>I accept the <Link href="/terms" target="_blank" className="text-neon underline underline-offset-2">terms</Link> and the <Link href="/privacy" target="_blank" className="text-neon underline underline-offset-2">privacy policy</Link></Checkbox>
        <Checkbox {...form.register('marketing')}>Email me about new arrivals and offers</Checkbox>
        <FormError>{form.formError}</FormError>
        <Button type="submit" size="lg" loading={form.busy}>Create account</Button>
      </form>
    </>
  );
}
