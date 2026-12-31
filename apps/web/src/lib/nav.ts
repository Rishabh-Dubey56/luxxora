export const MAIN_NAV = [
  { label: 'Home', href: '/' },
  { label: 'Shop', href: '/shop' },
  { label: 'New Arrivals', href: '/new-arrivals' },
  { label: 'Categories', href: '/categories' },
  { label: 'About', href: '/about' },
  { label: 'Support', href: '/support' },
] as const;

export const isActive = (href: string, path: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));

/** Only ever go to a path on this site, never to an address someone put in the link. */
export function safeNext(next: string | null | undefined, fallback = '/account'): string {
  return next && /^\/(?![/\\])/.test(next) ? next : fallback;
}
