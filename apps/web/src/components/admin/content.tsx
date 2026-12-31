'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ExternalLink, ImageIcon, Plus } from 'lucide-react';
import type { AdminBanner, AdminHomeSection, AdminShippingMethod, HomeSectionType } from '@luxora/shared-types';
import { bannerSchema, homeSectionSchema, shippingMethodSchema } from '@luxora/validation';
import { api, messageOf } from '@/lib/api';
import { formatDate, rupees } from '@/lib/format';
import { useChange } from '@/lib/queries';
import { useApiForm } from '@/lib/use-api-form';
import { EmptyState, ErrorState, Skeleton } from '../ui/bits';
import { Button, IconButton, off } from '../ui/button';
import { ConfirmButton } from '../ui/confirm';
import { Modal } from '../ui/dialog';
import { Field, FormError, Input, Switch, Textarea } from '../ui/form';
import { toast } from '../ui/toast';
import { ImageField, ProductPicker, toLocalInput, type Picked } from './fields';
import { AdminHead, DataTable, RowButton } from './kit';
import { Active } from './status';

const BANNERS = ['admin', 'banners'];
const SECTIONS = ['admin', 'home-sections'];
const METHODS = ['admin', 'shipping-methods'];

const KIND: Record<HomeSectionType, { name: string; what: string; products?: boolean; limit?: boolean }> = {
  CATEGORIES: { name: 'Categories', what: 'Every main category that is shown in the shop.' },
  SPOTLIGHT: { name: 'Spotlight', what: 'One product in detail with its 3D view.', products: true },
  TRENDING: { name: 'Trending', what: 'Products you choose, or featured ones when you choose none.', products: true, limit: true },
  NEW_ARRIVALS: { name: 'New arrivals', what: 'The newest products, or the ones you choose.', products: true, limit: true },
  BEST_SELLERS: { name: 'Best sellers', what: 'What sold most, or the products you choose.', products: true, limit: true },
  EXCLUSIVE_DEALS: { name: 'Exclusive deals', what: 'The promotion banners below, side by side.' },
  LIMITED_OFFERS: { name: 'Limited offers', what: 'Products with an offer price and an end date.', products: true, limit: true },
  BRANDS: { name: 'Brands', what: 'Every brand marked as featured.' },
  TESTIMONIALS: { name: 'Reviews', what: 'Approved reviews that you marked as featured.' },
  NEWSLETTER: { name: 'Newsletter', what: 'The sign-up form.' },
};

function BannerForm({ banner: b, placement, onDone, onClose }: { banner: AdminBanner | null; placement: 'HERO' | 'PROMO'; onDone: () => void; onClose: () => void }) {
  const [product, setProduct] = useState<Picked[]>(b?.productId ? [{ id: b.productId, name: b.productName ?? 'Product' }] : []);
  const form = useApiForm(bannerSchema, {
    defaultValues: { placement, eyebrow: b?.eyebrow ?? '', title: b?.title ?? '', subtitle: b?.subtitle ?? '', ctaLabel: b?.ctaLabel ?? 'Shop Now', ctaHref: b?.ctaHref ?? '/shop', secondaryLabel: b?.secondaryLabel ?? '', secondaryHref: b?.secondaryHref ?? '', imageUrl: b?.imageUrl ?? '', productId: b?.productId ?? '', isActive: b?.isActive ?? true, sortOrder: b?.sortOrder ?? 0, startsAt: toLocalInput(b?.startsAt), endsAt: toLocalInput(b?.endsAt) },
    onSubmit: async (v) => {
      await api(b ? `/admin/banners/${b.id}` : '/admin/banners', { method: b ? 'PATCH' : 'POST', body: v });
      toast.ok('Banner saved');
      onDone();
    },
  });
  return (
    <form noValidate onSubmit={form.submit} className="grid gap-5 sm:grid-cols-2">
      <Field label="Headline" error={form.err('title')} className="sm:col-span-2"><Input {...form.register('title')} /></Field>
      <Field label="Small line above" optional error={form.err('eyebrow')} className="sm:col-span-2"><Input {...form.register('eyebrow')} /></Field>
      <Field label="Text" optional error={form.err('subtitle')} className="sm:col-span-2"><Textarea rows={3} {...form.register('subtitle')} /></Field>
      <Field label="Button" error={form.err('ctaLabel')}><Input {...form.register('ctaLabel')} /></Field>
      <Field label="Button goes to" error={form.err('ctaHref')}><Input {...form.register('ctaHref')} /></Field>
      <Field label="Second button" optional error={form.err('secondaryLabel')}><Input {...form.register('secondaryLabel')} /></Field>
      <Field label="Second button goes to" optional error={form.err('secondaryHref')}><Input {...form.register('secondaryHref')} /></Field>
      <div className="sm:col-span-2"><ProductPicker label={placement === 'HERO' ? 'Product on the stage' : 'Product (optional)'} hint={placement === 'HERO' ? 'Its 3D model stands on the glowing platform.' : undefined} max={1} value={product} onChange={(v) => { setProduct(v); form.setValue('productId', v[0]?.id ?? '', { shouldDirty: true }); }} /></div>
      <div className="sm:col-span-2"><ImageField label="Picture" hint={placement === 'HERO' ? 'Shown instead of 3D on phones and for people who prefer less motion.' : undefined} value={form.watch('imageUrl') as string | null} onChange={(url) => form.setValue('imageUrl', url ?? '', { shouldDirty: true })} /></div>
      <Field label="Show from" optional error={form.err('startsAt')}><Input type="datetime-local" {...form.register('startsAt')} /></Field>
      <Field label="Show until" optional error={form.err('endsAt')}><Input type="datetime-local" {...form.register('endsAt')} /></Field>
      <Field label="Position" error={form.err('sortOrder')} hint="Lower numbers come first."><Input type="number" min={0} {...form.register('sortOrder')} /></Field>
      <div className="self-center"><Switch label="Show it" {...form.register('isActive')} /></div>
      <div className="space-y-4 sm:col-span-2"><FormError>{form.formError}</FormError><div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={form.busy}>Save banner</Button></div></div>
    </form>
  );
}

