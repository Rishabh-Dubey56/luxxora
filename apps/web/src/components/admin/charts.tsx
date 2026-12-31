'use client';

import { useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** A clean ceiling for the axis: 1, 2 or 5 times a power of ten, split in four. */
function ceiling(max: number): number {
  if (max <= 0) return 4;
  const step = max / 4;
  const power = 10 ** Math.floor(Math.log10(step));
  const nice = [1, 2, 2.5, 5, 10].find((n) => n * power >= step)! * power;
  return Math.max(nice, 1) * 4;
}

interface Series<T> {
  data: T[];
  x: (d: T) => string;
  y: (d: T) => number;
  /** The full value for the tooltip and table, and the short one for the axis. */
  format: (n: number) => string;
  tick: (n: number) => string;
  name: string;
}

const W = 1000;

/**
 * One measure over time, as a line of light or as columns. The pointer or the arrow keys pick a day, and the
 * same numbers sit in a table for anyone who prefers one.
 */
export function TimeChart<T>({ data, x, y, format, tick, name, kind = 'line', height = 220, dim }: Series<T> & { kind?: 'line' | 'bars'; height?: number; dim?: boolean }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const top = ceiling(Math.max(...data.map(y), 0));
  const band = W / data.length;
  const px = (i: number) => (i + 0.5) * band;
  const py = (v: number) => height - (v / top) * height;
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(y(d)).toFixed(1)}`).join('');
  const barWidth = Math.min(24, band * 0.62);
  const ticks = [0, 1, 2, 3, 4].map((i) => (top / 4) * i);
  const every = Math.ceil(data.length / 6);
  const pick = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    setAt(Math.max(0, Math.min(data.length - 1, Math.floor(((e.clientX - r.left) / r.width) * data.length))));
  };
  const onKey = (e: KeyboardEvent) => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!move) return;
    e.preventDefault();
    setAt((v) => Math.max(0, Math.min(data.length - 1, (v ?? (move > 0 ? -1 : data.length)) + move)));
  };
  const point = at === null ? null : data[at]!;
  return (
    <figure aria-label={name} className={cn('transition-opacity', dim && 'opacity-55')}>
      <div className="flex">
        <div aria-hidden className="nums relative w-13 shrink-0 text-right text-xs text-muted" style={{ height }}>
          {ticks.map((t) => <span key={t} className="absolute right-3 -translate-y-1/2" style={{ top: py(t) }}>{tick(t)}</span>)}
        </div>
        <div ref={box} tabIndex={0} role="slider" aria-label={`${name}, day by day`} aria-valuemin={1} aria-valuemax={data.length} aria-valuenow={(at ?? data.length - 1) + 1} aria-valuetext={`${x(data[at ?? data.length - 1]!)}: ${format(y(data[at ?? data.length - 1]!))}`} className="relative min-w-0 flex-1 touch-pan-y" style={{ height }} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)} onKeyDown={onKey} onBlur={() => setAt(null)}>
          <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
            <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8b5cf6" stopOpacity="0.22" /><stop offset="1" stopColor="#8b5cf6" stopOpacity="0" /></linearGradient></defs>
            {ticks.map((t) => <line key={t} x1="0" x2={W} y1={py(t)} y2={py(t)} stroke={t ? 'rgb(255 255 255 / 0.06)' : 'rgb(255 255 255 / 0.16)'} vectorEffect="non-scaling-stroke" />)}
            {kind === 'line' && (
              <>
                <path d={`${line}L${px(data.length - 1)},${height}L${px(0)},${height}Z`} fill={`url(#${id})`} />
                <path d={line} fill="none" stroke="#8b5cf6" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </>
            )}
          </svg>
          {kind === 'bars' && data.map((d, i) => y(d) > 0 && <span key={i} aria-hidden className={cn('absolute bottom-0 -translate-x-1/2 rounded-t-[4px] transition-colors', at === i ? 'bg-neon' : 'bg-primary')} style={{ left: `${(px(i) / W) * 100}%`, height: `${(y(d) / top) * 100}%`, width: `min(${(barWidth / W) * 100}%, 24px)`, minWidth: 2 }} />)}
          {point && at !== null && (
            <>
              <span aria-hidden className="absolute inset-y-0 w-px bg-line-strong" style={{ left: `${(px(at) / W) * 100}%` }} />
              {kind === 'line' && <span aria-hidden className="absolute size-3 -translate-1/2 rounded-full border-2 border-surface bg-neon shadow-[0_0_14px_rgb(192_132_252)]" style={{ left: `${(px(at) / W) * 100}%`, top: py(y(point)) }} />}
              <div aria-hidden className="pointer-events-none absolute -top-2 z-1 -translate-y-full rounded-md border border-line-strong bg-raised px-3 py-2 whitespace-nowrap shadow-soft" style={at < data.length / 2 ? { left: `${(px(at) / W) * 100}%` } : { right: `${100 - (px(at) / W) * 100}%` }}>
                <span className="nums block font-semibold">{format(y(point))}</span><span className="block text-xs text-muted">{x(point)}</span>
              </div>
            </>
          )}
        </div>
      </div>
      <div aria-hidden className="relative ml-13 h-6 text-xs text-muted">
        {data.map((d, i) => {
          const last = i === data.length - 1;
          if (!last && (i % every || data.length - 1 - i < every * 0.7)) return null;
          // Phones have room for every other date.
          return <span key={i} className={cn('nums absolute top-2 whitespace-nowrap', last ? 'right-0' : i === 0 ? 'left-0' : '-translate-x-1/2', !last && (i / every) % 2 === 1 && 'max-sm:hidden', !last && data.length - 1 - i < every * 1.7 && 'max-sm:hidden')} style={last || i === 0 ? undefined : { left: `${(px(i) / W) * 100}%` }}>{x(d)}</span>;
        })}
      </div>
      <TableTwin caption={name}><tbody>{data.map((d, i) => <tr key={i} className="border-b border-line"><th scope="row" className="py-1.5 font-normal text-muted">{x(d)}</th><td className="nums py-1.5 text-right">{format(y(d))}</td></tr>)}</tbody></TableTwin>
    </figure>
  );
}

const TableTwin = ({ caption, children }: { caption: string; children: ReactNode }) => (
  <details className="mt-3 text-sm">
    <summary className="inline-block list-none text-muted underline-offset-4 hover:text-fg hover:underline [&::-webkit-details-marker]:hidden">Show as a table</summary>
    <div className="mt-3 max-h-64 overflow-y-auto"><table className="w-full text-left"><caption className="sr-only">{caption}</caption>{children}</table></div>
  </details>
);

/** Ranked amounts on one baseline. Every row carries its own figure, so nothing hides behind a pointer. */
export function RankedBars({ rows, format, label }: { rows: { key: string; name: ReactNode; value: number; lead?: ReactNode; note?: ReactNode }[]; format: (n: number) => string; label: string }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul aria-label={label} className="space-y-4">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center gap-4">
          {r.lead}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-4 text-[0.94rem]"><span className="truncate">{r.name}</span><span className="nums shrink-0 font-semibold">{format(r.value)}{r.note && <span className="ml-2 font-normal text-muted">{r.note}</span>}</span></div>
            <div aria-hidden className="mt-1.5 h-1.5"><div className="h-full min-w-1 rounded-r-[4px] bg-primary" style={{ width: `${(r.value / max) * 100}%` }} /></div>
          </div>
        </li>
      ))}
    </ul>
  );
}
