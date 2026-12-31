'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronLeft, ChevronRight, Search, SearchX, X, type LucideIcon } from 'lucide-react';
import type { Page } from '@luxora/shared-types';
import { api, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { EmptyState, ErrorState, Skeleton } from '../ui/bits';
import { Button, IconButton } from '../ui/button';

export function AdminHead({ title, aside, back, children }: { title: ReactNode; aside?: ReactNode; back?: { label: string; href: string }; children?: ReactNode }) {
  return (
    <header className="mb-7">
      {back && <Link href={back.href} className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" aria-hidden />{back.label}</Link>}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4"><h1 className="text-heading">{title}</h1>{aside && <div className="flex flex-wrap items-center gap-3">{aside}</div>}</div>
      {children && <div className="mt-2 max-w-2xl text-muted">{children}</div>}
    </header>
  );
}

/** Filters live in the address, so a filtered list can be shared, reloaded and stepped back through. */
export function useUrlState<F extends string>(names: readonly F[]) {
  const params = useSearchParams();
  const path = usePathname();
  const values = Object.fromEntries(names.map((n) => [n, params.get(n) ?? ''])) as Record<F, string>;
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const set = (patch: Partial<Record<F | 'page', string | number>>, replace = false) => {
    const next = new URLSearchParams(location.search);
    if (!('page' in patch)) next.delete('page');
    for (const [k, v] of Object.entries(patch)) {
      if (v === '' || v === undefined || (k === 'page' && v === 1)) next.delete(k);
      else next.set(k, String(v));
    }
    const url = next.size ? `${path}?${next}` : path;
    if (replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
  };
  return { values, page, set };
}

export interface Column<T> {
  head: ReactNode;
  cell: (row: T) => ReactNode;
  /** Right-aligned figures. */
  num?: boolean;
  className?: string;
}

export function DataTable<T>({ columns, rows, rowKey, label, dim, className }: { columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; label: string; dim?: boolean; className?: string }) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table aria-label={label} className={cn('w-full text-left text-[0.94rem] transition-opacity', dim && 'opacity-55')}>
        <thead>
          <tr className="border-b border-line text-sm text-muted">{columns.map((c, i) => <th key={i} scope="col" className={cn('px-2 py-3 font-medium whitespace-nowrap first:pl-4 last:pr-4 sm:px-3 sm:first:pl-5 sm:last:pr-5', c.num && 'text-right', c.className)}>{c.head}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => <tr key={rowKey(row)} className="relative transition-colors hover:bg-primary/6">{columns.map((c, i) => <td key={i} className={cn('px-2 py-3.5 align-middle first:pl-4 last:pr-4 sm:px-3 sm:first:pl-5 sm:last:pr-5', c.num && 'nums text-right whitespace-nowrap', c.className)}>{c.cell(row)}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

/** Makes the whole row a link while keeping one link for the keyboard. Buttons in the row need `relative z-1`. */
export const RowLink = ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <Link href={href} className={cn('font-semibold after:absolute after:inset-0 hover:text-neon', className)}>{children}</Link>;
export const RowButton = ({ onClick, children, className }: { onClick: () => void; children: ReactNode; className?: string }) => <button type="button" onClick={onClick} className={cn('text-left font-semibold after:absolute after:inset-0 hover:text-neon', className)}>{children}</button>;

interface Filter {
  name: string;
  label: string;
  options: readonly (readonly [value: string, label: string])[];
}

function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [text, setText] = useState(value);
  const sent = useRef(value);
  useEffect(() => {
    // A new value from outside, such as the back button, wins over what is typed.
    if (value !== sent.current) {
      sent.current = value;
      setText(value);
    }
  }, [value]);
  useEffect(() => {
    if (text.trim() === sent.current) return;
    const timer = setTimeout(() => {
      sent.current = text.trim();
      onChange(sent.current);
    }, 280);
    return () => clearTimeout(timer);
  }, [text, onChange]);
  return (
    <div className="relative min-w-52 flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted" aria-hidden />
      <input type="search" aria-label={label} placeholder={label} value={text} onChange={(e) => setText(e.target.value)} className="h-11 w-full rounded-full border border-line bg-surface pr-10 pl-10.5 text-[0.95rem] focus:border-neon focus:outline-none [&::-webkit-search-cancel-button]:hidden" />
      {text && <button type="button" aria-label="Clear search" onClick={() => setText('')} className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-fg"><X className="size-4" aria-hidden /></button>}
    </div>
  );
}

const FilterSelect = ({ filter, value, onChange }: { filter: Filter; value: string; onChange: (v: string) => void }) => (
  <select aria-label={filter.label} value={value} onChange={(e) => onChange(e.target.value)} className={cn('h-11 max-w-56 rounded-full border bg-surface px-4 text-[0.95rem] focus:border-neon focus:outline-none', value ? 'border-neon text-fg' : 'border-line text-muted')}>
    <option value="">{filter.label}</option>
    {filter.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
  </select>
);

export const adminKey = (path: string) => ['admin', path];

interface ListProps<T> {
  /** The API path without its query, for example /admin/orders. */
  path: string;
  label: string;
  columns: Column<T>[];
  rowKey?: (row: T) => string;
  search?: string;
  filters?: Filter[];
  empty: { icon: LucideIcon; title: string; text?: string; action?: ReactNode };
  toolbar?: ReactNode;
  pageSize?: number;
}

/** A searchable, filterable, paged list over one admin endpoint, with its loading, empty and error states. */
export function AdminList<T extends { id?: string }>({ path, label, columns, rowKey = (r) => r.id!, search, filters = [], empty, toolbar, pageSize = 20 }: ListProps<T>) {
  const { values, page, set } = useUrlState(['q', ...filters.map((f) => f.name)]);
  const query = new URLSearchParams({ ...Object.fromEntries(Object.entries(values).filter(([, v]) => v)), page: String(page), pageSize: String(pageSize) }).toString();
  // While the next page loads the old rows stay, but never the rows of another list.
  const { data, error, isPlaceholderData, refetch } = useQuery({ queryKey: [...adminKey(path), query], queryFn: () => api<Page<T>>(`${path}?${query}`), placeholderData: (old, from) => (from?.queryKey[1] === path ? old : undefined) });
  const filtered = Object.values(values).some(Boolean);
  const from = data ? (data.page - 1) * data.pageSize + 1 : 0;
  return (
    <section aria-label={label}>
      {(search || filters.length > 0 || toolbar) && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          {search && <SearchBox value={values.q!} label={search} onChange={(q) => set({ q }, true)} />}
          {filters.map((f) => <FilterSelect key={f.name} filter={f} value={values[f.name]!} onChange={(v) => set({ [f.name]: v })} />)}
          {toolbar}
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {error ? <ErrorState message={messageOf(error)} retry={<Button onClick={() => void refetch()}>Try again</Button>} />
          : !data ? <div className="space-y-3 p-5" role="status"><span className="sr-only">Loading {label.toLowerCase()}</span>{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-11" />)}</div>
          : data.items.length ? <DataTable label={label} columns={columns} rows={data.items} rowKey={rowKey} dim={isPlaceholderData} />
          : filtered ? <EmptyState icon={SearchX} title="Nothing matches" action={<Button variant="outline" onClick={() => set(Object.fromEntries(Object.keys(values).map((k) => [k, ''])))}>Clear filters</Button>}>Try fewer words or another filter.</EmptyState>
          : <EmptyState icon={empty.icon} title={empty.title} action={empty.action}>{empty.text}</EmptyState>}
      </div>
      {data && data.total > 0 && (
        <div className="mt-4 flex items-center justify-between gap-4 text-sm text-muted">
          <p className="nums" role="status">{from} to {from + data.items.length - 1} of {data.total.toLocaleString('en-IN')}</p>
          {data.pageCount > 1 && (
            <div className="flex items-center gap-1">
              <IconButton label="Previous page" disabled={page <= 1} onClick={() => set({ page: page - 1 })}><ChevronLeft className="size-5" aria-hidden /></IconButton>
              <span className="nums px-1">Page {data.page} of {data.pageCount}</span>
              <IconButton label="Next page" disabled={page >= data.pageCount} onClick={() => set({ page: page + 1 })}><ChevronRight className="size-5" aria-hidden /></IconButton>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
