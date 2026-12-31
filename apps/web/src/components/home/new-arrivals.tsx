import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { HomeSectionDto, ProductCard as Product } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { Reveal } from '../motion/reveal';
import { ProductCard } from '../product/product-card';
import { Price } from '../ui/bits';
import { Section, SectionHead } from './section';

function Lead({ product: p }: { product: Product }) {
  return (
    <Link href={`/product/${p.slug}`} className="group plinth relative flex h-full min-h-[24rem] flex-col justify-between overflow-hidden rounded-xl border border-line bg-surface p-6 transition-colors duration-300 hover:border-line-strong md:p-8">
      <span className="relative z-10 block max-w-[22rem]">
        <span className="block text-muted">{p.brand.name}</span>
        <span className="mt-1 block font-display text-heading font-semibold">{p.name}</span>
        <span className="mt-2 block text-fg/75">{p.tagline}</span>
      </span>
      {p.image && <Image src={p.image.url} alt="" fill sizes="(min-width: 1280px) 42rem, 100vw" className="object-contain px-[7%] pt-[30%] pb-[9%] transition-transform duration-700 ease-out group-hover:-translate-y-2 group-hover:scale-[1.03] xl:pt-[18%]" />}
      <Price price={p.price} compareAt={p.compareAtPrice} from={p.priceVaries} className="relative z-10 text-lg" />
    </Link>
  );
}

const FILL = ['xl:col-span-4', 'xl:col-span-3', 'xl:col-span-2', 'xl:col-span-1'];

/** One piece gets the big stage, the rest gather around it, and the last tile leads on. */
export function NewArrivals({ section: s }: { section: HomeSectionDto }) {
  const [lead, ...rest] = s.products!;
  return (
    <Section label={s.title}>
      <SectionHead title={s.title} subtitle={s.subtitle} href="/new-arrivals" />
      <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-5 xl:grid-cols-4">
        <Reveal className="col-span-2 xl:row-span-2"><Lead product={lead!} /></Reveal>
        {rest.map((p, i) => <Reveal key={p.id} delay={(i % 4) * 0.06} className="flex min-w-0 [&>*]:flex-1"><ProductCard product={p} /></Reveal>)}
        <Reveal className={cn(rest.length % 2 ? 'col-span-1' : 'col-span-2', FILL[Math.max(0, rest.length - 4) % 4])}>
          <Link href="/new-arrivals" className="group flex h-full min-h-44 flex-col justify-end rounded-lg border border-line bg-[radial-gradient(120%_90%_at_100%_0%,rgb(124_58_237/0.4),transparent_70%)] p-5 transition-colors hover:border-line-strong">
            <span className="font-display text-xl font-semibold tracking-tight">Everything new</span>
            <span className="mt-3 grid size-11 place-items-center rounded-full bg-fill transition-transform group-hover:translate-x-1"><ArrowRight className="size-5" aria-hidden /></span>
          </Link>
        </Reveal>
      </div>
    </Section>
  );
}
