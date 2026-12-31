import Link from 'next/link';
import type { HomeSectionDto } from '@luxora/shared-types';
import { plural } from '@/lib/format';
import { Reveal } from '../motion/reveal';
import { Section, SectionHead } from './section';

export function Brands({ section: s }: { section: HomeSectionDto }) {
  return (
    <Section label={s.title}>
      <SectionHead title={s.title} subtitle={s.subtitle} />
      <Reveal>
        <ul className="grid border-t border-line md:grid-cols-2 md:gap-x-16">
          {s.brands!.map((b) => (
            <li key={b.id} className="border-b border-line">
              <Link href={`/shop?brand=${b.slug}`} className="group flex items-baseline justify-between gap-6 py-5">
                <span className="font-display text-[clamp(1.9rem,4vw,3.1rem)] leading-none font-semibold tracking-[-0.04em] text-fg/55 transition-[color,translate] duration-300 group-hover:translate-x-2 group-hover:text-fg group-focus-visible:text-fg">{b.name}</span>
                <span className="max-w-60 text-right text-sm text-muted transition-colors group-hover:text-fg/80 max-sm:hidden">{b.description}</span>
                <span className="nums shrink-0 text-sm text-muted sm:hidden">{plural(b.productCount, 'piece')}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Reveal>
    </Section>
  );
}
