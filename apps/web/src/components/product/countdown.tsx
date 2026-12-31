'use client';

import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/cn';

const parts = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [
    { unit: 'days', n: Math.floor(s / 86_400) },
    { unit: 'hrs', n: Math.floor((s % 86_400) / 3600) },
    { unit: 'min', n: Math.floor((s % 3600) / 60) },
    { unit: 'sec', n: s % 60 },
  ];
};

const everySecond = (tick: () => void) => {
  const timer = setInterval(tick, 1000);
  return () => clearInterval(timer);
};
const second = () => Math.floor(Date.now() / 1000) * 1000;

/** Counts down to the end of an offer the API prices by the same clock. Empty until the browser knows the time. */
export function Countdown({ until, className, compact }: { until: string; className?: string; compact?: boolean }) {
  const now = useSyncExternalStore(everySecond, second, () => null);
  const left = now === null ? null : new Date(until).getTime() - now;
  if (left !== null && left <= 0) return <span className={className}>Offer ended</span>;
  const cells = parts(left ?? 0);
  if (compact) return <span role="timer" className={cn('nums', left === null && 'invisible', className)}>{cells.map((c) => String(c.n).padStart(2, '0')).join(' : ')}</span>;
  return (
    <div role="timer" aria-label={left === null ? undefined : `Ends in ${cells.map((c) => `${c.n} ${c.unit}`).join(' ')}`} className={cn('nums flex gap-2', left === null && 'invisible', className)}>
      {cells.map((c) => (
        <div key={c.unit} aria-hidden className="min-w-15 rounded-md border border-line bg-bg/70 px-2.5 py-2 text-center">
          <span className="block font-display text-2xl leading-none font-semibold">{String(c.n).padStart(2, '0')}</span>
          <span className="mt-1 block text-xs text-muted">{c.unit}</span>
        </div>
      ))}
    </div>
  );
}
