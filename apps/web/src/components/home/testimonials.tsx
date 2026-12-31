import Link from 'next/link';
import type { HomeSectionDto } from '@luxora/shared-types';
import { Reveal } from '../motion/reveal';
import { Stars } from '../ui/bits';
import { Section, SectionHead } from './section';

/** Approved reviews that staff picked out. Nothing here is written by hand. */
export function Testimonials({ section: s }: { section: HomeSectionDto }) {
  return (
    <Section label={s.title}>
      <SectionHead title={s.title} subtitle={s.subtitle} />
      <ul className="gap-5 md:columns-2 lg:columns-3">
        {s.testimonials!.map((t, i) => (
          <li key={t.id} className="mb-5 break-inside-avoid">
            <Reveal delay={(i % 3) * 0.07}>
              <figure className="rounded-lg border border-line bg-surface p-6">
                <Stars value={t.rating} className="text-base" />
                <blockquote className="mt-4">
                  <p className="font-display text-xl leading-snug tracking-tight">{t.title}</p>
                  <p className="mt-3 leading-relaxed text-fg/75">{t.body}</p>
                </blockquote>
                <figcaption className="mt-5 text-sm text-muted">
                  <span className="font-semibold text-fg">{t.author}</span> on{' '}
                  <Link href={`/product/${t.product.slug}`} className="text-neon underline underline-offset-2">{t.product.name}</Link>
                </figcaption>
              </figure>
            </Reveal>
          </li>
        ))}
      </ul>
    </Section>
  );
}
