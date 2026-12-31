'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Download, History, LifeBuoy, Mail, MessageSquareText, ShieldCheck, Star, UserPlus } from 'lucide-react';
import { BRAND, ROLE_DEFINITIONS, ROLES, type AdminReviewRow, type AuditRow, type Page, type RoleKey, type StaffRow, type SubscriberRow, type TicketDetail, type TicketRow } from '@luxora/shared-types';
import { staffInviteSchema, ticketReplySchema } from '@luxora/validation';
import { api, download, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate, formatDateTime, plural } from '@/lib/format';
import { useChange } from '@/lib/queries';
import { useApiForm } from '@/lib/use-api-form';
import { Panel } from '../orders/order-view';
import { Badge, EmptyState, ErrorState, Skeleton, Stars, type Tone } from '../ui/bits';
import { Button } from '../ui/button';
import { ConfirmButton } from '../ui/confirm';
import { Modal } from '../ui/dialog';
import { Checkbox, Field, FormError, Input, Textarea } from '../ui/form';
import { toast } from '../ui/toast';
import { adminKey, AdminHead, AdminList, DataTable, RowButton, RowLink, useUrlState } from './kit';
import { useStaff } from './shell';

// ── reviews

function ReviewCard({ review: r }: { review: AdminReviewRow }) {
  const [note, setNote] = useState<string | null>(null);
  const decide = useChange((v: { status?: 'APPROVED' | 'REJECTED'; isFeatured?: boolean; note?: string }) => api(`/admin/reviews/${r.id}`, { method: 'PATCH', body: v }), { done: 'Saved', refresh: [adminKey('/admin/reviews'), ['admin', 'dashboard']], onDone: () => setNote(null) });
  return (
    <li className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <Link href={`/product/${r.product.slug}`} target="_blank" className="font-semibold text-neon hover:underline">{r.product.name}</Link>
        <Badge tone={r.status === 'APPROVED' ? 'good' : r.status === 'PENDING' ? 'warn' : 'bad'}>{r.status === 'APPROVED' ? 'Published' : r.status === 'PENDING' ? 'Waiting' : 'Rejected'}</Badge>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1"><Stars value={r.rating} /><h2 className="text-lg tracking-tight">{r.title}</h2></div>
      <p className="mt-2 max-w-3xl leading-relaxed whitespace-pre-line text-fg/85">{r.body}</p>
      {r.images.length > 0 && <ul className="mt-4 flex gap-3">{r.images.map((url, i) => <li key={url}><a href={url} target="_blank" rel="noreferrer" className="relative block size-20 overflow-hidden rounded-md border border-line"><Image src={url} alt={`Photo ${i + 1}`} fill sizes="80px" className="object-cover" /></a></li>)}</ul>}
      <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted">{r.author}{r.isVerifiedPurchase && <span className="inline-flex items-center gap-1 text-good"><BadgeCheck className="size-4" aria-hidden />Verified purchase</span>}<span className="nums">{formatDate(r.createdAt)}</span>{r.flags.map((f) => <Badge key={f} tone="warn">Check: {f}</Badge>)}</p>
      {r.moderationNote && <p className="mt-3 text-sm">Our note: {r.moderationNote}</p>}
      {note === null ? (
        <div className="mt-5 flex flex-wrap gap-2">
          {r.status !== 'APPROVED' && <Button size="sm" loading={decide.isPending} onClick={() => decide.mutate({ status: 'APPROVED' })}>Publish</Button>}
          {r.status !== 'REJECTED' && <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => setNote('')}>Reject</Button>}
          {r.status === 'APPROVED' && <Button size="sm" variant="ghost" loading={decide.isPending} onClick={() => decide.mutate({ isFeatured: !r.isFeatured })}><Star className="size-4" fill={r.isFeatured ? 'currentColor' : 'none'} aria-hidden />{r.isFeatured ? 'On the homepage' : 'Show on homepage'}</Button>}
        </div>
      ) : (
        <div className="mt-5 max-w-lg space-y-3"><Field label="Why? Only staff can read this." optional><Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} autoFocus /></Field><div className="flex gap-2"><Button size="sm" variant="danger" loading={decide.isPending} onClick={() => decide.mutate({ status: 'REJECTED', note: note || undefined })}>Reject</Button><Button size="sm" variant="ghost" onClick={() => setNote(null)}>Go back</Button></div></div>
      )}
    </li>
  );
}

