'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Plus } from 'lucide-react';
import type { AddressDto, Me } from '@luxora/shared-types';
import { addressSchema } from '@luxora/validation';
import { api } from '@/lib/api';
import { useChange } from '@/lib/queries';
import { useApiForm } from '@/lib/use-api-form';
import { Badge, EmptyState } from '../ui/bits';
import { Button } from '../ui/button';
import { ConfirmButton } from '../ui/confirm';
import { Modal } from '../ui/dialog';
import { Checkbox, Field, FormError, Input } from '../ui/form';
import { toast } from '../ui/toast';
import { AddressLines } from './address';
import { AddressFields, EMPTY_ADDRESS } from './address-fields';

const KEY = ['addresses'];

function AddressForm({ address, user, onDone, onCancel }: { address: AddressDto | null; user: Me; onDone: () => void; onCancel: () => void }) {
  const form = useApiForm(addressSchema, {
    defaultValues: address
      ? { ...address, line2: address.line2 ?? '', landmark: address.landmark ?? '', state: address.state as never, country: 'IN' }
      : { ...EMPTY_ADDRESS, fullName: user.name, phone: user.phone ?? '', label: 'Home', isDefault: false },
    onSubmit: async (v) => {
      await api(address ? `/account/addresses/${address.id}` : '/account/addresses', { method: address ? 'PATCH' : 'POST', body: v });
      toast.ok('Address saved');
      onDone();
    },
  });
  return (
    <form noValidate onSubmit={form.submit} className="space-y-5">
      <Field label="Name this address" hint="For example Home or Office." error={form.err('label')}><Input maxLength={30} {...form.register('label')} /></Field>
      <AddressFields register={form.register} err={form.err} />
      {!address?.isDefault && <Checkbox {...form.register('isDefault')}>Use this address by default</Checkbox>}
      <FormError>{form.formError}</FormError>
      <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onCancel}>Cancel</Button><Button type="submit" loading={form.busy}>Save address</Button></div>
    </form>
  );
}

export function AddressesView({ initial, user }: { initial: AddressDto[]; user: Me }) {
  const client = useQueryClient();
  const { data: addresses } = useQuery({ queryKey: KEY, queryFn: () => api<AddressDto[]>('/account/addresses'), initialData: initial, staleTime: 30_000 });
  const [editing, setEditing] = useState<AddressDto | 'new' | null>(null);
  const reload = () => client.invalidateQueries({ queryKey: KEY });
  const makeDefault = useChange((id: string) => api(`/account/addresses/${id}`, { method: 'PATCH', body: { isDefault: true } }), { done: 'Default address changed', refresh: [KEY] });
  const add = <Button onClick={() => setEditing('new')}><Plus className="size-4.5" aria-hidden />Add address</Button>;
  return (
    <>
      {addresses.length ? (
        <>
          <ul className="grid gap-4 md:grid-cols-2">
            {addresses.map((a) => (
              <li key={a.id} className={`flex flex-col rounded-xl border bg-surface p-5 sm:p-6 ${a.isDefault ? 'border-line-strong' : 'border-line'}`}>
                <h2 className="mb-3 flex items-center gap-3 text-lg tracking-tight">{a.label}{a.isDefault && <Badge>Default</Badge>}</h2>
                <AddressLines address={a} className="mb-5" />
                <div className="mt-auto flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" aria-label={`Edit ${a.label}`} onClick={() => setEditing(a)}>Edit</Button>
                  {!a.isDefault && <Button size="sm" variant="ghost" loading={makeDefault.isPending && makeDefault.variables === a.id} onClick={() => makeDefault.mutate(a.id)}>Make default</Button>}
                  <ConfirmButton size="sm" variant="ghost" className="ml-auto" label={`Delete ${a.label}`} title={`Delete ${a.label}?`} body="Orders you already placed keep their address." action="Delete" onConfirm={async () => { await api(`/account/addresses/${a.id}`, { method: 'DELETE' }); await reload(); }}>Delete</ConfirmButton>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-6">{add}</div>
        </>
      ) : (
        <EmptyState icon={MapPin} title="No saved addresses" action={add}>Save one here and checkout fills it in for you.</EmptyState>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add an address' : 'Edit address'} className="w-[min(44rem,calc(100vw-2rem))]">
        <AddressForm address={editing === 'new' ? null : editing} user={user} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); void reload(); }} />
      </Modal>
    </>
  );
}
