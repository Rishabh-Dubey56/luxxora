import type { HomeSectionDto } from '@luxora/shared-types';
import { ProductCard } from '../product/product-card';
import { Rail } from '../ui/rail';
import { BestSellers } from './best-sellers';
import { Brands } from './brands';
import { CategoryShelf } from './categories';
import { NewArrivals } from './new-arrivals';
import { Newsletter } from './newsletter';
import { Deals, LimitedOffers } from './offers';
import { Section } from './section';
import { Spotlight } from './spotlight';
import { Testimonials } from './testimonials';

/** Staff choose which sections show, in which order and with which products. The API leaves empty ones out. */
export function HomeSection({ section: s }: { section: HomeSectionDto }) {
  switch (s.type) {
    case 'CATEGORIES':
      return <CategoryShelf section={s} />;
    case 'SPOTLIGHT':
      return <Spotlight section={s} />;
    case 'TRENDING':
      return (
        <Section label={s.title}>
          <Rail title={s.title} subtitle={s.subtitle} href="/shop?sort=popular">{s.products!.map((p) => <ProductCard key={p.id} product={p} />)}</Rail>
        </Section>
      );
    case 'NEW_ARRIVALS':
      return <NewArrivals section={s} />;
    case 'BEST_SELLERS':
      return <BestSellers section={s} />;
    case 'LIMITED_OFFERS':
      return <LimitedOffers section={s} />;
    case 'EXCLUSIVE_DEALS':
      return <Deals section={s} />;
    case 'BRANDS':
      return <Brands section={s} />;
    case 'TESTIMONIALS':
      return <Testimonials section={s} />;
    case 'NEWSLETTER':
      return <Newsletter section={s} />;
  }
}