export function ReviewsAdmin() {
  const { values, page, set } = useUrlState(['status']);
  const query = `page=${page}&pageSize=10${values.status ? `&status=${values.status}` : ''}`;
  const { data, error } = useQuery({ queryKey: [...adminKey('/admin/reviews'), query], queryFn: () => api<Page<AdminReviewRow>>(`/admin/reviews?${query}`), placeholderData: (d) => d });
  return (
    <>
      <AdminHead title="Reviews" aside={<div role="group" aria-label="Status" className="flex rounded-full border border-line p-1">{([['', 'All'], ['PENDING', 'Waiting'], ['APPROVED', 'Published'], ['REJECTED', 'Rejected']] as const).map(([k, text]) => <button key={k} type="button" aria-pressed={values.status === k} onClick={() => set({ status: k })} className={cn('rounded-full px-4 py-1.5 text-sm font-semibold', values.status === k ? 'bg-fill text-white' : 'text-muted hover:text-fg')}>{text}</button>)}</div>} />
      {error ? <ErrorState message={messageOf(error)} /> : !data ? <div className="space-y-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44" />)}</div>
        : data.items.length ? <><ul className="space-y-4">{data.items.map((r) => <ReviewCard key={r.id} review={r} />)}</ul>{data.pageCount > 1 && <div className="mt-6 flex items-center justify-center gap-4 text-sm text-muted"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => set({ page: page - 1 })}>Newer</Button><span className="nums">Page {data.page} of {data.pageCount}</span><Button size="sm" variant="outline" disabled={page >= data.pageCount} onClick={() => set({ page: page + 1 })}>Older</Button></div>}</>
        : <div className="rounded-xl border border-line bg-surface"><EmptyState icon={MessageSquareText} title={values.status === 'PENDING' ? 'All checked' : 'No reviews here'}>{values.status === 'PENDING' ? 'New reviews wait here before they appear in the shop.' : undefined}</EmptyState></div>}
    </>
  );
}

// ── support

const TICKET: Record<TicketRow['status'], [string, Tone]> = { OPEN: ['Waiting for us', 'warn'], ANSWERED: ['Answered', 'violet'], RESOLVED: ['Solved', 'good'] };

export function SupportAdmin() {
  return (
    <>
      <AdminHead title="Support" />
      <AdminList<TicketRow>
        path="/admin/tickets"
        label="Support requests"
        search="Search number, email or subject"
        filters={[{ name: 'status', label: 'Any status', options: Object.entries(TICKET).map(([k, [text]]) => [k, text] as const) }]}
        empty={{ icon: LifeBuoy, title: 'No requests', text: 'Messages from the support page arrive here.' }}
        columns={[
          { head: 'Request', cell: (t) => <><RowLink href={`/admin/support/${t.id}`}>{t.subject}</RowLink><span className="nums block text-sm text-muted">{t.number}, {t.topic}</span></> },
          { head: 'From', cell: (t) => <><span className="block">{t.name}</span><span className="block text-sm text-muted">{t.email}</span></>, className: 'hidden md:table-cell' },
          { head: 'Status', cell: (t) => <Badge tone={TICKET[t.status][1]}>{TICKET[t.status][0]}</Badge> },
          { head: 'Last change', cell: (t) => <span className="nums whitespace-nowrap text-muted">{formatDateTime(t.updatedAt)}</span>, className: 'hidden lg:table-cell' },
        ]}
      />
    </>
  );
}

