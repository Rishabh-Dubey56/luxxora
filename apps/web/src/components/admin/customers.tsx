'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Phone, Users } from 'lucide-react';
import { ROLE_DEFINITIONS, type AdminCustomerDetail, type AdminCustomerRow } from '@luxora/shared-types';
import { suspendSchema } from '@luxora/validation';
import { api, messageOf } from '@/lib/api';
import { formatDate, plural, rupees } from '@/lib/format';
import { useChange } from '@/lib/queries';
import { useApiForm } from '@/lib/use-api-form';
import { AddressLines } from '../account/address';
import { Panel } from '../orders/order-view';
import { Badge, ErrorState, OrderBadge, Skeleton } from '../ui/bits';
import { Button } from '../ui/button';
import { ConfirmButton } from '../ui/confirm';
import { Modal } from '../ui/dialog';
import { Field, FormError, Textarea } from '../ui/form';
import { toast } from '../ui/toast';
import { adminKey, AdminHead, AdminList, DataTable, RowLink } from './kit';
import { useCan, useStaff } from './shell';

const Status = ({ c }: { c: AdminCustomerRow }) => (c.status === 'SUSPENDED' ? <Badge tone="bad">Suspended</Badge> : c.emailVerified ? <Badge tone="good">Active</Badge> : <Badge tone="warn">Email not confirmed</Badge>);

export function CustomersAdmin() {
  return (
    <>
      <AdminHead title="Customers" />
      <AdminList<AdminCustomerRow>
        path="/admin/customers"
        label="Customers"
        search="Search name or email"
        filters={[{ name: 'status', label: 'Any status', options: [['ACTIVE', 'Active'], ['SUSPENDED', 'Suspended']] }]}
        empty={{ icon: Users, title: 'No customers yet' }}
        columns={[
          { head: 'Customer', cell: (c) => <><RowLink href={`/admin/customers/${c.id}`}>{c.name}</RowLink><span className="block max-w-36 truncate text-sm text-muted sm:max-w-64">{c.email}</span></> },
          { head: 'Status', cell: (c) => <span className="flex flex-wrap gap-1.5"><Status c={c} />{c.roles.some((r) => r !== 'CUSTOMER') && <Badge>Staff</Badge>}</span>, className: 'hidden sm:table-cell' },
          { head: 'Joined', cell: (c) => <span className="nums whitespace-nowrap text-muted">{formatDate(c.createdAt)}</span>, className: 'hidden lg:table-cell' },
          { head: 'Orders', cell: (c) => c.orderCount, num: true },
          { head: 'Spent', cell: (c) => rupees(c.totalSpent), num: true },
        ]}
      />
    </>
  );
}

function SuspendForm({ id, onDone, onClose }: { id: string; onDone: (c: AdminCustomerDetail) => void; onClose: () => void }) {
  const form = useApiForm(suspendSchema, { defaultValues: { reason: '' }, onSubmit: async (v) => onDone(await api<AdminCustomerDetail>(`/admin/customers/${id}/suspend`, { method: 'POST', body: v })) });
  return (
    <form noValidate onSubmit={form.submit} className="space-y-5">
      <p className="text-muted">They are signed out everywhere and cannot sign in until you restore the account. Their orders continue.</p>
      <Field label="Reason" hint="Kept in the activity log." error={form.err('reason')}><Textarea rows={3} {...form.register('reason')} /></Field>
      <FormError>{form.formError}</FormError>
      <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Go back</Button><Button type="submit" variant="danger" loading={form.busy}>Suspend</Button></div>
    </form>
  );
}

