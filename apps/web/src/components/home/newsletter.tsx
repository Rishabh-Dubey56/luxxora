'use client';

import { useState } from 'react';
import { MailCheck } from 'lucide-react';
import { newsletterSchema } from '@luxora/validation';
import type { HomeSectionDto } from '@luxora/shared-types';
import { api } from '@/lib/api';
import { useApiForm } from '@/lib/use-api-form';
import { LightWaves } from '../three/light-waves';
import { Button } from '../ui/button';
import { Field, Input } from '../ui/form';

export function Newsletter({ section: s }: { section: HomeSectionDto }) {
  const [sent, setSent] = useState<string>();
  const form = useApiForm(newsletterSchema, {
    defaultValues: { email: '' },
    onSubmit: async (v) => {
      await api('/newsletter/subscribe', { method: 'POST', body: v });
      setSent(v.email);
    },
  });
  return (
    <section aria-label={s.title} className="relative mt-10 overflow-hidden py-24 md:py-36">
      <LightWaves power={0.8} />
      <div className="container-x relative flex flex-col items-center text-center">
        <h2 className="text-title">{s.title}</h2>
        <p className="mt-4 max-w-md text-lg text-fg/75">{s.subtitle}</p>
        <div className="mt-9 w-full max-w-lg" aria-live="polite">
          {sent ? (
            <p className="glass inline-flex items-center gap-3 rounded-full px-6 py-4 text-left"><MailCheck className="size-5 shrink-0 text-neon" aria-hidden /><span>Almost done. Open the email we sent to <strong className="font-semibold">{sent}</strong> to confirm.</span></p>
          ) : (
            <form onSubmit={form.submit} noValidate className="flex items-start gap-3 text-left max-sm:flex-col">
              <Field label={<span className="sr-only">Email address</span>} error={form.err('email') ?? form.formError} className="w-full flex-1 *:first:sr-only">
                <Input type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" className="h-13 rounded-full bg-bg/80 px-6" {...form.register('email')} />
              </Field>
              <Button type="submit" size="lg" loading={form.busy} className="max-sm:w-full">Subscribe</Button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
