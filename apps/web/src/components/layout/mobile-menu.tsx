'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { Heart, Package, User } from 'lucide-react';
import type { CategoryDto } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { isActive, MAIN_NAV } from '@/lib/nav';
import { useMe } from '@/lib/queries';
import { useUi } from '@/lib/ui-store';
import { Logo } from '../brand/logo';
import { Sheet } from '../ui/dialog';

export function MobileMenu({ categories }: { categories: CategoryDto[] }) {
  const path = usePathname();
  const { user } = useMe();
  const open = useUi((s) => s.menuOpen);
  const show = useUi((s) => s.show);
  const close = () => show(null);
  const quick = [
    { label: user ? 'My account' : 'Sign in', href: user ? '/account' : '/login', Icon: User },
    { label: 'Wishlist', href: '/wishlist', Icon: Heart },
    { label: 'Orders', href: '/account/orders', Icon: Package },
  ];
  return (
    <Sheet open={open} onClose={close} side="left" title="Menu" hideTitle>
      <div className="flex min-h-full flex-col px-5 pb-8">
        <Link href="/" onClick={close} className="self-start py-3"><Logo className="h-15" /></Link>
        <nav aria-label="Mobile" className="mt-3">
          <ul>
            {MAIN_NAV.map((item, i) => (
              <motion.li key={item.href} initial={{ opacity: 0, x: -18 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.08 + i * 0.045, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
                <Link href={item.href} onClick={close} aria-current={isActive(item.href, path) ? 'page' : undefined} className={cn('block py-2.5 font-display text-[1.7rem] tracking-tight', isActive(item.href, path) ? 'text-neon' : 'text-fg')}>{item.label}</Link>
              </motion.li>
            ))}
          </ul>
        </nav>
        <div className="mt-6 border-t border-line pt-5">
          <h3 className="text-sm text-muted">Shop by category</h3>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-[0.95rem]">
            {categories.map((c) => <li key={c.id}><Link href={`/category/${c.slug}`} onClick={close} className="text-fg/85 hover:text-fg">{c.name}</Link></li>)}
          </ul>
        </div>
        <ul className="mt-auto grid grid-cols-3 gap-2 pt-8">
          {quick.map(({ label, href, Icon }) => (
            <li key={href}>
              <Link href={href} onClick={close} className="flex flex-col items-center gap-2 rounded-md border border-line bg-card py-3.5 text-sm text-fg/85">
                <Icon className="size-5 text-neon" aria-hidden />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