export function CustomerAdmin({ id }: { id: string }) {
  const can = useCan();
  const me = useStaff();
  const client = useQueryClient();
  const key = ['admin', 'customer', id];
  const { data: c, error } = useQuery({ queryKey: key, queryFn: () => api<AdminCustomerDetail>(`/admin/customers/${id}`) });
  const [asking, setAsking] = useState(false);
  const reload = () => Promise.all([client.invalidateQueries({ queryKey: key }), client.invalidateQueries({ queryKey: adminKey('/admin/customers') })]);
  const restore = useChange((_: void) => api(`/admin/customers/${id}/restore`, { method: 'POST' }), { done: 'Account restored', onDone: () => void reload() });
  const back = { label: 'Customers', href: '/admin/customers' };
  if (error) return <><AdminHead title="Customer" back={back} /><ErrorState message={messageOf(error)} /></>;
  if (!c) return <div role="status" className="space-y-5"><span className="sr-only">Loading</span><Skeleton className="h-12 w-72" /><Skeleton className="h-80" /></div>;
  const staffRoles = c.roles.filter((r) => r !== 'CUSTOMER');
  return (
    <>
      <AdminHead back={back} title={<span className="flex flex-wrap items-center gap-3">{c.name}<Status c={c} /></span>} aside={can('customers:write') && c.id !== me.id && (c.status === 'SUSPENDED' ? <Button loading={restore.isPending} onClick={() => restore.mutate()}>Restore account</Button> : <Button variant="danger" onClick={() => setAsking(true)}>Suspend account</Button>)}>Customer since {formatDate(c.createdAt)}</AdminHead>
      {c.suspendedReason && <p className="mb-6 rounded-xl border border-bad/35 bg-bad/8 p-5"><span className="font-semibold">Suspended.</span> {c.suspendedReason}</p>}
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_22rem]">
        <section aria-labelledby="orders" className="overflow-hidden rounded-xl border border-line bg-surface">
          <h2 id="orders" className="px-5 pt-5 pb-2 text-lg tracking-tight">Orders</h2>
          {c.orders.length ? <DataTable label="Orders of this customer" rows={c.orders} rowKey={(o) => o.id} columns={[
            { head: 'Order', cell: (o) => <><RowLink href={`/admin/orders/${o.id}`} className="nums whitespace-nowrap">{o.number}</RowLink><span className="nums block text-sm text-muted">{formatDate(o.createdAt)}</span></> },
            { head: 'Items', cell: (o) => <span className="line-clamp-1">{o.firstItemName}{o.itemCount > 1 && <span className="text-muted"> +{o.itemCount - 1}</span>}</span>, className: 'hidden md:table-cell' },
            { head: 'Status', cell: (o) => <OrderBadge status={o.status} /> },
            { head: 'Total', cell: (o) => rupees(o.total), num: true },
          ]} /> : <p className="px-5 pb-6 text-muted">No orders yet.</p>}
        </section>
        <div className="space-y-6">
          <Panel title="Contact">
            <p className="flex items-center gap-2.5"><Mail className="size-4 shrink-0 text-muted" aria-hidden /><a href={`mailto:${c.email}`} className="truncate hover:text-neon">{c.email}</a></p>
            {c.phone && <p className="nums mt-2 flex items-center gap-2.5"><Phone className="size-4 shrink-0 text-muted" aria-hidden /><a href={`tel:${c.phone}`} className="hover:text-neon">{c.phone}</a></p>}
          </Panel>
          <Panel title="At a glance">
            <dl className="space-y-3">{[['Orders', String(c.orderCount)], ['Spent', rupees(c.totalSpent)], ['Two-step sign-in', c.mfaEnabled ? 'On' : 'Off'], ...(staffRoles.length ? [['Staff role', staffRoles.map((r) => ROLE_DEFINITIONS[r].name).join(', ')]] : [])].map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="nums text-right font-medium">{v}</dd></div>)}</dl>
          </Panel>
          <Panel title="Signed in on" aside={can('customers:write') && c.activeSessions > 0 && <ConfirmButton size="sm" variant="ghost" title="Sign this person out?" body="Every device they use is signed out. They can sign in again with their password." action="Sign out" onConfirm={async () => { await api(`/admin/customers/${id}/sessions`, { method: 'DELETE' }); toast.ok('Signed out everywhere'); await reload(); }}>Sign out</ConfirmButton>}><p>{plural(c.activeSessions, 'device')}</p></Panel>
          <Panel title="Addresses">{c.addresses.length ? <ul className="space-y-5">{c.addresses.map((a) => <li key={a.id}><p className="mb-1 text-sm text-muted">{a.label}{a.isDefault && ', default'}</p><AddressLines address={a} /></li>)}</ul> : <p className="text-muted">None saved.</p>}</Panel>
        </div>
      </div>
      <Modal open={asking} onClose={() => setAsking(false)} title={`Suspend ${c.name}?`}><SuspendForm id={id} onClose={() => setAsking(false)} onDone={() => { setAsking(false); toast.ok('Account suspended'); void reload(); }} /></Modal>
    </>
  );
}
