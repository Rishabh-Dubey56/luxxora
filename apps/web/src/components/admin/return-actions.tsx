'use client';

import { useState } from 'react';
import type { AdminOrderDetail, ReturnRequestDto } from '@luxora/shared-types';
import { returnDecisionSchema } from '@luxora/validation';
import { api } from '@/lib/api';
import { useApiForm } from '@/lib/use-api-form';
import { Button } from '../ui/button';
import { Modal } from '../ui/dialog';
import { Checkbox, Field, FormError, Input, Textarea } from '../ui/form';

type Step = 'APPROVED' | 'REJECTED' | 'RECEIVED' | 'COMPLETED';
const COPY: Record<Step, { button: string; title: string; body: string }> = {
  APPROVED: { button: 'Approve', title: 'Approve this request?', body: 'The customer is told that a courier will collect the item.' },
  REJECTED: { button: 'Decline', title: 'Decline this request?', body: 'The customer sees your reason, and the order goes back to delivered.' },
  RECEIVED: { button: 'Mark as received', title: 'Has the item arrived?', body: 'Check it first. The customer is told that you have it.' },
  COMPLETED: { button: 'Send replacement', title: 'Send the replacement', body: 'The new item leaves your stock and the customer gets the tracking number.' },
};

function DecisionForm({ request, step, onDone, onClose }: { request: ReturnRequestDto; step: Step; onDone: (order: AdminOrderDetail) => void; onClose: () => void }) {
  const form = useApiForm(returnDecisionSchema, {
    defaultValues: { status: step, note: '', restock: true, carrier: '', trackingNumber: '' },
    onSubmit: async (v) => onDone(await api<AdminOrderDetail>(`/admin/returns/${request.id}`, { method: 'PATCH', body: { ...v, note: v.note || undefined } })),
  });
  return (
    <form noValidate onSubmit={form.submit} className="space-y-5">
      <p className="text-muted">{COPY[step].body}</p>
      {step === 'RECEIVED' && <Checkbox {...form.register('restock')}>Put the item back into stock</Checkbox>}
      {step === 'COMPLETED' && (
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Carrier" error={form.err('carrier')}><Input {...form.register('carrier')} /></Field>
          <Field label="Tracking number" error={form.err('trackingNumber')}><Input {...form.register('trackingNumber')} /></Field>
        </div>
      )}
      {(step === 'APPROVED' || step === 'REJECTED') && <Field label={step === 'REJECTED' ? 'Reason for the customer' : 'Note for the customer'} optional={step === 'APPROVED'} error={form.err('note')}><Textarea rows={3} {...form.register('note')} /></Field>}
      <FormError>{form.formError}</FormError>
      <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Go back</Button><Button type="submit" variant={step === 'REJECTED' ? 'danger' : 'primary'} loading={form.busy}>{COPY[step].button}</Button></div>
    </form>
  );
}

/** The next steps for one return or exchange. A return is finished by its refund, so it has no last button here. */
export function ReturnActions({ request, onDone }: { request: ReturnRequestDto; onDone: (order: AdminOrderDetail) => void }) {
  const [step, setStep] = useState<Step | null>(null);
  const steps: Step[] = request.status === 'REQUESTED' ? ['APPROVED', 'REJECTED'] : request.status === 'APPROVED' ? ['RECEIVED', 'REJECTED'] : request.status === 'RECEIVED' && request.type === 'EXCHANGE' ? ['COMPLETED'] : [];
  if (!steps.length) return null;
  return (
    <>
      <div className="relative z-1 flex flex-wrap gap-2">{steps.map((s) => <Button key={s} size="sm" variant={s === 'REJECTED' ? 'ghost' : 'outline'} onClick={() => setStep(s)}>{COPY[s].button}</Button>)}</div>
      <Modal open={!!step} onClose={() => setStep(null)} title={step && COPY[step].title}>{step && <DecisionForm request={request} step={step} onClose={() => setStep(null)} onDone={(o) => { setStep(null); onDone(o); }} />}</Modal>
    </>
  );
}
