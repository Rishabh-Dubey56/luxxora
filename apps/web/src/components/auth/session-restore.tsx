'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LoaderCircle } from 'lucide-react';
import { refreshSession } from '@/lib/api';
import { enter } from '@/lib/session';

/**
 * Shown for a moment when a private page is opened with an expired access cookie. Only the browser can use
 * the refresh cookie, so it renews the session here and asks the server for the page again.
 */
export function SessionRestore() {
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    let live = true;
    void refreshSession().then((ok) => {
      if (!live) return;
      if (ok) router.refresh();
      else enter(`/login?next=${encodeURIComponent(path + location.search)}`);
    });
    return () => {
      live = false;
    };
  }, [router, path]);
  return <div role="status" className="grid min-h-[60dvh] place-items-center"><LoaderCircle className="size-8 animate-spin text-neon" aria-hidden /><span className="sr-only">Opening your session</span></div>;
}
