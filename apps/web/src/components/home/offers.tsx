import Image from 'next/image';
import Link from 'next/link';
import type { HomeSectionDto, ProductCard as Product } from '@luxora/shared-types';
import { Reveal } from '../motion/reveal';
import { Countdown } from '../product/countdown';
import { Price } from '../ui/bits';
import { ButtonLink } from '../ui/button';
import { Section, SectionHead } from './section';

function Offer({ product: p }: { product: Product }) {
  return (
    <Link href={`/product/${p.slug}`} className="group flex items-center gap-5 rounded-lg border border-line bg-bg/60 p-4 transition-colors hover:border-line-strong sm:p-5">
      <span className="plinth relative size-24 shrink-0 sm:size-28">{p.image && <Image src={p.image.url} alt="" fill sizes="112px" className="object-contain p-1 pb-3 transition-transform duration-500 group-hover:-translate-y-1" />}</span>
      <span className="min-w-0 flex-1">
        <span className="block leading-snug font-semibold">{p.name}</span>
        <Price price={p.price} compareAt={p.compareAtPrice} className="mt-1.5" />
        {p.saleEndsAt && <span className="mt-2 block text-sm text-muted">Ends in <Countdown until={p.saleEndsAt} compact className="font-semibold text-lilac" /></span>}
      </span>
      <span className="nums shrink-0 self-start rounded-full bg-fill px-2.5 py-1 text-xs font-bold">{p.discountPct}% off</span>
    </Link>
  );
}

/** Real sale windows: the clock and the price come from the same dates in the database. */
export function LimitedOffers({ section: s }: { section: HomeSectionDto }) {
  return (
    <Section label={s.title}>
      <div className="relative overflow-hidden rounded-xl border border-line bg-surface">
        <div className="absolute inset-0 bg-[radial-gradient(70%_120%_at_0%_0%,rgb(124_58_237/0.38),transparent_65%)]" aria-hidden />
        <div className="relative grid gap-10 p-6 md:p-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
          <Reveal className="flex flex-col justify-center">
            <h2 className="text-title">{s.title.split(' ').map((word, i) => <span key={i} className="inline-block whitespace-pre">{word} </span>)}</h2>
            <p className="mt-4 max-w-sm text-lg text-fg/75">{s.subtitle}</p>
            {s.endsAt && <Countdown until={s.endsAt} className="mt-8" />}
            <ButtonLink href="/shop?sort=discount&discount=1" className="mt-8 self-start">Shop the offers</ButtonLink>
          </Reveal>
          <Reveal delay={0.1}>
            <ul className="grid gap-3.5">{s.products!.map((p) => <li key={p.id}><Offer product={p} /></li>)}</ul>
          </Reveal>
        </div>
      </div>
    </Section>
  );
}

/** The size of the saving is the design: the number sits behind the product. */
export function Deals({ section: s }: { section: HomeSectionDto }) {
  return (
    <Section label={s.title}>
      <SectionHead title={s.title} subtitle={s.subtitle} href="/shop?sort=discount&discount=10" more="All deals" />
      <ul className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
        {s.products!.map((p, i) => (
          <li key={p.id}>
            <Reveal delay={(i % 4) * 0.06} className="h-full">
              <Link href={`/product/${p.slug}`} className="group relative flex h-full flex-col overflow-hidden rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line-strong sm:p-5">
                <span className="relative block aspect-square">
                  <span className="nums absolute inset-x-0 top-1 text-center font-display text-[clamp(3.6rem,9vw,7rem)] leading-none font-bold tracking-[-0.06em] text-primary/35 transition-colors duration-500 group-hover:text-primary/60">{p.discountPct}<span className="text-[0.5em]">%</span></span>
                  {p.image && <Image src={p.image.url} alt="" fill sizes="(min-width: 1024px) 18rem, 45vw" className="object-contain pt-[22%] transition-transform duration-500 ease-out group-hover:-translate-y-1.5" />}
                </span>
                <span className="mt-4 line-clamp-2 leading-snug font-semibold"><span className="sr-only">{p.discountPct}% off </span>{p.name}</span>
                <Price price={p.price} compareAt={p.compareAtPrice} className="mt-auto pt-2" />
              </Link>
            </Reveal>
          </li>
        ))}
      </ul>
    </Section>
  );
}
