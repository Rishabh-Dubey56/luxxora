'use client';

import { useEffect, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { SUPPORT_TOPICS, supportTicketSchema } from '@luxora/validation';
import { api } from '@/lib/api';
import { useMe } from '@/lib/queries';
import { useApiForm } from '@/lib/use-api-form';
import { Button } from '../ui/button';
import { Field, FormError, Input, Select, Textarea } from '../ui/form';

export function SupportForm({ orderRef }: { orderRef?: string }) {
  const { user } = useMe();
  const [sent, setSent] = useState<{ number: string; email: string }>();
  const form = useApiForm(supportTicketSchema, {
    defaultValues: { name: '', email: '', topic: orderRef ? 'Order or delivery' : undefined, subject: orderRef ? `Order ${orderRef}` : '', orderRef: orderRef ?? '', message: '' },
    onSubmit: async (v) => setSent({ ...(await api<{ number: string }>('/support/tickets', { method: 'POST', body: v })), email: v.email }),
  });
  const { setValue, getValues } = form;
  useEffect(() => {
    if (!user) return;
    if (!getValues('name')) setValue('name', user.name);
    if (!getValues('email')) setValue('email', user.email);
  }, [user, setValue, getValues]);
  if (sent)
    return (
      <div role="status" className="flex gap-4 rounded-xl border border-good/35 bg-good/8 p-6">
        <CircleCheck className="mt-0.5 size-6 shrink-0 text-good" aria-hidden />
        <div><p className="font-semibold">We have your message</p><p className="mt-1 text-fg/80">Your request number is <span className="nums font-semibold">{sent.number}</span>. We answer by email at {sent.email}, usually within one working day.</p></div>
      </div>
    );
  return (
    <form noValidate onSubmit={form.submit} className="grid gap-5 sm:grid-cols-2">
      <Field label="Your name" error={form.err('name')}><Input autoComplete="name" {...form.register('name')} /></Field>
      <Field label="Email" error={form.err('email')}><Input type="email" inputMode="email" autoComplete="email" {...form.register('email')} /></Field>
      <Field label="Topic" error={form.err('topic')}><Select defaultValue="" {...form.register('topic')}><option value="" disabled>Choose a topic</option>{SUPPORT_TOPICS.map((t) => <option key={t}>{t}</option>)}</Select></Field>
      <Field label="Order number" optional error={form.err('orderRef')}><Input autoCapitalize="characters" {...form.register('orderRef')} /></Field>
      <Field label="Subject" error={form.err('subject')} className="sm:col-span-2"><Input {...form.register('subject')} /></Field>
      <Field label="How can we help?" error={form.err('message')} className="sm:col-span-2"><Textarea rows={6} {...form.register('message')} /></Field>
      <div className="space-y-4 sm:col-span-2"><FormError>{form.formError}</FormError><Button type="submit" size="lg" loading={form.busy}>Send message</Button></div>
    </form>
  );
}
