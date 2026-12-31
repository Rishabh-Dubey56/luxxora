'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut, Menu, ShieldAlert, Store } from 'lucide-react';
import { ROLE_DEFINITIONS, type Me, type PermissionKey } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { useSignOut } from '@/lib/session';
import { Logo } from '../brand/logo';
import { IconButton, off } from '../ui/button';
import { Sheet } from '../ui/dialog';
import { allowedLinks } from './nav';

const Staff = createContext<Me | null>(null);
/** Hides controls a role cannot use. This is a courtesy; the API is what refuses the request. */
export const useCan = () => {
  const user = useContext(Staff);
  return (permission: PermissionKey) => !!user?.permissions.includes(permission);
};
export const useStaff = () => useContext(Staff)!;

function Nav({ user }: { user: Me }) {
  const path = usePathname();
  const signOut = useSignOut();
  const row = 'flex items-center gap-3 rounded-md px-3 py-2 text-[0.94rem] font-medium transition-colors';
  return (
    <>
      <nav aria-label="Admin" className="no-scrollbar flex-1 space-y-6 overflow-y-auto px-3 pb-6">
        {allowedLinks(user.permissions).map((g) => (
          <div key={g.group || 'top'}>
            {g.group && <h2 className="mb-1.5 px-3 font-sans text-xs font-semibold text-muted">{g.group}</h2>}
            <ul className="space-y-0.5">
              {g.items.map(({ label, href, icon: Icon }) => {
                const active = href === '/admin' ? path === href : path === href || path.startsWith(`${href}/`);
                return (
                  <li key={href}>
                    <Link href={href} aria-current={active ? 'page' : undefined} className={cn(row, 'relative', active ? 'bg-primary/18 text-fg before:absolute before:inset-y-2 before:-left-3 before:w-0.5 before:rounded-full before:bg-neon before:shadow-[0_0_12px_rgb(192_132_252)]' : 'text-muted hover:bg-primary/10 hover:text-fg')}>
                      <Icon className={cn('size-4.5', active && 'text-neon')} aria-hidden />{label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-line p-3">
        <p className="px-3 pt-1 pb-3"><span className="block truncate text-sm font-semibold">{user.name}</span><span className="block truncate text-sm text-muted">{user.roles.filter((r) => r !== 'CUSTOMER').map((r) => ROLE_DEFINITIONS[r].name).join(', ')}</span></p>
        <Link href="/" className={cn(row, 'text-muted hover:bg-primary/10 hover:text-fg')}><Store className="size-4.5" aria-hidden />Open the shop</Link>
        <button type="button" onClick={() => signOut.mutate()} {...off(signOut.isPending)} className={cn(row, 'w-full text-muted hover:bg-primary/10 hover:text-fg')}><LogOut className="size-4.5" aria-hidden />Sign out</button>
      </div>
    </>
  );
}

export function AdminShell({ user, children }: { user: Me; children: ReactNode }) {
  const path = usePathname();
  // The menu belongs to the page it was opened on, so going somewhere else closes it.
  const [openOn, setOpenOn] = useState<string>();
  const open = openOn === path;
  const setOpen = (next: boolean) => setOpenOn(next ? path : undefined);
  const home = allowedLinks(user.permissions)[0]?.items[0]?.href ?? '/admin';
  return (
    <Staff value={user}>
      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface lg:flex">
          <Link href={home} className="block px-5 pt-5 pb-6"><Logo className="h-14" priority /></Link>
          <Nav user={user} />
        </aside>
        <div className="min-w-0">
          <header className="glass sticky top-0 z-(--z-header) flex h-16 items-center justify-between border-x-0 border-t-0 px-4 lg:hidden">
            <Link href={home}><Logo className="h-11" priority /></Link>
            <IconButton label="Open menu" onClick={() => setOpen(true)}><Menu className="size-5.5" aria-hidden /></IconButton>
          </header>
          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[88rem] px-[clamp(1rem,3vw,2.5rem)] py-7 outline-none lg:py-9">
            {!user.mfaEnabled && (
              <p className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-warn/35 bg-warn/8 px-4 py-3 text-sm">
                <ShieldAlert className="size-5 shrink-0 text-warn" aria-hidden /><span className="flex-1">Your staff account has no second sign-in step yet. Turn it on to protect the store.</span><Link href="/account/security" className="font-semibold text-neon hover:underline">Turn it on</Link>
              </p>
            )}
            {children}
          </main>
        </div>
        <Sheet open={open} onClose={() => setOpen(false)} title="Menu" side="left"><div className="flex h-full flex-col"><Nav user={user} /></div></Sheet>
      </div>
    </Staff>
  );
}
