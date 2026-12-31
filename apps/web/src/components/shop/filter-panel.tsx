'use client';

import { useState, type ReactNode } from 'react';
import type { Facets } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import type { Filters } from '@/lib/filters';
import { rupees } from '@/lib/format';
import { Stars } from '../ui/bits';
import { Checkbox } from '../ui/form';

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="border-t border-line py-5">
      <legend className="float-left mb-3.5 w-full font-display text-[1.02rem] font-semibold">{title}</legend>
      <div className="clear-both">{children}</div>
    </fieldset>
  );
}

function Choices({ options, chosen, onChange }: { options: { name: string; slug: string; count: number }[]; chosen: string[]; onChange: (next: string[]) => void }) {
  const [all, setAll] = useState(false);
  // What is already ticked stays visible even when it is far down the list.
  const shown = all ? options : options.filter((o, i) => i < 7 || chosen.includes(o.slug));
  return (
    <>
      <div className="space-y-3">
        {shown.map((o) => (
          <Checkbox key={o.slug} checked={chosen.includes(o.slug)} onChange={(e) => onChange(e.target.checked ? [...chosen, o.slug] : chosen.filter((s) => s !== o.slug))}>
            {o.name} <span className="nums text-muted">({o.count})</span>
          </Checkbox>
        ))}
      </div>
      {options.length > shown.length && <button type="button" onClick={() => setAll(true)} className="mt-3 text-sm font-semibold text-neon hover:underline">Show all {options.length}</button>}
    </>
  );
}

const Pill = ({ name, label, checked, onChange, children }: { name: string; label: string; checked: boolean; onChange: () => void; children: ReactNode }) => (
  <label className={cn('inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-neon', checked ? 'border-neon bg-primary/22 text-fg' : 'border-line text-fg/75 hover:border-line-strong')}>
    <input type="radio" name={name} aria-label={label} className="sr-only" checked={checked} onChange={onChange} onClick={() => checked && onChange()} />
    {children}
  </label>
);

/** Two handles on one track. The page reloads its results when a handle is let go. */
function PriceRange({ bounds, value, onChange }: { bounds: { min: number; max: number }; value: [number | undefined, number | undefined]; onChange: (min?: number, max?: number) => void }) {
  const min = Math.floor(bounds.min / 100) * 100;
  const max = Math.max(min + 100, Math.ceil(bounds.max / 100) * 100);
  const start = value[0] ?? min;
  const end = value[1] ?? max;
  const [low, setLow] = useState(start);
  const [high, setHigh] = useState(end);
  const [given, setGiven] = useState([start, end]);
  // The filters changed somewhere else, for example with "Clear all". The handles follow.
  if (given[0] !== start || given[1] !== end) {
    setGiven([start, end]);
    setLow(start);
    setHigh(end);
  }
  // A square scale gives cheap things, where most of the choice is, more room on the track.
  const toStep = (v: number) => Math.round(Math.sqrt((Math.min(Math.max(v, min), max) - min) / (max - min)) * 100);
  const toPrice = (s: number) => Math.round((min + (s / 100) ** 2 * (max - min)) / 100) * 100;
  const commit = () => onChange(low <= min ? undefined : low, high >= max ? undefined : high);
  const thumb = 'pointer-events-none absolute inset-x-0 top-0 h-6 w-full appearance-none bg-transparent [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-neon [&::-moz-range-thumb]:bg-bg [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:size-5.5 [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-neon [&::-webkit-slider-thumb]:bg-bg [&::-webkit-slider-thumb]:shadow-[0_0_14px_rgb(139_92_246/0.7)]';
  const keys = { onPointerUp: commit, onKeyUp: commit };
  return (
    <div>
      <p className="nums mb-3 flex justify-between text-sm font-semibold"><span>{rupees(low)}</span><span>{rupees(high)}</span></p>
      <div className="relative h-6">
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/12" />
        <div className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-primary" style={{ left: `${toStep(low)}%`, right: `${100 - toStep(high)}%` }} />
        <input type="range" min={0} max={100} aria-label="Lowest price" aria-valuetext={rupees(low)} value={toStep(low)} onChange={(e) => setLow(Math.min(toPrice(+e.target.value), high - 100))} className={thumb} {...keys} />
        <input type="range" min={0} max={100} aria-label="Highest price" aria-valuetext={rupees(high)} value={toStep(high)} onChange={(e) => setHigh(Math.max(toPrice(+e.target.value), low + 100))} className={thumb} {...keys} />
      </div>
    </div>
  );
}

export function FilterPanel({ facets, filters: f, onChange, hideCategories }: { facets: Facets; filters: Filters; onChange: (patch: Partial<Filters>) => void; hideCategories?: boolean }) {
  return (
    <div className="[&>fieldset:first-child]:border-t-0 [&>fieldset:first-child]:pt-0">
      {!hideCategories && facets.categories.length > 0 && <Group title="Category"><Choices options={facets.categories} chosen={f.category} onChange={(category) => onChange({ category })} /></Group>}
      {facets.brands.length > 0 && <Group title="Brand"><Choices options={facets.brands} chosen={f.brand} onChange={(brand) => onChange({ brand })} /></Group>}
      {facets.price.max > facets.price.min && <Group title="Price"><PriceRange bounds={facets.price} value={[f.minPrice, f.maxPrice]} onChange={(minPrice, maxPrice) => (minPrice !== f.minPrice || maxPrice !== f.maxPrice) && onChange({ minPrice, maxPrice })} /></Group>}
      <Group title="Rating">
        <div className="flex flex-wrap gap-2">
          {[4, 3].map((n) => <Pill key={n} name="rating" label={`${n} stars and up`} checked={f.rating === n} onChange={() => onChange({ rating: f.rating === n ? undefined : n })}><Stars value={n} className="text-sm" />and up</Pill>)}
        </div>
      </Group>
      <Group title="Discount">
        <div className="flex flex-wrap gap-2">
          {[10, 20, 30].map((n) => <Pill key={n} name="discount" label={`${n} percent off or more`} checked={f.discount === n} onChange={() => onChange({ discount: f.discount === n ? undefined : n })}>{n}% or more</Pill>)}
        </div>
      </Group>
      <Group title="Availability"><Checkbox checked={!!f.inStock} onChange={(e) => onChange({ inStock: e.target.checked || undefined })}>In stock only</Checkbox></Group>
    </div>
  );
}
