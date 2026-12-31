import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { CircleAlert } from 'lucide-react';
import { BRAND, type HomeContent } from '@luxora/shared-types';
import { Hero } from '@/components/hero/hero';
import { HomeSection } from '@/components/home/sections';
import { JsonLd } from '@/components/json-ld';
import { EmptyState } from '@/components/ui/bits';
import { ButtonLink } from '@/components/ui/button';
import { serverApi } from '@/lib/server-api';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = { alternates: { canonical: '/' } };

export default async function HomePage() {
  let content: HomeContent | null = null;
  try {
    content = await serverApi<HomeContent>('/content/home');
  } catch {
    // serverApi already logged the real failure for runtime diagnostics; render an honest fallback instead of crashing.
  }
  const hero = content?.hero ?? [];
  const sections = content?.sections ?? [];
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
      {content === null ? (
        <section className="container-x pt-36 pb-20">
          <p className="font-display text-sm font-medium tracking-[0.42em] text-lilac/90 uppercase">{BRAND.tagline}</p>
          <h1 className="mt-5 text-display">{BRAND.phrase}</h1>
          <EmptyState
            icon={CircleAlert}
            title="Store catalogue is temporarily unavailable"
            className="mt-10 border-t border-line pt-14 pb-4"
            action={<><ButtonLink href="/">Try again</ButtonLink><ButtonLink href="/support" variant="outline">Support</ButtonLink></>}
          >
            We could not reach the {BRAND.name} service right now. Please try again in a moment.
          </EmptyState>
        </section>
      ) : (
        <>
          {hero.length > 0 ? <Hero banners={hero} intro={intro} /> : <h1 className="container-x pt-40 pb-10 text-display">{BRAND.phrase}</h1>}
          {sections.map((s) => <HomeSection key={s.id} section={s} />)}
        </>
      )}
    </>
  );
}
