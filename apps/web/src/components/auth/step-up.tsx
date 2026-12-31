'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, messageOf, onStepUp } from '@/lib/api';
import { useMe } from '@/lib/queries';
import { Button } from '../ui/button';
import { Modal } from '../ui/dialog';
import { Field, Input, PasswordInput } from '../ui/form';

/** Confirms it is really the account holder before a sensitive change. The API decides when to ask. */
export function StepUpDialog() {
  const { user } = useMe();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const answer = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    onStepUp(
      () =>
        new Promise<boolean>((resolve) => {
          answer.current?.(false);
          answer.current = resolve;
          setError(undefined);
          setOpen(true);
        }),
    );
    return () => onStepUp(null);
  }, []);

  const finish = (ok: boolean) => {
    setOpen(false);
    answer.current?.(ok);
    answer.current = null;
  };

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form)) as { password?: string; code?: string };
    setBusy(true);
    try {
      await api('/auth/step-up', { method: 'POST', body: data });
      finish(true);
    } catch (err) {
      setError(messageOf(err));
      form.querySelector('input')?.focus();
    } finally {
      setBusy(false);
    }
  }

  const byCode = user?.mfaEnabled;
  return (
    <Modal open={open} onClose={() => finish(false)} title="Confirm it is you" className="w-[min(26rem,calc(100vw-2rem))]">
      <form onSubmit={submit} className="flex flex-col gap-5">
        <p className="text-muted">{byCode ? 'Enter a code from your authenticator app to continue.' : 'This is a sensitive change. Enter your password to continue.'}</p>
        <Field label={byCode ? 'Authentication code' : 'Password'} error={error}>
          {byCode ? <Input name="code" inputMode="numeric" autoComplete="one-time-code" data-autofocus required /> : <PasswordInput name="password" autoComplete="current-password" data-autofocus required />}
        </Field>
        <Button type="submit" loading={busy}>Continue</Button>
      </form>
    </Modal>
  );
}
