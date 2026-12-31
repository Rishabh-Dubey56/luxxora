import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import type { ComponentProps, ReactNode } from 'react';
import { afterEach, beforeEach, vi } from 'vitest';
import { resetServer } from './support';

/** The address the page is on, and where the router was told to go. Tests set and read these. */
export const nav = { path: '/', push: vi.fn(), refresh: vi.fn(), replace: vi.fn() };
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useSearchParams: () => new URLSearchParams(), useRouter: () => nav }));
vi.mock('next/link', () => ({ default: ({ href, prefetch: _p, scroll: _s, replace: _r, ...rest }: ComponentProps<'a'> & { prefetch?: unknown; scroll?: unknown; replace?: unknown }) => <a href={String(href)} {...rest} /> }));
vi.mock('next/image', () => ({ default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => <img src={src} alt={alt} className={className} /> }));
vi.mock('@/lib/session', async (load) => ({ ...(await load<object>()), enter: vi.fn() }));

/** Media queries that match. Everything else does not. */
export const media = new Set<string>();

// Parts of the browser that jsdom leaves out.
class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
vi.stubGlobal('IntersectionObserver', Observer);
vi.stubGlobal('ResizeObserver', Observer);
vi.stubGlobal('scrollTo', () => undefined);
vi.stubGlobal('matchMedia', (query: string) => ({ matches: media.has(query), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
HTMLElement.prototype.scrollIntoView ??= () => undefined;
HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
  this.open = false;
};

beforeEach(() => {
  resetServer();
  media.clear();
  nav.path = '/';
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  for (const row of document.cookie.split('; ')) document.cookie = `${row.split('=')[0]}=; max-age=0; path=/`;
});

export type Children = { children: ReactNode };
