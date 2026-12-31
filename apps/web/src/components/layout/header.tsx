'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { Heart, Menu, Search, ShoppingBag } from 'lucide-react';
import type { CategoryDto } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { plural } from '@/lib/format';
import { isActive, MAIN_NAV } from '@/lib/nav';
import { useCart, useWishlist } from '@/lib/queries';
import { useUi } from '@/lib/ui-store';
import { Logo } from '../brand/logo';
import { IconButton } from '../ui/button';
import { AccountMenu } from './account-menu';
import { MobileMenu } from './mobile-menu';

/** The number on an icon. The control's own label says it aloud. */
function Count({ n }: { n: number }) {
  return (
    <AnimatePresence mode="popLayout">
      {n > 0 && (
        <motion.span key={n} aria-hidden initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 24 }} className="nums absolute top-1 right-0.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-fill px-1 text-[0.68rem] leading-none font-bold text-white">
          {n > 99 ? '99+' : n}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function CategoryPanel({ categories }: { categories: CategoryDto[] }) {
  return (
    <div className="invisible absolute top-full left-1/2 w-[44rem] -translate-x-1/2 translate-y-2 pt-3 opacity-0 transition-[opacity,translate,visibility] duration-200 group-focus-within/nav:visible group-focus-within/nav:translate-y-0 group-focus-within/nav:opacity-100 group-hover/nav:visible group-hover/nav:translate-y-0 group-hover/nav:opacity-100">
      <div className="grid grid-cols-4 gap-x-6 gap-y-7 rounded-lg border border-line bg-surface p-7 shadow-soft">
        {categories.map((c) => (
          <div key={c.id}>
            <Link href={`/category/${c.slug}`} className="font-display font-semibold hover:text-neon">{c.name}</Link>
            <ul className="mt-2 space-y-1.5 text-sm text-muted">
              {c.children.map((k) => (
                <li key={k.id}><Link href={`/category/${k.slug}`} className="hover:text-fg">{k.name}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Header({ categories }: { categories: CategoryDto[] }) {
  const path = usePathname();
  const show = useUi((s) => s.show);
  const cart = useCart().data;
  const wishlist = useWishlist().data;
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    const onScroll = () => setSolid(scrollY > 24);
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, []);

  // Panels belong to the page they were opened on.
  useEffect(() => show(null), [path, show]);

  return (
    <header className={cn('fixed inset-x-0 top-0 z-(--z-header) transition-[background-color,border-color,backdrop-filter] duration-300', solid ? 'border-b border-line bg-bg/82 backdrop-blur-xl' : 'border-b border-transparent')}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-10 focus:rounded-full focus:bg-fill focus:px-4 focus:py-2 focus:text-white">Skip to content</a>
      <div className="container-x flex h-(--header-h) items-center justify-between gap-4 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <div className="flex items-center gap-1">
          <IconButton label="Open menu" className="-ml-2 lg:hidden" onClick={() => show('menu')}><Menu className="size-5.5" aria-hidden /></IconButton>
          <Link href="/" className="rounded-md"><Logo priority className="h-13 sm:h-14" /></Link>
        </div>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {MAIN_NAV.map((item) => {
              const active = isActive(item.href, path);
              return (
                <li key={item.href} className={item.href === '/categories' ? 'group/nav relative' : undefined}>
                  <Link href={item.href} data-nav={item.label} aria-current={active ? 'page' : undefined} className={cn('relative block rounded-full px-3.5 py-2.5 text-[0.94rem] font-medium transition-colors', active ? 'text-fg' : 'text-fg/70 hover:text-fg')}>
                    {item.label}
                    {active && <motion.span layoutId="nav-line" className="absolute inset-x-3.5 bottom-1 h-0.5 rounded-full bg-primary shadow-[0_0_12px_2px_rgb(139_92_246/0.8)]" transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }} />}
                  </Link>
                  {item.href === '/categories' && categories.length > 0 && <CategoryPanel categories={categories} />}
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="flex items-center justify-end">
          <IconButton label="Search" onClick={() => show('search')}><Search className="size-5" aria-hidden /></IconButton>
          <Link href="/wishlist" aria-label={`Wishlist, ${wishlist?.productIds.length ?? 0} saved`} title="Wishlist" className="relative hidden size-11 place-items-center rounded-full text-fg/85 transition-colors hover:bg-primary/16 hover:text-fg sm:grid">
            <Heart className="size-5" aria-hidden />
            <Count n={wishlist?.productIds.length ?? 0} />
          </Link>
          <AccountMenu />
          <IconButton label={`Cart, ${plural(cart?.itemCount ?? 0, 'item')}`} onClick={() => show('cart')} className="-mr-2">
            <ShoppingBag className="size-5" aria-hidden />
            <Count n={cart?.itemCount ?? 0} />
          </IconButton>
        </div>
      </div>
      <MobileMenu categories={categories} />
    </header>
  );
}
