'use client';

import { useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ImagePlus, Search, X } from 'lucide-react';
import type { AdminProductRow, CategoryDto, Page } from '@luxora/shared-types';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '../ui/button';
import { toast } from '../ui/toast';

/** Opens a file chooser and sends each file on its own. The API checks the real type and re-encodes images. */
export function UploadButton({ kind, multiple, onUploaded, children, className }: { kind: 'images' | 'models'; multiple?: boolean; onUploaded: (url: string) => void; children: ReactNode; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const send = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    for (const file of files) {
      const body = new FormData();
      body.append('file', file);
      try {
        onUploaded((await api<{ url: string }>(`/admin/media/${kind}`, { method: 'POST', body })).url);
      } catch (err) {
        toast.error(err);
      }
    }
    setBusy(false);
    input.current!.value = '';
  };
  return (
    <>
      <input ref={input} type="file" hidden multiple={multiple} accept={kind === 'images' ? 'image/jpeg,image/png,image/webp,image/avif' : '.glb,model/gltf-binary'} onChange={(e) => void send(e.target.files)} data-testid={`upload-${kind}`} />
      <Button variant="outline" loading={busy} onClick={() => input.current!.click()} className={className}>{children}</Button>
    </>
  );
}

/** One picture: upload it, see it, take it away. */
export function ImageField({ label, hint, value, onChange }: { label: string; hint?: string; value: string | null | undefined; onChange: (url: string | null) => void }) {
  return (
    <div>
      <p className="text-sm font-semibold text-fg/90">{label}</p>
      <div className="mt-1.5 flex items-center gap-4">
        <span className="plinth relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-card text-muted">{value ? <Image src={value} alt="" fill sizes="80px" className="object-contain p-1.5" /> : <ImagePlus className="size-6" aria-hidden />}</span>
        <div className="flex flex-wrap gap-2"><UploadButton kind="images" onUploaded={onChange}>{value ? 'Replace' : 'Upload'}</UploadButton>{value && <Button variant="ghost" onClick={() => onChange(null)}>Remove</Button>}</div>
      </div>
      {hint && <p className="mt-1.5 text-sm text-muted">{hint}</p>}
    </div>
  );
}

export interface Picked {
  id: string;
  name: string;
}

/** Finds products by name and keeps the chosen ones in order. */
export function ProductPicker({ label, hint, value, onChange, max = 24 }: { label: string; hint?: string; value: Picked[]; onChange: (v: Picked[]) => void; max?: number }) {
  const [q, setQ] = useState('');
  const { data } = useQuery({ queryKey: ['admin', 'product-search', q], queryFn: () => api<Page<AdminProductRow>>(`/admin/products?pageSize=6&q=${encodeURIComponent(q)}`), enabled: q.trim().length > 1, placeholderData: keepPreviousData });
  const found = q.trim().length > 1 ? (data?.items.filter((p) => !value.some((v) => v.id === p.id)) ?? []) : [];
  return (
    <div>
      <label className="block"><span className="text-sm font-semibold text-fg/90">{label}</span>
        <span className="relative mt-1.5 block">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} disabled={value.length >= max} placeholder={value.length >= max ? 'That is the most you can pick' : 'Search products'} className="h-11.5 w-full rounded-md border border-line bg-surface pr-3 pl-10.5 focus:border-neon focus:outline-none off:opacity-60" />
        </span>
      </label>
      {hint && <p className="mt-1.5 text-sm text-muted">{hint}</p>}
      {found.length > 0 && (
        <ul className="mt-2 overflow-hidden rounded-md border border-line bg-raised">
          {found.map((p) => <li key={p.id}><button type="button" onClick={() => { onChange([...value, { id: p.id, name: p.name }]); setQ(''); }} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-primary/20"><span className="relative size-9 shrink-0">{p.image && <Image src={p.image} alt="" fill sizes="36px" className="object-contain" />}</span><span className="min-w-0 flex-1 truncate">{p.name}</span><span className="text-sm text-muted">{p.brand}</span></button></li>)}
        </ul>
      )}
      {value.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{value.map((p) => <li key={p.id} className="flex items-center gap-1 rounded-full bg-primary/18 py-1 pr-1 pl-3.5 text-sm">{p.name}<button type="button" aria-label={`Remove ${p.name}`} onClick={() => onChange(value.filter((v) => v.id !== p.id))} className="grid size-7 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-fg"><X className="size-3.5" aria-hidden /></button></li>)}</ul>}
    </div>
  );
}

export const useCategories = () => useQuery({ queryKey: ['admin', '/categories/all'], queryFn: () => api<CategoryDto[]>('/categories/all'), staleTime: 60_000 });

export function CategoryOptions({ categories }: { categories: CategoryDto[] }) {
  return categories.map((c) => (c.children.length ? <optgroup key={c.id} label={c.name}><option value={c.id}>{c.name}, all</option>{c.children.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</optgroup> : <option key={c.id} value={c.id}>{c.name}</option>));
}

export const slugify = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 120);

/** For `datetime-local` inputs, which speak the visitor's own time. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export const FormSection = ({ title, text, children, className }: { title: string; text?: string; children: ReactNode; className?: string }) => (
  <section className={cn('rounded-xl border border-line bg-surface p-5 sm:p-6', className)}><h2 className="text-lg tracking-tight">{title}</h2>{text && <p className="mt-1 text-sm text-muted">{text}</p>}<div className="mt-5 space-y-5">{children}</div></section>
);
