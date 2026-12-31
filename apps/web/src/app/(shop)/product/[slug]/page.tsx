import type { Metadata } from 'next';
import { cache, Suspense } from 'react';
import type { ProductCard as Card, ProductDetail } from '@luxora/shared-types';
import { Section } from '@/components/home/section';
import { JsonLd } from '@/components/json-ld';
import { Page } from '@/components/layout/page-head';
import { ProductCard } from '@/components/product/product-card';
import { ProductMain } from '@/components/product/product-main';
import { RecentlyViewed } from '@/components/product/recently-viewed';
import { Reviews, type ReviewPage } from '@/components/product/reviews';
import { ProductDetails } from '@/components/product/specs';
import { Breadcrumbs, Skeleton } from '@/components/ui/bits';
import { Rail } from '@/components/ui/rail';
import { serverApi, serverApiOr404 } from '@/lib/server-api';
import { SITE_URL } from '@/lib/site';

const load = cache((slug: string) => serverApiOr404<ProductDetail>(`/products/${encodeURIComponent(slug)}`));

export async function generateMetadata({ params }: PageProps<'/product/[slug]'>): Promise<Metadata> {
  const p = await load((await params).slug);
  const description = p.seoDescription ?? `${p.tagline} ${p.description}`.slice(0, 160);
  return { title: p.seoTitle ?? p.name, description, alternates: { canonical: `/product/${p.slug}` }, openGraph: { title: p.name, description, images: [p.images.find((i) => !i.isCutout)?.url ?? p.image?.url ?? '/brand/og.jpg'] } };
}

function structuredData(p: ProductDetail) {
  const url = `${SITE_URL}/product/${p.slug}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Product', name: p.name, description: p.description, url, sku: p.variants[0]?.sku, brand: { '@type': 'Brand', name: p.brand.name }, image: [...new Set(p.images.map((i) => new URL(i.url, SITE_URL).href))],
        ...(p.ratingCount > 0 && { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.ratingAvg, reviewCount: p.ratingCount } }),
        offers: p.variants.map((v) => ({ '@type': 'Offer', url, sku: v.sku, priceCurrency: 'INR', price: v.price, availability: `https://schema.org/${v.available ? 'InStock' : 'OutOfStock'}`, ...(v.saleEndsAt && { priceValidUntil: v.saleEndsAt.slice(0, 10) }) })),
      },
      { '@type': 'BreadcrumbList', itemListElement: [...p.breadcrumbs.map((c) => ({ name: c.name, item: `${SITE_URL}/category/${c.slug}` })), { name: p.name, item: url }].map((x, i) => ({ '@type': 'ListItem', position: i + 1, ...x })) },
    ],
  };
}

async function ReviewSection({ product: p }: { product: ProductDetail }) {
  return <Reviews slug={p.slug} name={p.name} initial={await serverApi<ReviewPage>(`/products/${p.slug}/reviews`)} />;
}

async function Related({ slug }: { slug: string }) {
  const products = await serverApi<Card[]>(`/products/${slug}/related`);
  if (!products.length) return null;
  return <Section label="You may also like"><Rail title="You may also like">{products.map((r) => <ProductCard key={r.id} product={r} />)}</Rail></Section>;
}

export default async function ProductPage({ params }: PageProps<'/product/[slug]'>) {
  const p = await load((await params).slug);
  return (
    <>
      <JsonLd data={structuredData(p)} />
      <Page>
        <div className="mb-7"><Breadcrumbs items={[{ name: 'Home', href: '/' }, ...p.breadcrumbs.map((c) => ({ name: c.name, href: `/category/${c.slug}` })), { name: p.name }]} /></div>
        <ProductMain key={p.id} product={p} />
        <div className="mt-20 border-t border-line pt-16 md:mt-28 md:pt-20"><ProductDetails product={p} /></div>
        <div className="mt-20 border-t border-line pt-16 md:pt-20">
          <Suspense fallback={<div className="grid gap-12 lg:grid-cols-[20rem_1fr] lg:gap-20"><Skeleton className="h-64" /><div className="space-y-6"><Skeleton className="h-32" /><Skeleton className="h-32" /></div></div>}><ReviewSection product={p} /></Suspense>
        </div>
      </Page>
      <div className="mt-12"><Suspense><Related slug={p.slug} /></Suspense><RecentlyViewed current={p.id} /></div>
    </>
  );
}
