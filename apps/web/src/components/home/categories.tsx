import Image from 'next/image';
import Link from 'next/link';
import type { CategoryDto, HomeSectionDto } from '@luxora/shared-types';
import { plural } from '@/lib/format';
import { Reveal } from '../motion/reveal';
import { Section, SectionHead } from './section';

function CategoryTile({ category: c, sizes = '(min-width: 1024px) 12rem, 40vw' }: { category: CategoryDto; sizes?: string }) {
  return (
    <Link href={`/category/${c.slug}`} className="group block text-center">
      <div className="plinth relative aspect-square">
        {c.imageUrl && <Image src={c.imageUrl} alt="" fill sizes={sizes} className="object-contain px-[12%] pt-[6%] pb-[14%] transition-transform duration-500 ease-out group-hover:-translate-y-2 group-hover:scale-105" />}
      </div>
      <h3 className="mt-3 font-display text-[1.02rem] leading-tight tracking-tight">{c.name}</h3>
      <p className="nums mt-1 text-sm text-muted">{plural(c.productCount, 'piece')}</p>
    </Link>
  );
}

/** Eight small stages in a row, like a shelf in a shop window. */
export function CategoryShelf({ section: s }: { section: HomeSectionDto }) {
  return (
    <Section label={s.title}>
      <SectionHead title={s.title} subtitle={s.subtitle} href="/categories" more="All categories" />
      <Reveal>
        <ul className="no-scrollbar bleed flex snap-x gap-4 overflow-x-auto md:mx-0 md:grid md:grid-cols-4 md:gap-x-6 md:gap-y-12 md:overflow-visible md:px-0 xl:grid-cols-8 xl:gap-x-4">
          {s.categories!.map((c) => <li key={c.id} className="w-36 shrink-0 snap-start md:w-auto"><CategoryTile category={c} /></li>)}
        </ul>
      </Reveal>
    </Section>
  );
}
