import type { MetadataRoute } from 'next';
import { serverApi } from '@/lib/server-api';
import { SITE_URL } from '@/lib/site';

const PAGES = ['', '/shop', '/new-arrivals', '/categories', '/about', '/support', '/shipping', '/returns', '/privacy', '/terms'];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { products, categories } = await serverApi<Record<'products' | 'categories', { slug: string; updatedAt: string }[]>>('/products/sitemap');
  return [
    ...PAGES.map((p) => ({ url: `${SITE_URL}${p || '/'}` })),
    ...categories.map((c) => ({ url: `${SITE_URL}/category/${c.slug}`, lastModified: c.updatedAt })),
    ...products.map((p) => ({ url: `${SITE_URL}/product/${p.slug}`, lastModified: p.updatedAt })),
  ];
}
