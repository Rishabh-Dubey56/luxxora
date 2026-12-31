import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { BRAND, type CategoryDto } from '@luxora/shared-types';
import { Reveal } from '@/components/motion/reveal';
import { LightWaves } from '@/components/three/light-waves';
import { ButtonLink } from '@/components/ui/button';
import { serverApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'About', description: BRAND.description };

const PROMISES = [
  { title: 'See it from every side', text: 'Turn a product in your browser before it is on your desk. Every piece has a 3D view, so you know its shape and finish, not only its best angle.', image: '/products/vertiq-air-14-graphite-stage.webp', href: '/shop', link: 'Browse the shop' },
  { title: 'A price that stays put', text: 'GST is in the price from the start. Delivery shows before you pay, and the total you see on the last step is the total you are charged.', image: '/products/noctelle-meridian-silver-stage.webp', href: '/shipping', link: 'Delivery costs' },
  { title: 'Seven days to be sure', text: 'Live with it for a week. If it is not right, send it back or swap it from your account. A courier picks it up.', image: '/products/lumeo-halo-lamp-black-stage.webp', href: '/returns', link: 'How returns work' },
];

export default async function AboutPage() {
  const categories = await serverApi<CategoryDto[]>('/categories');
  return (
    <>
      <section className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-1 mask-[linear-gradient(black_60%,transparent)]"><LightWaves power={0.9} lift={-0.05} /></div>
        <div className="container-x flex min-h-[78dvh] flex-col justify-end pt-[calc(var(--header-h)+4rem)] pb-20">
          <h1 className="max-w-4xl text-display">{BRAND.phrase}</h1>
          <p className="mt-7 max-w-xl text-lg leading-relaxed text-fg/80 md:text-xl">{BRAND.name} brings together the things you use every day, chosen for how they look, how they sound and how they feel in the hand.</p>
        </div>
      </section>
      <div className="container-x space-y-24 pt-12 md:space-y-36">
        {PROMISES.map((p, i) => (
          <Reveal key={p.title}>
            <section className={`grid items-center gap-10 md:grid-cols-2 md:gap-20 ${i % 2 ? 'md:[&>:first-child]:order-2' : ''}`}>
              <div className="relative aspect-square overflow-hidden rounded-xl border border-line bg-card"><Image src={p.image} alt="" fill sizes="(min-width: 768px) 42vw, 92vw" className="object-cover" /></div>
              <div>
                <h2 className="text-title">{p.title}</h2>
                <p className="mt-5 max-w-md text-lg leading-relaxed text-muted">{p.text}</p>
                <Link href={p.href} className="group mt-7 inline-flex items-center gap-2 font-semibold text-neon">{p.link}<ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden /></Link>
              </div>
            </section>
          </Reveal>
        ))}
        <Reveal>
          <section className="border-t border-line pt-16 text-center">
            <h2 className="mx-auto max-w-2xl text-title">Find your corner of the store</h2>
            <ul className="mx-auto mt-9 flex max-w-3xl flex-wrap justify-center gap-3">
              {categories.map((c) => <li key={c.id}><Link href={`/category/${c.slug}`} className="block rounded-full border border-line px-5 py-2.5 font-medium transition-colors hover:border-neon hover:bg-primary/12">{c.name}</Link></li>)}
            </ul>
            <ButtonLink href="/shop" size="lg" className="mt-10">Shop everything</ButtonLink>
          </section>
        </Reveal>
      </div>
    </>
  );
}