export function TicketAdmin({ id }: { id: string }) {
  const client = useQueryClient();
  const key = ['admin', 'ticket', id];
  const { data: t, error } = useQuery({ queryKey: key, queryFn: () => api<TicketDetail>(`/admin/tickets/${id}`) });
  const save = (next: TicketDetail) => { client.setQueryData(key, next); void client.invalidateQueries({ queryKey: adminKey('/admin/tickets') }); };
  const set = useChange((step: 'resolve' | 'reopen') => api<TicketDetail>(`/admin/tickets/${id}/${step}`, { method: 'POST' }), { done: 'Saved', onDone: save });
  const form = useApiForm(ticketReplySchema, { defaultValues: { body: '', resolve: false }, onSubmit: async (v) => { save(await api<TicketDetail>(`/admin/tickets/${id}/reply`, { method: 'POST', body: v })); form.reset(); toast.ok('Reply sent by email'); } });
  const back = { label: 'Support', href: '/admin/support' };
  if (error) return <><AdminHead title="Request" back={back} /><ErrorState message={messageOf(error)} /></>;
  if (!t) return <div role="status" className="space-y-5"><span className="sr-only">Loading</span><Skeleton className="h-12 w-80" /><Skeleton className="h-72" /></div>;
  return (
    <>
      <AdminHead back={back} title={<span className="flex flex-wrap items-center gap-3">{t.subject}<Badge tone={TICKET[t.status][1]}>{TICKET[t.status][0]}</Badge></span>} aside={t.status === 'RESOLVED' ? <Button variant="outline" loading={set.isPending} onClick={() => set.mutate('reopen')}>Open again</Button> : <Button variant="outline" loading={set.isPending} onClick={() => set.mutate('resolve')}>Mark as solved</Button>} />
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <ol className="space-y-4">{t.messages.map((m) => <li key={m.id} className={cn('max-w-2xl rounded-xl border p-5', m.author === 'STAFF' ? 'ml-auto border-line-strong bg-primary/12' : 'border-line bg-surface')}><p className="text-sm text-muted"><span className="font-semibold text-fg">{m.author === 'STAFF' ? BRAND.name : t.name}</span>, <span className="nums">{formatDateTime(m.createdAt)}</span></p><p className="mt-2 leading-relaxed whitespace-pre-line">{m.body}</p></li>)}</ol>
          <form noValidate onSubmit={form.submit} className="space-y-4 rounded-xl border border-line bg-surface p-5">
            <Field label={`Reply to ${t.name}`} hint={`Goes to ${t.email}.`} error={form.err('body') ?? form.formError}><Textarea rows={6} {...form.register('body')} /></Field>
            <div className="flex flex-wrap items-center justify-between gap-4"><Checkbox {...form.register('resolve')}>This solves it</Checkbox><Button type="submit" loading={form.busy}>Send reply</Button></div>
          </form>
        </div>
        <Panel title="About this request"><dl className="space-y-3 text-[0.95rem]">{[['Number', t.number], ['Topic', t.topic], ['Name', t.name], ['Email', t.email], ['Order', t.orderRef], ['Received', formatDateTime(t.createdAt)]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="nums break-words">{k === 'Order' ? <Link href={`/admin/orders?q=${encodeURIComponent(v!)}`} className="font-semibold text-neon hover:underline">{v}</Link> : v}</dd></div>)}</dl></Panel>
      </div>
    </>
  );
}

// ── subscribers

const SUB: Record<SubscriberRow['status'], [string, Tone]> = { PENDING: ['Not confirmed', 'warn'], SUBSCRIBED: ['Subscribed', 'good'], UNSUBSCRIBED: ['Left', 'plain'] };

