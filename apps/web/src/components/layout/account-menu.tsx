'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, LayoutDashboard, LogOut, Package, User } from 'lucide-react';
import { initials } from '@/lib/format';
import { useMe, useNotifications } from '@/lib/queries';
import { useSignOut } from '@/lib/session';
import { off } from '../ui/button';

/** Guests get a plain link to sign in. Members get a menu that also works from the keyboard. */
export function AccountMenu() {
  const { user } = useMe();
  const path = usePathname();
  // The menu belongs to the page it was opened on, so going somewhere else closes it.
  const [openOn, setOpenOn] = useState<string>();
  const open = openOn === path;
  const toggle = () => setOpenOn(open ? undefined : path);
  const box = useRef<HTMLDivElement>(null);
  const signOut = useSignOut();
  const unread = useNotifications(!!user).data?.unread ?? 0;

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => box.current?.contains(e.target as Node) || setOpenOn(undefined);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpenOn(undefined);
      box.current?.querySelector('button')?.focus();
    };
    addEventListener('pointerdown', outside);
    addEventListener('keydown', escape);
    return () => {
      removeEventListener('pointerdown', outside);
      removeEventListener('keydown', escape);
    };
  }, [open]);

  if (!user)
    return (
      <Link href="/login" aria-label="Account" title="Sign in" className="grid size-11 place-items-center rounded-full text-fg/85 transition-colors hover:bg-primary/16 hover:text-fg">
        <User className="size-5" aria-hidden />
      </Link>
    );

  const item = 'flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-[0.94rem] text-fg/85 hover:bg-primary/16 hover:text-fg';
  return (
    <div ref={box} className="relative">
      <button type="button" aria-expanded={open} onClick={toggle} className="relative grid size-11 place-items-center rounded-full hover:bg-primary/16">
        <span className="sr-only">{`Account of ${user.name}${unread ? `, ${unread} unread notifications` : ''}`}</span>
        <span aria-hidden className="grid size-8 place-items-center rounded-full border border-line-strong bg-raised text-xs font-bold text-lilac">{initials(user.name)}</span>
        {unread > 0 && <span className="absolute top-1 right-1 size-2.5 rounded-full border-2 border-bg bg-neon" />}
      </button>
      {open && (
        <div className="absolute top-full right-0 mt-2 w-64 rounded-lg border border-line bg-surface p-2 shadow-soft">
          <p className="border-b border-line px-3 pt-1.5 pb-3">
            <span className="block truncate font-semibold">{user.name}</span>
            <span className="block truncate text-sm text-muted">{user.email}</span>
          </p>
          <div className="pt-2">
            {user.permissions.length > 0 && <Link href="/admin" className={item}><LayoutDashboard className="size-4.5 text-neon" aria-hidden />Admin</Link>}
            <Link href="/account" className={item}><User className="size-4.5 text-neon" aria-hidden />My account</Link>
            <Link href="/account/orders" className={item}><Package className="size-4.5 text-neon" aria-hidden />Orders</Link>
            <Link href="/account/notifications" className={item}><Bell className="size-4.5 text-neon" aria-hidden />Notifications{unread > 0 && <span className="nums ml-auto text-sm text-neon">{unread}</span>}</Link>
            <button type="button" className={item} onClick={() => signOut.mutate()} {...off(signOut.isPending)}><LogOut className="size-4.5 text-neon" aria-hidden />Sign out</button>
          </div>
        </div>
      )}
    </div>
  );
}