function SectionForm({ section: s, onDone, onClose }: { section: AdminHomeSection; onDone: () => void; onClose: () => void }) {
  const kind = KIND[s.type];
  const [products, setProducts] = useState<Picked[]>(s.products);
  const form = useApiForm(homeSectionSchema, {
    defaultValues: { title: s.title, subtitle: s.subtitle, isActive: s.isActive, sortOrder: s.sortOrder, config: s.config },
    onSubmit: async (v) => {
      await api(`/admin/home-sections/${s.id}`, { method: 'PATCH', body: { ...v, config: { ...(kind.limit && { limit: v.config.limit }), ...(kind.products && { productIds: products.map((p) => p.id) }) } } });
      toast.ok('Section saved');
      onDone();
    },
  });
  return (
    <form noValidate onSubmit={form.submit} className="space-y-5">
      <p className="text-muted">{kind.what}</p>
      <Field label="Title" error={form.err('title')}><Input {...form.register('title')} /></Field>
      <Field label="Text" optional error={form.err('subtitle')}><Textarea rows={2} {...form.register('subtitle')} /></Field>
      {kind.products && <ProductPicker label={s.type === 'SPOTLIGHT' ? 'Product' : 'Products'} hint={s.type === 'SPOTLIGHT' ? undefined : 'Leave this empty to let the shop choose.'} max={s.type === 'SPOTLIGHT' ? 1 : 24} value={products} onChange={setProducts} />}
      {kind.limit && <Field label="How many to show" error={form.err('config.limit')}><Input type="number" min={1} max={24} {...form.register('config.limit')} /></Field>}
      <Switch label="Show it" {...form.register('isActive')} />
      <FormError>{form.formError}</FormError>
      <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={form.busy}>Save section</Button></div>
    </form>
  );
}

