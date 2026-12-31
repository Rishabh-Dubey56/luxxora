'use client';

import { useDeferredValue, useEffect, useId, useState, type KeyboardEvent } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, History, LoaderCircle, Search as SearchIcon, X } from 'lucide-react';
import type { CategoryDto, Suggestion } from '@luxora/shared-types';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { rupees } from '@/lib/format';
import { useUi } from '@/lib/ui-store';
import { Sheet } from '../ui/dialog';

const STORE = 'luxora.searches';
function recall(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(STORE) ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}
function remember(list: string[]) {
  try {
    localStorage.setItem(STORE, JSON.stringify(list.slice(0, 6)));
  } catch {
    // Private windows may refuse storage. Recent searches are only a convenience.
  }
}

interface Option {
  key: string;
  href: string;
  /** Saved as a recent search when chosen. */
  term?: string;
  node: React.ReactNode;
}

function SearchBox({ categories }: { categories: CategoryDto[] }) {
  const router = useRouter();
  const id = useId();
  const close = () => useUi.getState().show(null);
  const [text, setText] = useState('');
  // Only ever mounted in an open dialog, so there is no server copy to match.
  const [recent, setRecent] = useState(recall);
  const [active, setActive] = useState(-1);
  const term = useDeferredValue(text.trim());
  const [query, setQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(term);
      setActive(-1);
    }, 160);
    return () => clearTimeout(timer);
  }, [term]);

  const { data, isFetching } = useQuery<Suggestion>({
    queryKey: ['suggest', query],
    enabled: query.length >= 2,
    placeholderData: (previous) => previous,
    staleTime: 60_000,
    queryFn: ({ signal }) => api(`/products/suggest?q=${encodeURIComponent(query)}`, { signal }),
  });

  const search = (q: string) => `/shop?q=${encodeURIComponent(q)}`;
  const typed = query.length >= 2;
  const row = (icon: React.ReactNode, label: React.ReactNode) => <span className="flex items-center gap-3">{icon}{label}</span>;
  const options: Option[] = typed
    ? [
        ...(data?.products ?? []).map((p) => ({
          key: `p-${p.slug}`, href: `/product/${p.slug}`, term: text,
          node: (
            <span className="flex w-full items-center gap-4">
              <span className="relative size-13 shrink-0 rounded-md bg-card">{p.image && <Image src={p.image} alt="" fill sizes="52px" className="object-contain p-1" />}</span>
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.name}</span><span className="block text-sm text-muted">{p.brand}</span></span>
              <span className="nums text-sm font-semibold">{rupees(p.price)}</span>
            </span>
          ),
        })),
        ...(data?.categories ?? []).map((c) => ({ key: `c-${c.slug}`, href: `/category/${c.slug}`, node: row(<ArrowRight className="size-4 text-neon" aria-hidden />, <span>{c.name} <span className="text-muted">category</span></span>) })),
        ...(data?.brands ?? []).map((b) => ({ key: `b-${b.slug}`, href: `/shop?brand=${b.slug}`, node: row(<ArrowRight className="size-4 text-neon" aria-hidden />, <span>{b.name} <span className="text-muted">brand</span></span>) })),
      ]
    : [
        ...recent.map((r) => ({ key: `r-${r}`, href: search(r), term: r, node: row(<History className="size-4 text-muted" aria-hidden />, r) })),
        ...categories.slice(0, recent.length ? 4 : 8).map((c) => ({ key: `c-${c.slug}`, href: `/category/${c.slug}`, node: row(<ArrowRight className="size-4 text-neon" aria-hidden />, c.name) })),
      ];

  const go = (href: string, q?: string) => {
    const clean = q?.trim();
    if (clean) remember([clean, ...recall().filter((r) => r.toLowerCase() !== clean.toLowerCase())]);
    close();
    router.push(href);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (options.length ? (a + step + options.length + (a < 0 && step < 0 ? 1 : 0)) % options.length : -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = options[active];
      if (chosen) go(chosen.href, chosen.term);
      else if (text.trim()) go(search(text.trim()), text);
    }
  };
  const nothing = typed && data && !isFetching && options.length === 0;

  return (
    <div className="container-x max-w-3xl pt-5 pb-8">
      <div className="flex items-center gap-3 border-b border-line-strong pr-12 focus-within:border-neon">
        {isFetching ? <LoaderCircle className="size-5.5 animate-spin text-neon" aria-hidden /> : <SearchIcon className="size-5.5 text-neon" aria-hidden />}
        <input
          data-autofocus role="combobox" aria-expanded={options.length > 0} aria-controls={`${id}-list`} aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined} aria-label="Search products" aria-autocomplete="list"
          type="text" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false} maxLength={80} placeholder="Search products, brands and categories"
          value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown}
          className="h-16 min-w-0 flex-1 bg-transparent font-display text-xl tracking-tight outline-none sm:text-2xl"
        />
        {text && <button type="button" aria-label="Clear" onClick={() => setText('')} className="grid size-10 place-items-center text-muted hover:text-fg"><X className="size-4.5" aria-hidden /></button>}
      </div>
      <div className="mt-5 flex items-center justify-between text-sm text-muted">
        <h3 className="font-sans font-semibold">{typed ? 'Suggestions' : recent.length ? 'Recent searches and categories' : 'Popular categories'}</h3>
        {!typed && recent.length > 0 && <button type="button" className="hover:text-fg" onClick={() => { remember([]); setRecent([]); }}>Clear recent</button>}
      </div>
      <ul id={`${id}-list`} role="listbox" aria-label="Suggestions" className="mt-2 -mx-3">
        {options.map((o, i) => (
          <li key={o.key} id={`${id}-${i}`} role="option" aria-selected={i === active} onPointerMove={() => setActive(i)} onClick={() => go(o.href, o.term)} className={cn('cursor-pointer rounded-md px-3 py-2.5', i === active && 'bg-primary/18')}>{o.node}</li>
        ))}
      </ul>
      {nothing && <p role="status" className="py-8 text-center text-muted">Nothing matches “{query}”. Try a shorter word or a brand name.</p>}
      {typed && options.length > 0 && <button type="button" onClick={() => go(search(text.trim()), text)} className="mt-3 inline-flex items-center gap-2 font-semibold text-neon hover:underline">See all results for “{text.trim()}”<ArrowRight className="size-4" aria-hidden /></button>}
    </div>
  );
}

export function Search({ categories }: { categories: CategoryDto[] }) {
  const open = useUi((s) => s.searchOpen);
  const show = useUi((s) => s.show);

  // The usual shortcut for search, when the visitor is not typing somewhere else.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]');
      if ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        show('search');
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [show]);

  return (
    <Sheet open={open} onClose={() => show(null)} side="top" title="Search" hideTitle className="max-h-[86dvh]">
      <SearchBox categories={categories} />
    </Sheet>
  );
}
