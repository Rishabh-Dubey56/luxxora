import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

// Read the shop's address when asked, not while building, so one build can serve any address.
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/account', '/checkout', '/cart', '/wishlist', '/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/orders/', '/newsletter/', '/api/'] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
