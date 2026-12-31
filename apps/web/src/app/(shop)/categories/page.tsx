import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { BRAND, type CategoryDto } from '@luxora/shared-types';
import { Page, PageHead } from '@/components/layout/page-head';
import { plural } from '@/lib/format';
import { serverApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Categories', description: `Browse every ${BRAND.name} collection, from headphones to home accessories.`, alternates: { canonical: '/categories' } };

export default async function CategoriesPage() {
  const categories = await serverApi<CategoryDto[]>('/categories');
  return (
    <Page>
      <PageHead title="Categories" crumbs={[{ name: 'Categories' }]}>Eight collections. Start anywhere.</PageHead>
      <ul className="border-t border-line">
        {categories.map((c, i) => (
          <li key={c.id} className="group/row grid items-center gap-x-8 gap-y-2 border-b border-line py-6 md:grid-cols-[13rem_1fr_minmax(0,20rem)] md:py-4">
            <Link href={`/category/${c.slug}`} tabIndex={-1} aria-hidden className="plinth relative h-44 max-md:order-last md:h-40">
              {c.imageUrl && <Image src={c.imageUrl} alt="" fill priority={i < 3} sizes="208px" className="object-contain p-2 pb-6 transition-transform duration-500 ease-out group-hover/row:-translate-y-1.5" />}
            </Link>
            <div>
              <h2 className="text-title"><Link href={`/category/${c.slug}`} className="transition-colors hover:text-neon">{c.name}</Link></h2>
              <p className="mt-2 max-w-md text-muted">{c.description}</p>
            </div>
            <ul className="flex flex-wrap gap-2 md:justify-end">
              {c.children.map((k) => <li key={k.id}><Link href={`/category/${k.slug}`} className="block rounded-full border border-line px-4 py-2 text-sm font-medium transition-colors hover:border-line-strong hover:bg-primary/14">{k.name}</Link></li>)}
              <li className="nums self-center px-2 text-sm text-muted">{plural(c.productCount, 'piece')}</li>
            </ul>
          </li>
        ))}
      </ul>
    </Page>
  );
}
