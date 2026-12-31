'use client';

import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import type { Me } from '@luxora/shared-types';
import { profileSchema } from '@luxora/validation';
import { api } from '@/lib/api';
import { keys } from '@/lib/queries';
import { useApiForm } from '@/lib/use-api-form';
import { Badge } from '../ui/bits';
import { Button } from '../ui/button';
import { Field, FormError, Input } from '../ui/form';
import { toast } from '../ui/toast';

export function ProfileForm({ user }: { user: Me }) {
  const router = useRouter();
  const client = useQueryClient();
  const form = useApiForm(profileSchema, {
    defaultValues: { name: user.name, phone: user.phone ?? '' },
    onSubmit: async (v) => {
      await api('/account/profile', { method: 'PATCH', body: v });
      toast.ok('Profile saved');
      await client.invalidateQueries({ queryKey: keys.me });
      router.refresh();
    },
  });
  return (
    <form noValidate onSubmit={form.submit} className="max-w-xl space-y-5">
      <Field label="Full name" error={form.err('name')}><Input autoComplete="name" {...form.register('name')} /></Field>
      <Field label="Mobile number" optional error={form.err('phone')}><Input type="tel" inputMode="tel" autoComplete="tel" {...form.register('phone')} /></Field>
      <Field label={<span className="flex items-center gap-2">Email{user.emailVerified && <Badge tone="good">Verified</Badge>}</span>} hint="Your email is how you sign in. Contact support to change it."><Input value={user.email} readOnly className="text-muted" /></Field>
      <FormError>{form.formError}</FormError>
      <Button type="submit" loading={form.busy} disabled={!form.formState.isDirty}>Save changes</Button>
    </form>
  );
}
