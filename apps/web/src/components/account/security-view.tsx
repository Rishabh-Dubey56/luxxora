'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Laptop, ShieldCheck, Smartphone } from 'lucide-react';
import type { Me, SessionInfo } from '@luxora/shared-types';
import { changePasswordSchema, mfaCodeSchema } from '@luxora/validation';
import { api, messageOf } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { keys, useChange } from '@/lib/queries';
import { enter } from '@/lib/session';
import { useApiForm } from '@/lib/use-api-form';
import { Panel } from '../orders/order-view';
import { Badge, Skeleton } from '../ui/bits';
import { Button } from '../ui/button';
import { ConfirmButton } from '../ui/confirm';
import { Modal } from '../ui/dialog';
import { Field, FormError, Input, PasswordInput } from '../ui/form';
import { toast } from '../ui/toast';

const SESSIONS = ['sessions'];

function PasswordForm({ user }: { user: Me }) {
  const router = useRouter();
  const client = useQueryClient();
  const form = useApiForm(changePasswordSchema, {
    defaultValues: { currentPassword: '', password: '', confirmPassword: '' },
    onSubmit: async (v) => {
      await api('/auth/change-password', { method: 'POST', body: v });
      form.reset();
      toast.ok('Password changed. Your other devices are signed out.');
      await client.invalidateQueries({ queryKey: SESSIONS });
      router.refresh();
    },
  });
  return (
    <form noValidate onSubmit={form.submit} className="max-w-md space-y-5">
      {user.hasPassword && <Field label="Current password" error={form.err('currentPassword')}><PasswordInput autoComplete="current-password" {...form.register('currentPassword')} /></Field>}
      <Field label="New password" hint="At least 10 characters, with a letter and a number." error={form.err('password')}><PasswordInput autoComplete="new-password" {...form.register('password')} /></Field>
      <Field label="Confirm new password" error={form.err('confirmPassword')}><PasswordInput autoComplete="new-password" {...form.register('confirmPassword')} /></Field>
      <FormError>{form.formError}</FormError>
      <Button type="submit" loading={form.busy}>{user.hasPassword ? 'Change password' : 'Set a password'}</Button>
    </form>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  return (
    <div className="space-y-5">
      <p className="text-muted">Keep these somewhere safe. Each one signs you in once if you lose your phone, and we cannot show them again.</p>
      <ul className="nums grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border border-line bg-surface p-5 font-mono text-[0.95rem]">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <div className="flex justify-between gap-3">
        <Button variant="outline" onClick={() => void navigator.clipboard.writeText(codes.join('\n')).then(() => toast.ok('Codes copied'), () => toast.error('Copying did not work. Please write them down.'))}><Copy className="size-4" aria-hidden />Copy</Button>
        <Button onClick={onDone}>I saved them</Button>
      </div>
    </div>
  );
}

function MfaSetup({ onDone }: { onDone: () => void }) {
  const [codes, setCodes] = useState<string[]>();
  const setup = useQuery({ queryKey: ['mfa-setup'], queryFn: () => api<{ secret: string; qr: string }>('/auth/mfa/setup', { method: 'POST' }), gcTime: 0, staleTime: Infinity, retry: false });
  const form = useApiForm(mfaCodeSchema, {
    defaultValues: { code: '' },
    onSubmit: async (v) => setCodes((await api<{ recoveryCodes: string[] }>('/auth/mfa/enable', { method: 'POST', body: v })).recoveryCodes),
  });
  if (codes) return <RecoveryCodes codes={codes} onDone={onDone} />;
  if (setup.error) return <FormError>{messageOf(setup.error)}</FormError>;
  return (
    <form noValidate onSubmit={form.submit} className="space-y-5">
      <p className="text-muted">Scan this with an authenticator app, then enter the code it shows.</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made for this one screen */}
      {setup.data ? <img src={setup.data.qr} alt="QR code for your authenticator app" width={200} height={200} className="mx-auto rounded-lg bg-white p-2" /> : <Skeleton className="mx-auto size-50" />}
      {setup.data && <p className="text-center text-sm text-muted">Cannot scan it? Enter this key: <span className="mt-1 block font-mono text-fg select-all">{setup.data.secret.match(/.{1,4}/g)?.join(' ')}</span></p>}
      <Field label="6-digit code" error={form.err('code')}><Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="nums text-center text-xl tracking-[0.4em]" {...form.register('code')} /></Field>
      <FormError>{form.formError}</FormError>
      <Button type="submit" className="w-full" loading={form.busy} disabled={!setup.data}>Turn on</Button>
    </form>
  );
}

