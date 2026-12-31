'use client';

import { useCallback, useSyncExternalStore } from 'react';

/** Whether a media query matches now, and after every change. False on the server, where the style sheet decides alone. */
export function useMedia(query: string): boolean {
  const follow = useCallback(
    (changed: () => void) => {
      const list = matchMedia(query);
      list.addEventListener('change', changed);
      return () => list.removeEventListener('change', changed);
    },
    [query],
  );
  return useSyncExternalStore(follow, () => matchMedia(query).matches, () => false);
}
