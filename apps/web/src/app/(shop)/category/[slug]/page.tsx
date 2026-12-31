import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { cache } from 'react';
import type { CategoryDetail } from '@luxora/shared-types';
import { JsonLd } from '@/components/json-ld';
import { Page, PageHead } from '@/components/layout/page-head';
import { fetchListing, Listing } from '@/components/shop/listing';
import { readFilters } from '@/lib/filters';
import { serverApiOr404 } from '@/lib/server-api';
import { SITE_URL } from '@/lib/site';

const load = cache((slug: string) => serverApiOr404<CategoryDetail>(`/categories/${encodeURIComponent(slug)}`));

export async function generateMetadata({ params }: PageProps<'/category/[slug]'>): Promise<Metadata> {
  const c = await load((await params).slug);
  return { title: c.seoTitle ?? c.name, description: c.seoDescription ?? c.description, alternates: { canonical: `/category/${c.slug}` }, ...(c.imageUrl && { openGraph: { images: [c.imageUrl] } }) };
}

export default async function CategoryPage({ params, searchParams }: PageProps<'/category/[slug]'>) {
  const [c, filters] = [await load((await params).slug), readFilters(await searchParams)];
  const data = await fetchListing(filters, { category: [c.slug] });
  const crumbs = [{ name: 'Categories', href: '/categories' }, ...(c.parent ? [{ name: c.parent.name, href: `/category/${c.parent.slug}` }] : []), { name: c.name }];
  return (
    <Page>
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, ...('href' in x && { item: `${SITE_URL}${x.href}` }) })) }} />
      <PageHead title={c.name} crumbs={crumbs} aside={c.imageUrl && <div className="plinth relative -my-10 hidden size-44 md:block"><Image src={c.imageUrl} alt="" fill sizes="176px" priority className="object-contain p-3 pb-6" /></div>}>{c.description}</PageHead>
      {c.children.length > 0 && (
        <nav aria-label={`Within ${c.name}`} className="no-scrollbar bleed mb-9 flex gap-2.5 overflow-x-auto">
          {c.children.map((k) => <Link key={k.id} href={`/category/${k.slug}`} className="nums shrink-0 rounded-full border border-line bg-surface px-5 py-2.5 font-medium transition-colors hover:border-line-strong hover:bg-raised">{k.name} <span className="text-muted">{k.productCount}</span></Link>)}
        </nav>
      )}
      <Listing data={data} filters={filters} path={`/category/${c.slug}`} hideCategories />
    </Page>
  );
}
