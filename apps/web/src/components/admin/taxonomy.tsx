'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useQueryClient } from '@tanstack/react-query';
import { CornerDownRight, FolderTree, Plus, Tag } from 'lucide-react';
import type { BrandDto, CategoryDto } from '@luxora/shared-types';
import { brandSchema, categorySchema } from '@luxora/validation';
import { api, messageOf } from '@/lib/api';
import { useApiForm } from '@/lib/use-api-form';
import { EmptyState, ErrorState, Skeleton } from '../ui/bits';
import { Button } from '../ui/button';
import { ConfirmButton } from '../ui/confirm';
import { Modal } from '../ui/dialog';
import { Field, FormError, Input, Select, Switch, Textarea } from '../ui/form';
import { toast } from '../ui/toast';
import { ImageField, slugify, useCategories } from './fields';
import { AdminHead, DataTable, RowButton } from './kit';
import { useBrands } from './products';
import { Active } from './status';

const Shell = ({ children }: { children: React.ReactNode }) => <div className="overflow-hidden rounded-xl border border-line bg-surface">{children}</div>;
const Loading = () => <Shell><div role="status" className="space-y-3 p-5"><span className="sr-only">Loading</span>{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11" />)}</div></Shell>;

function CategoryForm({ category: c, parents, onDone, onClose }: { category: CategoryDto | null; parents: CategoryDto[]; onDone: () => void; onClose: () => void }) {
  const form = useApiForm(categorySchema, {
    defaultValues: { name: c?.name ?? '', slug: c?.slug ?? '', description: c?.description ?? '', parentId: c?.parentId ?? '', imageUrl: c?.imageUrl ?? '', isActive: c?.isActive ?? true, sortOrder: c?.sortOrder ?? 0 },
    onSubmit: async (v) => {
      await api(c ? `/categories/${c.id}` : '/categories', { method: c ? 'PATCH' : 'POST', body: v });
      toast.ok('Category saved');
      onDone();
    },
  });
  return (
    <form noValidate onSubmit={form.submit} className="space-y-5">
      <Field label="Name" error={form.err('name')}><Input {...form.register('name', { onChange: (e: React.ChangeEvent<HTMLInputElement>) => { if (!c && !form.formState.dirtyFields.slug) form.setValue('slug', slugify(e.target.value)); } })} /></Field>
      <Field label="Web address" error={form.err('slug')} hint={`/category/${form.watch('slug') || '...'}`}><Input {...form.register('slug')} /></Field>
      <Field label="Inside" error={form.err('parentId')}><Select {...form.register('parentId')}><option value="">Nothing, it is a main category</option>{parents.filter((p) => p.id !== c?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
      <Field label="Description" optional error={form.err('description')}><Textarea rows={3} {...form.register('description')} /></Field>
      <ImageField label="Picture" hint="A see-through picture on a square canvas looks best." value={form.watch('imageUrl') as string | null} onChange={(url) => form.setValue('imageUrl', url ?? '', { shouldDirty: true })} />
      <Field label="Position" error={form.err('sortOrder')} hint="Lower numbers come first."><Input type="number" min={0} {...form.register('sortOrder')} /></Field>
      <Switch label="Show in the shop" {...form.register('isActive')} />
      <FormError>{form.formError}</FormError>
      <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={form.busy}>Save</Button></div>
    </form>
  );
}

export function CategoriesAdmin() {
  const client = useQueryClient();
  const { data, error } = useCategories();
  const [editing, setEditing] = useState<CategoryDto | 'new' | null>(null);
  const reload = () => client.invalidateQueries({ queryKey: ['admin', '/categories/all'] });
  const rows = data?.flatMap((c) => [c, ...c.children]) ?? [];
  const add = <Button onClick={() => setEditing('new')}><Plus className="size-4.5" aria-hidden />Add category</Button>;
  return (
    <>
      <AdminHead title="Categories" aside={add} />
      {error ? <ErrorState message={messageOf(error)} /> : !data ? <Loading /> : (
        <Shell>
          {rows.length ? <DataTable label="Categories" rows={rows} rowKey={(c) => c.id} columns={[
            { head: 'Category', cell: (c) => <span className="flex items-center gap-3.5">{c.parentId ? <CornerDownRight className="ml-3 size-4 shrink-0 text-muted" aria-hidden /> : <span className="plinth relative size-11 shrink-0 rounded-md bg-card" aria-hidden>{c.imageUrl && <Image src={c.imageUrl} alt="" fill sizes="44px" className="object-contain p-1" />}</span>}<RowButton onClick={() => setEditing(c)} className={c.parentId ? 'font-medium' : ''}>{c.name}</RowButton></span> },
            { head: 'Web address', cell: (c) => <span className="text-sm text-muted">/category/{c.slug}</span>, className: 'hidden md:table-cell' },
            { head: 'In the shop', cell: (c) => <Active on={c.isActive} yes="Shown" />, className: 'hidden sm:table-cell' },
            { head: 'Products', cell: (c) => c.productCount, num: true },
            { head: <span className="sr-only">Actions</span>, cell: (c) => <ConfirmButton size="sm" variant="ghost" className="relative z-1" label={`Delete ${c.name}`} title={`Delete ${c.name}?`} body="Only an empty category can be deleted. To hide one that has products, switch it off instead." action="Delete" onConfirm={async () => { await api(`/categories/${c.id}`, { method: 'DELETE' }); await reload(); }}>Delete</ConfirmButton>, className: 'w-px' },
          ]} /> : <EmptyState icon={FolderTree} title="No categories yet" action={add} />}
        </Shell>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add a category' : 'Edit category'}>{editing && <CategoryForm category={editing === 'new' ? null : editing} parents={data ?? []} onClose={() => setEditing(null)} onDone={() => { setEditing(null); void reload(); }} />}</Modal>
    </>
  );
}

function BrandForm({ brand: b, onDone, onClose }: { brand: BrandDto | null; onDone: () => void; onClose: () => void }) {
  const form = useApiForm(brandSchema, {
    defaultValues: { name: b?.name ?? '', slug: b?.slug ?? '', description: b?.description ?? '', logoUrl: b?.logoUrl ?? '', isActive: b?.isActive ?? true, isFeatured: b?.isFeatured ?? false },
    onSubmit: async (v) => {
      // The position is not shown here, so leave the stored one alone.
      const { sortOrder: _, ...body } = v;
      await api(b ? `/brands/${b.id}` : '/brands', { method: b ? 'PATCH' : 'POST', body: b ? body : v });
      toast.ok('Brand saved');
      onDone();
    },
  });
  return (
    <form noValidate onSubmit={form.submit} className="space-y-5">
      <Field label="Name" error={form.err('name')}><Input {...form.register('name', { onChange: (e: React.ChangeEvent<HTMLInputElement>) => { if (!b && !form.formState.dirtyFields.slug) form.setValue('slug', slugify(e.target.value)); } })} /></Field>
      <Field label="Web address" error={form.err('slug')} hint="Used in shop filters."><Input {...form.register('slug')} /></Field>
      <Field label="Description" optional error={form.err('description')}><Textarea rows={3} {...form.register('description')} /></Field>
      <ImageField label="Logo" hint="Without a logo the shop writes the name." value={form.watch('logoUrl') as string | null} onChange={(url) => form.setValue('logoUrl', url ?? '', { shouldDirty: true })} />
      <Switch label="Show in the shop" {...form.register('isActive')} />
      <Switch label="Feature on the homepage" {...form.register('isFeatured')} />
      <FormError>{form.formError}</FormError>
      <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={form.busy}>Save</Button></div>
    </form>
  );
}

export function BrandsAdmin() {
  const client = useQueryClient();
  const { data, error } = useBrands();
  const [editing, setEditing] = useState<BrandDto | 'new' | null>(null);
  const reload = () => client.invalidateQueries({ queryKey: ['admin', '/brands/all'] });
  const add = <Button onClick={() => setEditing('new')}><Plus className="size-4.5" aria-hidden />Add brand</Button>;
  return (
    <>
      <AdminHead title="Brands" aside={add} />
      {error ? <ErrorState message={messageOf(error)} /> : !data ? <Loading /> : (
        <Shell>
          {data.length ? <DataTable label="Brands" rows={data} rowKey={(b) => b.id} columns={[
            { head: 'Brand', cell: (b) => <><RowButton onClick={() => setEditing(b)}>{b.name}</RowButton><span className="line-clamp-1 max-w-md text-sm text-muted">{b.description}</span></> },
            { head: 'In the shop', cell: (b) => <Active on={b.isActive} yes="Shown" />, className: 'hidden sm:table-cell' },
            { head: 'Homepage', cell: (b) => <span className="text-muted">{b.isFeatured ? 'Featured' : 'No'}</span>, className: 'hidden md:table-cell' },
            { head: 'Products', cell: (b) => b.productCount, num: true },
            { head: <span className="sr-only">Actions</span>, cell: (b) => <ConfirmButton size="sm" variant="ghost" className="relative z-1" label={`Delete ${b.name}`} title={`Delete ${b.name}?`} body="Only a brand without products can be deleted." action="Delete" onConfirm={async () => { await api(`/brands/${b.id}`, { method: 'DELETE' }); await reload(); }}>Delete</ConfirmButton>, className: 'w-px' },
          ]} /> : <EmptyState icon={Tag} title="No brands yet" action={add} />}
        </Shell>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add a brand' : 'Edit brand'}>{editing && <BrandForm brand={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); void reload(); }} />}</Modal>
    </>
  );
}