export function SubscribersAdmin() {
  const save = useChange((_: void) => download('/admin/subscribers/export'));
  return (
    <>
      <AdminHead title="Newsletter subscribers" aside={<Button variant="outline" loading={save.isPending} onClick={() => save.mutate()}><Download className="size-4.5" aria-hidden />Download list</Button>}>People join from the homepage and confirm by email.</AdminHead>
      <AdminList<SubscriberRow>
        path="/admin/subscribers"
        label="Subscribers"
        search="Search email"
        filters={[{ name: 'status', label: 'Any status', options: Object.entries(SUB).map(([k, [text]]) => [k, text] as const) }]}
        empty={{ icon: Mail, title: 'No subscribers yet' }}
        columns={[
          { head: 'Email', cell: (s) => <span className="font-semibold">{s.email}</span> },
          { head: 'Status', cell: (s) => <Badge tone={SUB[s.status][1]}>{SUB[s.status][0]}</Badge> },
          { head: 'Since', cell: (s) => <span className="nums text-muted">{formatDate(s.createdAt)}</span>, className: 'hidden sm:table-cell' },
        ]}
      />
    </>
  );
}

// ── staff

const STAFF = ['admin', 'staff'];
const STAFF_ROLES = ROLES.filter((r) => r !== 'CUSTOMER');

function RoleBoxes({ value, onChange }: { value: RoleKey[]; onChange: (v: RoleKey[]) => void }) {
  return <div className="space-y-3">{STAFF_ROLES.map((r) => <Checkbox key={r} checked={value.includes(r)} onChange={(e) => onChange(e.target.checked ? [...value, r] : value.filter((x) => x !== r))}><span className="font-semibold">{ROLE_DEFINITIONS[r].name}</span><span className="block text-sm text-muted">{ROLE_DEFINITIONS[r].description}</span></Checkbox>)}</div>;
}

function InviteForm({ onDone, onClose }: { onDone: (rows: StaffRow[]) => void; onClose: () => void }) {
  const form = useApiForm(staffInviteSchema, { defaultValues: { email: '', roles: [] }, onSubmit: async (v) => onDone(await api<StaffRow[]>('/admin/staff', { method: 'POST', body: v })) });
  return (
    <form noValidate onSubmit={form.submit} className="space-y-5">
      <Field label="Email" hint={`They need a ${BRAND.name} account with this address first.`} error={form.err('email')}><Input type="email" autoComplete="off" {...form.register('email')} /></Field>
      <fieldset><legend className="mb-3 text-sm font-semibold">Roles</legend><RoleBoxes value={form.watch('roles')} onChange={(roles) => form.setValue('roles', roles, { shouldValidate: form.formState.isSubmitted })} />{form.err('roles') && <p className="mt-2 text-sm text-bad">{form.err('roles')}</p>}</fieldset>
      <FormError>{form.formError}</FormError>
      <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={form.busy}>Add to staff</Button></div>
    </form>
  );
}

function RolesForm({ row, onDone, onClose }: { row: StaffRow; onDone: (rows: StaffRow[]) => void; onClose: () => void }) {
  const [roles, setRoles] = useState<RoleKey[]>(row.roles.filter((r) => r !== 'CUSTOMER'));
  const save = useChange((_: void) => api<StaffRow[]>(`/admin/staff/${row.id}/roles`, { method: 'PUT', body: { roles } }), { done: 'Roles saved', onDone });
  return (
    <div className="space-y-6">
      <RoleBoxes value={roles} onChange={setRoles} />
      {!roles.length && <p className="text-sm text-warn">Without a role, {row.name} becomes an ordinary customer.</p>}
      <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save roles</Button></div>
    </div>
  );
}

