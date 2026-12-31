import { Check } from 'lucide-react';
import type { ProductDetail, SpecDto } from '@luxora/shared-types';
import { specIcon } from './spec-icon';

export function ProductDetails({ product: p }: { product: ProductDetail }) {
  const groups = [...Map.groupBy(p.specs, (s: SpecDto) => s.group)];
  return (
    <div className="grid gap-14 lg:grid-cols-[1fr_1.15fr] lg:gap-20">
      <section aria-labelledby="about-product">
        <h2 id="about-product" className="text-heading">About this product</h2>
        <div className="prose mt-5 max-w-prose text-[1.05rem]">{p.description.split(/\n{2,}/).map((text) => <p key={text}>{text}</p>)}</div>
        {p.highlights.length > 0 && (
          <ul className="mt-8 space-y-3.5">
            {p.highlights.map((h) => <li key={h} className="flex items-start gap-3"><span className="mt-0.5 grid size-5.5 shrink-0 place-items-center rounded-full bg-fill/40 text-lilac"><Check className="size-3.5" strokeWidth={3} aria-hidden /></span>{h}</li>)}
          </ul>
        )}
      </section>
      {groups.length > 0 && (
        <section aria-labelledby="specifications">
          <h2 id="specifications" className="text-heading">Specifications</h2>
          <div className="mt-5 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {groups.map(([group, specs]) => {
              const Icon = specIcon(specs[0]!);
              return (
                <div key={group}>
                  <h3 className="flex items-center gap-2.5 border-b border-line pb-3 text-[1.05rem]"><Icon className="size-4.5 text-neon" aria-hidden />{group}</h3>
                  <dl>
                    {specs.map((s) => <div key={s.label} className="py-2.5"><dt className="text-sm text-muted">{s.label}</dt><dd className="font-medium">{s.value}</dd></div>)}
                  </dl>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
