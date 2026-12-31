'use client';

import { useState, type ReactNode } from 'react';
import { messageOf } from '@/lib/api';
import { Button, type ButtonStyle } from './button';
import { Modal } from './dialog';
import { FormError } from './form';

/** A button for something that is hard to take back. It says what will happen and waits for a second press. */
export function ConfirmButton({ title, children, body, action, onConfirm, variant = 'danger', size, className, disabled, label }: ButtonStyle & { title: string; children: ReactNode; body?: ReactNode; action: string; onConfirm: () => Promise<unknown>; className?: string; disabled?: boolean; label?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await onConfirm();
      setOpen(false);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant={variant} size={size} className={className} disabled={disabled} aria-label={label} onClick={() => { setError(undefined); setOpen(true); }}>{children}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={title} className="w-[min(28rem,calc(100vw-2rem))]" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Go back</Button><Button variant={variant === 'danger' ? 'danger' : 'primary'} loading={busy} onClick={() => void run()}>{action}</Button></>}>
        {body && <div className="mb-4 text-muted">{body}</div>}
        <FormError>{error}</FormError>
      </Modal>
    </>
  );
}