function Mfa({ user }: { user: Me }) {
  const router = useRouter();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const done = () => {
    setOpen(false);
    void client.invalidateQueries({ queryKey: keys.me });
    router.refresh();
  };
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-5">
        <p className="max-w-lg text-muted">A code from your phone, on top of your password. It keeps others out even if they learn your password.</p>
        {user.mfaEnabled ? (
          <ConfirmButton title="Turn off two-step sign-in?" body="Your password alone will be enough to sign in." action="Turn off" onConfirm={async () => { await api('/auth/mfa/disable', { method: 'POST' }); toast.ok('Two-step sign-in is off'); done(); }}>Turn off</ConfirmButton>
        ) : (
          <Button onClick={() => setOpen(true)}>Turn on</Button>
        )}
      </div>
      <Modal open={open} onClose={done} title="Turn on two-step sign-in" className="w-[min(28rem,calc(100vw-2rem))]"><MfaSetup onDone={done} /></Modal>
    </>
  );
}

function Sessions() {
  const { data, error } = useQuery({ queryKey: SESSIONS, queryFn: () => api<SessionInfo[]>('/account/sessions') });
  const end = useChange((id: string) => api(`/account/sessions/${id}`, { method: 'DELETE' }), { done: 'That device is signed out', refresh: [SESSIONS] });
  if (error) return <FormError>{messageOf(error)}</FormError>;
  if (!data) return <div className="space-y-3"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>;
  return (
    <ul className="divide-y divide-line">
      {data.map((s) => {
        const Icon = /iPhone|Android|iPad/i.test(s.device) ? Smartphone : Laptop;
        return (
          <li key={s.id} className="flex flex-wrap items-center gap-4 py-4 first:pt-0 last:pb-0">
            <Icon className="size-6 text-muted" aria-hidden />
            <div className="min-w-0 flex-1"><p className="font-semibold">{s.device}{s.current && <Badge tone="good" className="ml-3">This device</Badge>}</p><p className="nums text-sm text-muted">Last used {formatDateTime(s.lastUsedAt)}{s.ip && `, ${s.ip}`}</p></div>
            {!s.current && <Button size="sm" variant="outline" aria-label={`Sign out ${s.device}`} loading={end.isPending && end.variables === s.id} onClick={() => end.mutate(s.id)}>Sign out</Button>}
          </li>
        );
      })}
    </ul>
  );
}

export function SecurityView({ user }: { user: Me }) {
  return (
    <div className="space-y-6">
      <Panel title={user.hasPassword ? 'Change password' : 'Set a password'}>
        {!user.hasPassword && <p className="mb-5 text-muted">You sign in with Google. A password gives you a second way in.</p>}
        <PasswordForm key={String(user.hasPassword)} user={user} />
      </Panel>
      <Panel title="Two-step sign-in" aside={<Badge tone={user.mfaEnabled ? 'good' : 'plain'}>{user.mfaEnabled && <ShieldCheck className="size-3.5" aria-hidden />}{user.mfaEnabled ? 'On' : 'Off'}</Badge>}><Mfa user={user} /></Panel>
      <Panel title="Where you are signed in" aside={<ConfirmButton size="sm" title="Sign out everywhere?" body="Every device is signed out, including this one." action="Sign out everywhere" onConfirm={async () => { await api('/auth/logout-all', { method: 'POST' }); enter('/login'); }}>Sign out everywhere</ConfirmButton>}><Sessions /></Panel>
      {user.googleLinked && <p className="px-1 text-sm text-muted">Google sign-in is connected to this account.</p>}
    </div>
  );
}