export function StaffAdmin() {
  const me = useStaff();
  const client = useQueryClient();
  const { data, error } = useQuery({ queryKey: STAFF, queryFn: () => api<StaffRow[]>('/admin/staff') });
  const [editing, setEditing] = useState<StaffRow | 'new' | null>(null);
  const done = (rows: StaffRow[]) => { client.setQueryData(STAFF, rows); setEditing(null); };
  return (
    <>
      <AdminHead title="Staff" aside={<Button onClick={() => setEditing('new')}><UserPlus className="size-4.5" aria-hidden />Add staff</Button>}>What each person can see and change.</AdminHead>
      {error ? <ErrorState message={messageOf(error)} /> : !data ? <Skeleton className="h-72" /> : (
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          <DataTable label="Staff" rows={data} rowKey={(s) => s.id} columns={[
            { head: 'Name', cell: (s) => <>{s.id === me.id ? <span className="font-semibold">{s.name} <span className="font-normal text-muted">(you)</span></span> : <RowButton onClick={() => setEditing(s)}>{s.name}</RowButton>}<span className="block text-sm break-all text-muted">{s.email}</span><span className="block text-sm sm:hidden">{s.roles.map((r) => ROLE_DEFINITIONS[r].name).join(', ')}</span></> },
            { head: 'Roles', cell: (s) => <span className="flex flex-wrap gap-1.5">{s.roles.map((r) => <Badge key={r}>{ROLE_DEFINITIONS[r].name}</Badge>)}</span>, className: 'hidden sm:table-cell' },
            { head: 'Two-step sign-in', cell: (s) => (s.mfaEnabled ? <span className="inline-flex items-center gap-1.5 text-good"><ShieldCheck className="size-4" aria-hidden />On</span> : <span className="text-warn">Off</span>), className: 'hidden md:table-cell' },
            {
              head: 'Signed in on',
              cell: (s) => (
                <span className="flex flex-wrap items-center gap-x-2">
                  <span className="nums whitespace-nowrap">{plural(s.activeSessions, 'device')}</span>
                  {s.id !== me.id && s.activeSessions > 0 && (
                    <ConfirmButton size="sm" variant="ghost" className="relative z-1 -ml-3 sm:ml-0" label={`Sign ${s.name} out`} title={`Sign ${s.name} out?`} body="Every device they use is signed out. They can sign in again with their password." action="Sign out" onConfirm={async () => { await api(`/admin/customers/${s.id}/sessions`, { method: 'DELETE' }); toast.ok('Signed out everywhere'); await client.invalidateQueries({ queryKey: STAFF }); }}>Sign out</ConfirmButton>
                  )}
                </span>
              ),
            },
          ]} />
        </div>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add to staff' : editing ? `Roles of ${editing.name}` : ''}>{editing === 'new' ? <InviteForm onClose={() => setEditing(null)} onDone={(rows) => { toast.ok('Added to staff'); done(rows); }} /> : editing && <RolesForm row={editing} onClose={() => setEditing(null)} onDone={done} />}</Modal>
    </>
  );
}

// ── activity log

const ENTITIES = [['Order', 'Orders'], ['Product', 'Products'], ['ProductVariant', 'Stock'], ['Category', 'Categories'], ['Brand', 'Brands'], ['Coupon', 'Coupons'], ['Banner', 'Banners'], ['HomeSection', 'Homepage'], ['ShippingMethod', 'Delivery'], ['ReturnRequest', 'Returns'], ['Review', 'Reviews'], ['SupportTicket', 'Support'], ['User', 'People'], ['NewsletterSubscriber', 'Subscribers'], ['Media', 'Uploads']] as const;
const words = (action: string) => { const text = action.replace(/[._]/g, ' '); return text[0]!.toUpperCase() + text.slice(1); };
const brief = (data: Record<string, unknown>) => Object.entries(data).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`).join(', ');

export function ActivityAdmin() {
  return (
    <>
      <AdminHead title="Activity">Every change staff make is recorded here and cannot be edited.</AdminHead>
      <AdminList<AuditRow>
        path="/admin/audit"
        label="Activity"
        search="Search action or person"
        filters={[{ name: 'entityType', label: 'Everything', options: ENTITIES }]}
        pageSize={30}
        empty={{ icon: History, title: 'Nothing recorded yet' }}
        columns={[
          { head: 'When', cell: (a) => <span className="nums whitespace-nowrap text-muted">{formatDateTime(a.createdAt)}</span> },
          { head: 'Who', cell: (a) => a.actor },
          { head: 'What', cell: (a) => <><span className="block font-semibold">{words(a.action)}</span><span className="line-clamp-2 max-w-xl text-sm break-words text-muted">{brief(a.data)}</span></> },
          { head: 'Address', cell: (a) => <span className="nums text-sm text-muted">{a.ip}</span>, className: 'hidden lg:table-cell' },
        ]}
      />
    </>
  );
}
