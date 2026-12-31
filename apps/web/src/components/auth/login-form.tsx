'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { LoginResult } from '@luxora/shared-types';
import { loginSchema, mfaLoginSchema } from '@luxora/validation';
import { api, ApiFailure } from '@/lib/api';
import { safeNext } from '@/lib/nav';
import { enter } from '@/lib/session';
import { useApiForm } from '@/lib/use-api-form';
import { Button } from '../ui/button';
import { Field, FormError, Input, PasswordInput } from '../ui/form';
import { ResendVerification } from './resend';

const REASONS: Record<string, string> = {
  google: 'Google sign-in did not finish. Try again, or use your email.',
  google_unverified: 'That Google address is not verified. Use your email instead.',
  suspended: 'This account is suspended. Contact support for help.',
};

function CodeStep({ challenge, onDone, onRestart }: { challenge: string; onDone: (r: LoginResult) => void; onRestart: (message: string) => void }) {
  const form = useApiForm(mfaLoginSchema, {
    defaultValues: { challenge, code: '' },
    onSubmit: async (v) => {
      try {
        onDone(await api<LoginResult>('/auth/login/mfa', { method: 'POST', body: v }));
      } catch (err) {
        if (err instanceof ApiFailure && err.code === 'CHALLENGE_EXPIRED') onRestart(err.message);
        else throw err;
      }
    },
  });
  return (
    <form onSubmit={form.submit} noValidate className="flex flex-col gap-5">
      <Field label="Authentication code" error={form.err('code')} hint="Six digits from your authenticator app, or one of your recovery codes."><Input autoFocus autoComplete="one-time-code" maxLength={20} {...form.register('code')} /></Field>
      <FormError>{form.formError}</FormError>
      <Button type="submit" size="lg" loading={form.busy}>Sign in</Button>
    </form>
  );
}

export function LoginForm({ next, reason }: { next?: string; reason?: string }) {
  const [challenge, setChallenge] = useState<string>();
  const [notice, setNotice] = useState(reason && (REASONS[reason] ?? REASONS.google));
  const [unverified, setUnverified] = useState<string>();
  const done = (r: LoginResult) => (r.status === 'mfa_required' ? setChallenge(r.challenge) : enter(safeNext(next, r.user.permissions.length ? '/admin' : '/account')));

  // Google sign-in hands the second step over in the part of the address that is never sent to a server.
  useEffect(() => {
    const token = /^#mfa=([\w-]+)$/.exec(location.hash)?.[1];
    if (!token) return;
    history.replaceState(null, '', location.pathname + location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the server never sees this part of the address, so it can only be read here
    setChallenge(token);
  }, []);

  const form = useApiForm(loginSchema, {
    defaultValues: { email: '', password: '' },
    onSubmit: async (v) => {
      setNotice(undefined);
      setUnverified(undefined);
      try {
        done(await api<LoginResult>('/auth/login', { method: 'POST', body: v }));
      } catch (err) {
        if (err instanceof ApiFailure && err.code === 'EMAIL_NOT_VERIFIED') setUnverified(v.email);
        throw err;
      }
    },
  });
  if (challenge) return <CodeStep challenge={challenge} onDone={done} onRestart={(m) => { setChallenge(undefined); setNotice(m); }} />;
  return (
    <form onSubmit={form.submit} noValidate className="flex flex-col gap-5">
      <Field label="Email" error={form.err('email')}><Input type="email" autoComplete="username" inputMode="email" {...form.register('email')} /></Field>
      <div>
        <Field label="Password" error={form.err('password')}><PasswordInput autoComplete="current-password" {...form.register('password')} /></Field>
        <Link href="/forgot-password" className="mt-2 inline-block text-sm font-semibold text-neon hover:underline">Forgot your password?</Link>
      </div>
      <FormError>{form.formError ?? notice}</FormError>
      {unverified && <ResendVerification email={unverified} />}
      <Button type="submit" size="lg" loading={form.busy}>Sign in</Button>
    </form>
  );
}
