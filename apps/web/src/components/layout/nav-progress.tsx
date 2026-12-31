'use client';

import { useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/** A thin line of light along the top while the next page is on its way. */
export function NavProgress() {
  const path = usePathname();
  const query = useSearchParams();
  const here = `${path}?${query}`;
  /** The address that was showing when a link was pressed. The line is done once it changes. */
  const [from, setFrom] = useState<string>();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented && !(e.target as Element).closest?.('a')) return;
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element).closest?.('a');
      if (!link || link.target || link.hasAttribute('download') || link.origin !== location.origin) return;
      if (link.pathname === location.pathname && link.search === location.search) return;
      setFrom(here);
    };
    addEventListener('click', onClick);
    return () => removeEventListener('click', onClick);
  }, [here]);

  const arrived = from !== undefined && from !== here;
  useEffect(() => {
    if (!arrived) return;
    const timer = setTimeout(() => setFrom(undefined), 350);
    return () => clearTimeout(timer);
  }, [arrived]);

  if (from === undefined) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-(--z-toast) h-0.5">
      <div className={`h-full bg-neon shadow-[0_0_14px_2px_rgb(168_85_247)] ${arrived ? 'w-full opacity-0 transition-opacity duration-300' : 'animate-[creep_9s_var(--ease-out)_forwards]'}`} />
    </div>
  );
}
