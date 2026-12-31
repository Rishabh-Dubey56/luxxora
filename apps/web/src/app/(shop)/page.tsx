import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { BRAND, type HomeContent } from '@luxora/shared-types';
import { Hero } from '@/components/hero/hero';
import { HomeSection } from '@/components/home/sections';
import { JsonLd } from '@/components/json-ld';
import { serverApi } from '@/lib/server-api';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = { alternates: { canonical: '/' } };

export default async function HomePage() {
  const { hero, sections } = await serverApi<HomeContent>('/content/home');
  // The opening scene is for people who arrive here, once per visit, and not for moving around the shop.
  const intro = !(await cookies()).has('lx_intro') && (await headers()).get('sec-fetch-dest') === 'document';
  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            { '@type': 'Organization', '@id': `${SITE_URL}/#org`, name: BRAND.name, url: SITE_URL, logo: `${SITE_URL}/brand/icon-512.png` },
            { '@type': 'WebSite', url: SITE_URL, name: BRAND.name, publisher: { '@id': `${SITE_URL}/#org` }, potentialAction: { '@type': 'SearchAction', target: `${SITE_URL}/shop?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
          ],
        }}
      />
      {hero.length > 0 ? <Hero banners={hero} intro={intro} /> : <h1 className="container-x pt-40 pb-10 text-display">{BRAND.phrase}</h1>}
      {sections.map((s) => <HomeSection key={s.id} section={s} />)}
    </>
  );
}
