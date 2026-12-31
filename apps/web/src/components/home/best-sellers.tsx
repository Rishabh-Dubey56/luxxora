'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import type { HomeSectionDto } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { Reveal } from '../motion/reveal';
import { Price, Rating } from '../ui/bits';
import { Section, SectionHead } from './section';

/** A chart you can browse: pointing at a rank puts that product on the stage beside the list. */
export function BestSellers({ section: s }: { section: HomeSectionDto }) {
  const products = s.products!;
  const [index, setIndex] = useState(0);
  return (
    <Section label={s.title}>
      <SectionHead title={s.title} subtitle={s.subtitle} href="/shop?sort=popular" />
      <div className="grid gap-10 lg:grid-cols-[1fr_1.15fr] lg:gap-16 [&>*]:min-w-0">
        <Reveal className="hidden lg:block">
          <div className="sticky top-28"><div className="plinth aspect-square rounded-xl border border-line bg-surface" aria-hidden>
            {products.map((p, i) => p.image && <Image key={p.id} src={p.image.url} alt="" fill sizes="36rem" className={cn('object-contain p-[11%] pb-[15%] transition-[opacity,translate,scale] duration-500 ease-out', i === index ? 'opacity-100' : 'translate-y-4 scale-95 opacity-0')} />)}
          </div></div>
        </Reveal>
        <Reveal>
          <ol className="border-t border-line">
            {products.map((p, i) => (
              <li key={p.id} className="border-b border-line">
                <Link href={`/product/${p.slug}`} onPointerEnter={() => setIndex(i)} onFocus={() => setIndex(i)} className="group flex items-center gap-4 py-4 sm:gap-6">
                  <span className={cn('w-9 shrink-0 font-display text-4xl leading-none font-semibold tracking-tighter transition-colors duration-300 sm:w-16 sm:text-5xl', i === index ? 'text-neon' : 'text-neon lg:text-white/20')}>{i + 1}</span>
                  <span className="relative size-16 shrink-0 lg:hidden">{p.image && <Image src={p.image.url} alt="" fill sizes="64px" className="object-contain" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-display text-lg leading-tight font-semibold tracking-tight sm:text-xl">{p.name}</span>
                    <span className="mt-0.5 flex items-center gap-3 text-sm text-muted">{p.brand.name}<Rating value={p.ratingAvg} count={p.ratingCount} /></span>
                  </span>
                  <Price price={p.price} from={p.priceVaries} className="shrink-0 justify-end text-right max-sm:max-w-20" />
                </Link>
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </Section>
  );
}