export function ContentAdmin() {
  const client = useQueryClient();
  const banners = useQuery({ queryKey: BANNERS, queryFn: () => api<AdminBanner[]>('/admin/banners') });
  const sections = useQuery({ queryKey: SECTIONS, queryFn: () => api<AdminHomeSection[]>('/admin/home-sections') });
  const [banner, setBanner] = useState<{ row: AdminBanner | null; placement: 'HERO' | 'PROMO' } | null>(null);
  const [section, setSection] = useState<AdminHomeSection | null>(null);
  const reload = () => Promise.all([client.invalidateQueries({ queryKey: BANNERS }), client.invalidateQueries({ queryKey: SECTIONS })]);
  const ordered = [...(sections.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const save = (s: AdminHomeSection, patch: Partial<AdminHomeSection>) => api(`/admin/home-sections/${s.id}`, { method: 'PATCH', body: { title: s.title, subtitle: s.subtitle, isActive: s.isActive, sortOrder: s.sortOrder, config: s.config, ...patch } });
  // Rewrites every position, so equal numbers from earlier edits cannot make a move do nothing.
  const move = useChange(async ({ from, to }: { from: number; to: number }) => {
    const next = [...ordered];
    next.splice(to, 0, ...next.splice(from, 1));
    for (const [i, s] of next.entries()) if (s.sortOrder !== i) await save(s, { sortOrder: i });
  }, { refresh: [SECTIONS] });
  const show = useChange((s: AdminHomeSection) => save(s, { isActive: !s.isActive }), { refresh: [SECTIONS] });
  const error = banners.error ?? sections.error;
  if (error) return <><AdminHead title="Homepage" /><ErrorState message={messageOf(error)} /></>;

  const list = (placement: 'HERO' | 'PROMO', title: string, text: string) => {
    const rows = banners.data?.filter((b) => b.placement === placement) ?? [];
    return (
      <section aria-label={title}>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl tracking-tight">{title}</h2><p className="mt-1 text-sm text-muted">{text}</p></div><Button variant="outline" onClick={() => setBanner({ row: null, placement })}><Plus className="size-4.5" aria-hidden />Add banner</Button></div>
        {!banners.data ? <Skeleton className="h-40" /> : rows.length ? (
          <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {rows.map((b) => (
              <li key={b.id} className="overflow-hidden rounded-xl border border-line bg-surface">
                <div className={`relative h-40 bg-card ${b.isActive ? '' : 'opacity-45 grayscale'}`}>{b.imageUrl ? <Image src={b.imageUrl} alt="" fill sizes="420px" className="object-contain" /> : <ImageIcon className="absolute inset-0 m-auto size-8 text-muted" aria-hidden />}</div>
                <div className="p-5"><p className="flex items-center justify-between gap-3"><span className="truncate font-semibold">{b.title}</span><Active on={b.isActive} yes="Shown" /></p><p className="mt-1 line-clamp-2 text-sm text-muted">{b.subtitle}</p>{(b.startsAt || b.endsAt) && <p className="nums mt-2 text-sm text-muted">{b.startsAt && `From ${formatDate(b.startsAt)}`} {b.endsAt && `until ${formatDate(b.endsAt)}`}</p>}
                  <div className="mt-4 flex justify-between"><Button size="sm" variant="outline" aria-label={`Edit ${b.title}`} onClick={() => setBanner({ row: b, placement })}>Edit</Button><ConfirmButton size="sm" variant="ghost" label={`Delete ${b.title}`} title="Delete this banner?" action="Delete" onConfirm={async () => { await api(`/admin/banners/${b.id}`, { method: 'DELETE' }); await reload(); }}>Delete</ConfirmButton></div>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="rounded-xl border border-line bg-surface p-6 text-muted">None yet.</p>}
      </section>
    );
  };

  return (
    <>
      <AdminHead title="Homepage" aside={<Link href="/" target="_blank" className="inline-flex items-center gap-2 text-sm font-semibold text-neon hover:underline">Open the homepage<ExternalLink className="size-4" aria-hidden /></Link>} />
      <div className="space-y-14">
        {list('HERO', 'Main stage', 'The products that turn on the platform at the top of the page.')}
        <section aria-labelledby="sections">
          <h2 id="sections" className="text-xl tracking-tight">Sections</h2>
          <p className="mt-1 mb-4 text-sm text-muted">They appear in this order below the stage.</p>
          {!sections.data ? <Skeleton className="h-96" /> : (
            <ol className="overflow-hidden rounded-xl border border-line bg-surface">
              {ordered.map((s, i) => (
                <li key={s.id} className="flex items-center gap-2 border-b border-line px-4 py-3 last:border-0 sm:gap-4 sm:px-5">
                  <span className="flex"><IconButton label={`Move ${s.title} up`} className="size-9" onClick={() => move.mutate({ from: i, to: i - 1 })} {...off(!i || move.isPending)}><ArrowUp className="size-4" aria-hidden /></IconButton><IconButton label={`Move ${s.title} down`} className="size-9" onClick={() => move.mutate({ from: i, to: i + 1 })} {...off(i === ordered.length - 1 || move.isPending)}><ArrowDown className="size-4" aria-hidden /></IconButton></span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{s.title}</span><span className="block truncate text-sm text-muted">{KIND[s.type].name}{!s.isActive && ', hidden'}{s.products.length > 0 && `: ${s.products.map((p) => p.name).join(', ')}`}</span></span>
                  <span className="hidden sm:block"><Active on={s.isActive} yes="Shown" /></span>
                  <Button size="sm" variant="ghost" className="hidden sm:inline-flex" loading={show.isPending && show.variables?.id === s.id} onClick={() => show.mutate(s)}>{s.isActive ? 'Hide' : 'Show'}</Button>
                  <Button size="sm" variant="outline" aria-label={`Edit ${s.title}`} onClick={() => setSection(s)}>Edit</Button>
                </li>
              ))}
            </ol>
          )}
        </section>
        {list('PROMO', 'Promotions', 'Shown in the exclusive deals section.')}
      </div>
      <Modal open={!!banner} onClose={() => setBanner(null)} title={banner?.row ? 'Edit banner' : 'Add a banner'} className="w-[min(42rem,calc(100vw-2rem))]">{banner && <BannerForm banner={banner.row} placement={banner.placement} onClose={() => setBanner(null)} onDone={() => { setBanner(null); void reload(); }} />}</Modal>
      <Modal open={!!section} onClose={() => setSection(null)} title={section ? `Edit ${KIND[section.type].name.toLowerCase()}` : ''}>{section && <SectionForm section={section} onClose={() => setSection(null)} onDone={() => { setSection(null); void reload(); }} />}</Modal>
    </>
  );
}

function MethodForm({ method: m, onDone, onClose }: { method: AdminShippingMethod | null; onDone: () => void; onClose: () => void }) {
  const form = useApiForm(shippingMethodSchema, {
    defaultValues: { code: m?.code ?? '', name: m?.name ?? '', description: m?.description ?? '', price: m?.price ?? '', freeAbove: m?.freeAbove ?? '', minDays: m?.minDays ?? 2, maxDays: m?.maxDays ?? 5, isActive: m?.isActive ?? true, sortOrder: m?.sortOrder ?? 0 },
    onSubmit: async (v) => {
      await api(m ? `/admin/shipping-methods/${m.id}` : '/admin/shipping-methods', { method: m ? 'PATCH' : 'POST', body: v });
      toast.ok('Delivery method saved');
      onDone();
    },
  });
  return (
    <form noValidate onSubmit={form.submit} className="grid gap-5 sm:grid-cols-2">
      <Field label="Name" error={form.err('name')}><Input {...form.register('name')} /></Field>
      <Field label="Code" hint="For your records." error={form.err('code')}><Input {...form.register('code')} /></Field>
      <Field label="Description" optional error={form.err('description')} className="sm:col-span-2"><Input {...form.register('description')} /></Field>
      <Field label="Price" error={form.err('price')}><Input inputMode="decimal" {...form.register('price')} /></Field>
      <Field label="Free from" optional error={form.err('freeAbove')}><Input inputMode="decimal" {...form.register('freeAbove')} /></Field>
      <Field label="Fastest, in days" error={form.err('minDays')}><Input type="number" min={0} {...form.register('minDays')} /></Field>
      <Field label="Slowest, in days" error={form.err('maxDays')}><Input type="number" min={0} {...form.register('maxDays')} /></Field>
      <Field label="Position" error={form.err('sortOrder')}><Input type="number" min={0} {...form.register('sortOrder')} /></Field>
      <div className="self-center"><Switch label="Offer it at checkout" {...form.register('isActive')} /></div>
      <div className="space-y-4 sm:col-span-2"><FormError>{form.formError}</FormError><div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={form.busy}>Save</Button></div></div>
    </form>
  );
}

export function DeliveryAdmin() {
  const client = useQueryClient();
  const { data, error } = useQuery({ queryKey: METHODS, queryFn: () => api<AdminShippingMethod[]>('/admin/shipping-methods') });
  const [editing, setEditing] = useState<AdminShippingMethod | 'new' | null>(null);
  const add = <Button onClick={() => setEditing('new')}><Plus className="size-4.5" aria-hidden />Add method</Button>;
  return (
    <>
      <AdminHead title="Delivery" aside={add}>What checkout offers, and what the delivery page says.</AdminHead>
      {error ? <ErrorState message={messageOf(error)} /> : !data ? <Skeleton className="h-52" /> : (
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          {data.length ? <DataTable label="Delivery methods" rows={data} rowKey={(m) => m.id} columns={[
            { head: 'Method', cell: (m) => <><RowButton onClick={() => setEditing(m)}>{m.name}</RowButton><span className="block text-sm text-muted">{m.description}</span></> },
            { head: 'Time', cell: (m) => <span className="nums whitespace-nowrap">{m.minDays} to {m.maxDays} days</span>, className: 'hidden sm:table-cell' },
            { head: 'At checkout', cell: (m) => <Active on={m.isActive} yes="Offered" no="Off" /> },
            { head: 'Price', cell: (m) => <>{rupees(m.price)}{m.freeAbove && <span className="block text-sm text-muted">free from {rupees(m.freeAbove)}</span>}</>, num: true },
          ]} /> : <EmptyState icon={Plus} title="No delivery methods" action={add}>Nobody can check out until there is one.</EmptyState>}
        </div>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add a delivery method' : 'Edit delivery method'}>{editing && <MethodForm method={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); void client.invalidateQueries({ queryKey: METHODS }); }} />}</Modal>
    </>
  );
}
