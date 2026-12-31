import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { BannerDto, HomeSectionDto } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { Reveal } from '../motion/reveal';
import { Section } from './section';

function Panel({ banner: b, wide }: { banner: BannerDto; wide: boolean }) {
  const image = b.imageUrl ?? b.product?.image?.url;
  return (
    <Link href={b.ctaHref} className="group relative flex min-h-[26rem] flex-col justify-end overflow-hidden rounded-xl border border-line bg-[#0c0817] transition-colors duration-300 hover:border-line-strong md:min-h-[33rem]">
      {image && (
        <Image src={image} alt={b.product?.name ?? ''} fill sizes={wide ? '(min-width: 768px) 58vw, 100vw' : '(min-width: 768px) 42vw, 100vw'} className="object-cover object-[50%_38%] transition-transform duration-700 ease-out group-hover:scale-[1.04]" />
      )}
      <span className="absolute inset-0 bg-linear-to-t from-[#080711] via-[#080711]/55 to-transparent" aria-hidden />
      <span className="relative flex items-end justify-between gap-6 p-6 md:p-9">
        <span>
          <span className="block font-display text-heading font-semibold">{b.title}</span>
          <span className="mt-2 block max-w-sm text-pretty text-fg/75">{b.subtitle}</span>
          <span className="mt-4 block font-semibold text-neon">{b.ctaLabel}</span>
        </span>
        <span className="grid size-12 shrink-0 place-items-center rounded-full border border-line-strong transition-colors duration-300 group-hover:bg-fill"><ArrowUpRight className="size-5" aria-hidden /></span>
      </span>
    </Link>
  );
}

export function Spotlight({ section: s }: { section: HomeSectionDto }) {
  const banners = s.banners!;
  return (
    <Section label={s.title}>
      <h2 className="sr-only">{s.title}</h2>
      <div className={cn('grid gap-5', banners.length > 1 && 'md:grid-cols-[1.35fr_1fr]')}>
        {banners.map((b, i) => <Reveal key={b.id} delay={(i % 2) * 0.1} className={cn('grid', i % 4 === 2 && 'md:order-1')}><Panel banner={b} wide={i % 2 === 0} /></Reveal>)}
      </div>
    </Section>
  );
}
