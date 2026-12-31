'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, CreditCard, Heart, House, LogOut, MapPin, Package, ShieldCheck, Truck, User } from 'lucide-react';
import { cn } from '@/lib/cn';
import { isActive } from '@/lib/nav';
import { useNotifications } from '@/lib/queries';
import { useSignOut } from '@/lib/session';
import { off } from '../ui/button';

const ITEMS = [
  { label: 'Overview', href: '/account', icon: House },
  { label: 'Orders', href: '/account/orders', icon: Package },
  { label: 'Tracking', href: '/account/tracking', icon: Truck },
  { label: 'Wishlist', href: '/wishlist', icon: Heart },
  { label: 'Addresses', href: '/account/addresses', icon: MapPin },
  { label: 'Payment', href: '/account/payments', icon: CreditCard },
  { label: 'Notifications', href: '/account/notifications', icon: Bell },
  { label: 'Profile', href: '/account/profile', icon: User },
  { label: 'Security', href: '/account/security', icon: ShieldCheck },
];

/** A column on wide screens and a row that scrolls sideways on phones. */
export function AccountNav() {
  const path = usePathname();
  const signOut = useSignOut();
  const unread = useNotifications().data?.unread ?? 0;
  const here = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    here.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [path]);
  const item = 'flex shrink-0 items-center gap-3 rounded-full px-4 py-2.5 text-[0.95rem] font-semibold whitespace-nowrap transition-colors lg:rounded-md';
  return (
    <nav aria-label="Account" className="bleed no-scrollbar flex gap-1 overflow-x-auto lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
      {ITEMS.map(({ label, href, icon: Icon }) => {
        const active = href === '/account' ? path === href : isActive(href, path);
        return (
          <Link key={href} ref={active ? here : undefined} href={href} aria-current={active ? 'page' : undefined} className={cn(item, active ? 'bg-primary/20 text-fg' : 'text-muted hover:bg-primary/10 hover:text-fg')}>
            <Icon className={cn('size-4.5', active && 'text-neon')} aria-hidden />{label}
            {href.endsWith('notifications') && unread > 0 && <span className="nums rounded-full bg-fill px-2 py-0.5 text-xs text-white lg:ml-auto">{unread}<span className="sr-only"> unread</span></span>}
          </Link>
        );
      })}
      <button type="button" onClick={() => signOut.mutate()} {...off(signOut.isPending)} className={cn(item, 'text-muted hover:bg-primary/10 hover:text-fg')}><LogOut className="size-4.5" aria-hidden />Sign out</button>
    </nav>
  );
}
