'use client';

import { useEffect, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, LoaderCircle, MailCheck } from 'lucide-react';
import { forgotPasswordSchema, resetPasswordSchema } from '@luxora/validation';
import { api, messageOf } from '@/lib/api';
import { useApiForm } from '@/lib/use-api-form';
import { Button, ButtonLink } from '../ui/button';
import { Field, FormError, Input, PasswordInput } from '../ui/form';

export function ForgotForm() {
  const [sent, setSent] = useState<string>();
  const form = useApiForm(forgotPasswordSchema, {
    defaultValues: { email: '' },
    onSubmit: async (v) => {
      await api('/auth/forgot-password', { method: 'POST', body: v });
      setSent(v.email);
    },
  });
  if (sent)
    return <p role="status" className="flex gap-4 rounded-lg border border-line bg-surface p-5"><MailCheck className="mt-0.5 size-6 shrink-0 text-neon" aria-hidden /><span>If <strong className="font-semibold">{sent}</strong> has an account, a reset link is on its way. It works once, for 45 minutes.</span></p>;
  return (
    <form onSubmit={form.submit} noValidate className="flex flex-col gap-5">
      <Field label="Email" error={form.err('email')}><Input type="email" autoComplete="email" inputMode="email" autoFocus {...form.register('email')} /></Field>
      <FormError>{form.formError}</FormError>
      <Button type="submit" size="lg" loading={form.busy}>Send the link</Button>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  const form = useApiForm(resetPasswordSchema, {
    defaultValues: { token, password: '', confirmPassword: '' },
    onSubmit: async (v) => {
      await api('/auth/reset-password', { method: 'POST', body: v });
      setDone(true);
    },
  });
  if (done)
    return <div role="status" className="space-y-6"><p className="flex gap-4 rounded-lg border border-line bg-surface p-5"><CircleCheck className="mt-0.5 size-6 shrink-0 text-good" aria-hidden />Your password is changed, and every other device has been signed out.</p><ButtonLink href="/login" size="lg" className="w-full">Sign in</ButtonLink></div>;
  return (
    <form onSubmit={form.submit} noValidate className="flex flex-col gap-5">
      <Field label="New password" error={form.err('password')} hint="At least 10 characters, with a letter and a number."><PasswordInput autoComplete="new-password" autoFocus {...form.register('password')} /></Field>
      <Field label="Confirm new password" error={form.err('confirmPassword')}><PasswordInput autoComplete="new-password" {...form.register('confirmPassword')} /></Field>
      <FormError>{form.formError}</FormError>
      <Button type="submit" size="lg" loading={form.busy}>Change password</Button>
    </form>
  );
}

/** Spends a one-time link as soon as the page opens, then says how it went. */
export function LinkAction({ path, token, success, action, failureAction }: { path: string; token: string; success: string; action: { label: string; href: string }; failureAction?: { label: string; href: string } }) {
  const [state, setState] = useState<{ ok?: boolean; message?: string }>({});
  const started = useRef(false);
  useEffect(() => {
    // The link works once, and React may run effects twice while developing.
    if (started.current) return;
    started.current = true;
    api(path, { method: 'POST', body: { token } }).then(
      () => setState({ ok: true, message: success }),
      (err: unknown) => setState({ ok: false, message: messageOf(err) }),
    );
  }, [path, token, success]);
  if (state.ok === undefined) return <p role="status" className="flex items-center gap-3 text-muted"><LoaderCircle className="size-5 animate-spin text-neon" aria-hidden />One moment</p>;
  const next = state.ok ? action : (failureAction ?? action);
  const Icon = state.ok ? CircleCheck : CircleAlert;
  return (
    <div role="status" className="space-y-6">
      <p className="flex gap-4 rounded-lg border border-line bg-surface p-5"><Icon className={`mt-0.5 size-6 shrink-0 ${state.ok ? 'text-good' : 'text-bad'}`} aria-hidden /><span>{state.message}</span></p>
      <ButtonLink href={next.href} size="lg" className="w-full">{next.label}</ButtonLink>
    </div>
  );
}
