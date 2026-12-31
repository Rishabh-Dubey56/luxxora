'use client';

import { useId, useState } from 'react';
import { TicketPercent, X } from 'lucide-react';
import type { CartDto } from '@luxora/shared-types';
import { messageOf } from '@/lib/api';
import { rupees } from '@/lib/format';
import { useApplyCoupon, useRemoveCoupon } from '@/lib/queries';
import { Button, off } from '../ui/button';

export function CouponField({ cart, onChange }: { cart: CartDto; onChange?: () => void }) {
  const id = useId();
  const apply = useApplyCoupon();
  const remove = useRemoveCoupon();
  const [code, setCode] = useState('');
  const submit = () => {
    if (code.trim()) apply.mutate(code.trim(), { onSuccess: () => { setCode(''); onChange?.(); } });
  };
  if (cart.coupon)
    return (
      <div className="flex items-center gap-3 rounded-md border border-good/35 bg-good/8 py-2.5 pr-2 pl-4">
        <TicketPercent className="size-5 shrink-0 text-good" aria-hidden />
        <p className="min-w-0 flex-1 text-sm"><span className="font-semibold">{cart.coupon.code}</span> saves you <span className="nums font-semibold text-good">{rupees(cart.coupon.discount)}</span></p>
        <button type="button" aria-label={`Remove coupon ${cart.coupon.code}`} onClick={() => remove.mutate(undefined, { onSuccess: onChange })} {...off(remove.isPending)} className="grid size-9 place-items-center rounded-full text-muted hover:bg-white/8 hover:text-fg"><X className="size-4" aria-hidden /></button>
      </div>
    );
  const problem = apply.error ? messageOf(apply.error) : cart.couponIssue;
  // Not a form element: checkout puts this inside its own form, and forms cannot nest.
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold text-fg/90">Coupon code</label>
      <div className="mt-1.5 flex gap-2">
        <input id={id} value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); apply.reset(); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }} autoComplete="off" spellCheck={false} maxLength={32} aria-describedby={problem ? `${id}-error` : undefined} aria-invalid={!!apply.error || undefined} className="h-11 min-w-0 flex-1 rounded-md border border-line bg-surface px-3.5 uppercase focus:border-neon focus:outline-none aria-invalid:border-bad" />
        <Button variant="subtle" loading={apply.isPending} disabled={!code.trim()} onClick={submit}>Apply</Button>
      </div>
      <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-bad">{problem}</p>
    </div>
  );
}
