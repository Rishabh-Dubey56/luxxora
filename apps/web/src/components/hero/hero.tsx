'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { motion, useMotionValueEvent, useScroll, useTransform } from 'framer-motion';
import { ArrowDown, ArrowRight, Pause, Play } from 'lucide-react';
import type { BannerDto } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { rupees } from '@/lib/format';
import { use3d } from '@/lib/use-3d';
import { useMedia } from '@/lib/use-media';
import { specIcon } from '../product/spec-icon';
import { LightWaves } from '../three/light-waves';
import { ButtonLink } from '../ui/button';
import { Intro, introPlayed } from './intro';

const HeroScene = dynamic(() => import('./hero-scene'), { ssr: false });

/** The same conditions as the variants `stage` and `beside` in globals.css, which describes the layouts. */
const STAGE = '(min-width: 48rem) and (min-height: 35rem) and (min-aspect-ratio: 6/5)';
const BESIDE = '(min-width: 40rem) and (max-height: 34.99rem)';

/** Best side of each model that ships with the store, in degrees. Uploaded models start slightly turned. */
const ANGLES: Record<string, number> = { 'auralis-aura-one': -32, 'voltara-vision-one': 34, 'chronova-s2': 34 };

/** Entrances start --lead later. The style sheet sets it on [data-lead] where the opening scene is shown. */
const enter = (ms: number, name = 'rise 0.9s') => ({ animation: `${name} cubic-bezier(0.16,1,0.3,1) both`, animationDelay: `calc(var(--lead, 0ms) + ${ms}ms)` });

/**
 * The headline arrives letter by letter, as in the reference film. Scripts whose letters join keep whole
 * words together. Screen readers get the text in one piece.
 */
function Headline({ text }: { text: string }) {
  const units = /[^\p{Script=Latin}\p{Script=Common}]/u.test(text) ? text.split(/(?<=\s)/) : [...text];
  const step = Math.min(30, 700 / units.length);
  return (
    <h1 aria-label={text} className="mt-5 text-display low:mt-3">
      <span aria-hidden>{units.map((unit, i) => <span key={i} style={enter(100 + i * step, 'type 0.5s')}>{unit}</span>)}</span>
    </h1>
  );
}

/** The first headline and picture wait for the opening scene. The ones a visitor picks later do not. */
const useLead = (intro: boolean) => useState(intro)[0] || undefined;

function Still({ src, alt, priority, intro }: { src: string; alt: string; priority: boolean; intro: boolean }) {
  return <Image src={src} alt={alt} data-lead={useLead(intro)} fill priority={priority} sizes="(min-aspect-ratio: 8/7) 100vh, 62vh" quality={88} style={enter(150, 'rise 1.1s')} />;
}

function Copy({ banner: b, intro }: { banner: BannerDto; intro: boolean }) {
  return (
    <div data-lead={useLead(intro)} className="max-w-[36rem]">
      {b.eyebrow && <p style={enter(40)} className="font-display text-sm font-medium tracking-[0.42em] text-lilac/90 uppercase">{b.eyebrow}</p>}
      <Headline text={b.title} />
      {b.subtitle && <p style={enter(420)} className="mt-6 max-w-md text-lg leading-relaxed text-fg/75 low:mt-4 low:text-base">{b.subtitle}</p>}
      <div style={enter(540)} className="mt-9 flex flex-wrap gap-3.5 low:mt-6">
        <ButtonLink href={b.ctaHref} size="lg">{b.ctaLabel}</ButtonLink>
        {b.secondaryLabel && b.secondaryHref && <ButtonLink href={b.secondaryHref} size="lg" variant="outline">{b.secondaryLabel}</ButtonLink>}
      </div>
    </div>
  );
}

/** Six facts about the product, on glass, as it turns to its side. */
function Details({ product: p }: { product: NonNullable<BannerDto['product']> }) {
  return (
    <div className="w-full max-w-[40rem]">
      <h2 className="text-title low:text-heading">{p.name}</h2>
      <p className="mt-4 max-w-md text-lg text-fg/75 low:mt-2 low:text-base">{p.highlights[0] ?? p.tagline}</p>
      <dl className="mt-8 grid grid-cols-2 gap-3 low:mt-5 sm:grid-cols-3">
        {p.specs.slice(0, 6).map((s) => {
          const Icon = specIcon(s);
          return (
            <div key={s.label} className="glass rounded-lg p-4 low:p-3.5">
              <dt className="text-sm text-muted">
                <span className="mb-3 grid size-10 place-items-center low:mb-2 low:size-9 rounded-full bg-fill/35 text-lilac shadow-[0_0_18px_rgb(139_92_246/0.45)]"><Icon className="size-4.5" aria-hidden /></span>
                {s.label}
              </dt>
              <dd className="mt-0.5 leading-snug font-semibold">{s.value}</dd>
            </div>
          );
        })}
      </dl>
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 low:mt-5">
        <ButtonLink href={`/product/${p.slug}`} size="lg">See it in detail<ArrowRight className="size-4.5" aria-hidden /></ButtonLink>
        <span className="nums text-xl font-semibold">{rupees(p.price)}</span>
      </div>
    </div>
  );
}

export function Hero({ banners, intro }: { banners: BannerDto[]; intro: boolean }) {
  const [scene, setScene] = useState<'words' | 'arriving' | 'done'>(() => (intro && !introPlayed() ? 'words' : 'done'));
  const [index, setIndex] = useState(0);
  const banner = banners[index]!;
  const wrap = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const { on, possible, toggle } = use3d();
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);
  const [near, setNear] = useState(true);
  const pinned = useMedia(STAGE);
  const beside = useMedia(BESIDE);
  const live = on && !slow && !beside;

  const models = useMemo(
    () => banners.flatMap((b) => (b.product?.modelUrl ? [{ id: b.id, url: b.product.modelUrl, angle: ((ANGLES[b.product.slug] ?? -25) * Math.PI) / 180 }] : [])),
    [banners],
  );
  const modelIndex = Math.max(0, models.findIndex((m) => m.id === banner.id));

  const { scrollYProgress } = useScroll({ target: wrap, offset: ['start start', 'end end'] });
  useMotionValueEvent(scrollYProgress, 'change', (v) => void (progress.current = v));
  const copyOpacity = useTransform(scrollYProgress, [0, 0.22, 0.36], [1, 1, 0]);
  const copyY = useTransform(scrollYProgress, [0, 0.36], [0, -90]);
  // The still picture does what the live product does: it changes sides to make room for the details.
  const stillOpacity = useTransform(scrollYProgress, [0, 0.22, 0.36, 0.52, 0.74], [1, 1, 0, 0, 1]);
  const stillX = useTransform(scrollYProgress, (v) => (v < 0.44 ? '0vw' : '-45vw'));
  const factsOpacity = useTransform(scrollYProgress, [0.52, 0.74], [0, 1]);
  const factsY = useTransform(scrollYProgress, [0.52, 0.8], [80, 0]);
  const copyEvents = useTransform(copyOpacity, (v) => (v > 0.4 ? 'auto' : 'none'));
  const factsEvents = useTransform(factsOpacity, (v) => (v > 0.4 ? 'auto' : 'none'));

  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => setNear(entry!.isIntersecting));
    if (wrap.current) seen.observe(wrap.current);
    return () => seen.disconnect();
  }, []);
  const onLeave = useCallback(() => setScene('arriving'), []);
  const onDone = useCallback((skipped: boolean) => {
    if (skipped) for (const a of wrap.current?.getAnimations({ subtree: true }) ?? []) if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
    setScene('done');
  }, []);
  const onTooSlow = useCallback(() => setSlow(true), []);

  /** Tabbing into the second panel brings it into view, as scrolling would. */
  const reveal = () => {
    if (!wrap.current || !pinned || scrollYProgress.get() > 0.7) return;
    scrollTo({ top: wrap.current.offsetTop + wrap.current.offsetHeight - innerHeight });
  };
  const still = banner.imageUrl ?? banner.product?.image?.url;

  return (
    <section ref={wrap} aria-label="Featured" className="relative stage:h-[230svh]">
      {scene !== 'done' && <Intro onLeave={onLeave} onDone={onDone} />}
      <div className="relative overflow-hidden stage:sticky stage:top-0 stage:h-svh">
        <LightWaves className="top-[8%] opacity-80 flow:h-[90svh]" lift={0.05} power={scene === 'words' ? 2.4 : 1} />
        <div className="absolute inset-0 bg-[radial-gradient(60%_70%_at_74%_55%,rgb(76_29_149/0.34),transparent_70%)]" aria-hidden />

        {/* Still picture: first paint for everyone, and all there is on small machines or without WebGL. It has the
            place and the size of the same things in the live scene, which appears over it before it steps aside.
            A live product that is ready during the opening scene makes an entrance of its own and needs no cover. */}
        <motion.div style={{ opacity: stillOpacity, x: stillX }} className="relative h-[calc(42svh+6rem)] flow:transform-none! flow:opacity-100! beside:absolute beside:inset-x-0 beside:top-0 beside:h-svh stage:absolute stage:inset-0 stage:h-auto">
          <div className={cn('absolute top-[-5%] left-1/2 aspect-square h-[110%] -translate-x-1/2 transition-opacity beside:top-0 beside:left-[74%] beside:h-full stage:top-[-8%] stage:left-[71.5%]', !ready ? 'duration-300' : scene === 'words' ? 'opacity-0 duration-0' : 'opacity-0 delay-700 duration-700')}>
            {still && <Still key={still} src={still} alt={banner.product?.name ?? ''} priority={index === 0} intro={scene !== 'done'} />}
          </div>
        </motion.div>
        {live && models.length > 0 && (
          <div className={cn('absolute inset-x-0 top-0 h-[calc(42svh+6rem)] transition-opacity duration-1000 stage:h-full', ready && scene !== 'words' ? 'opacity-100' : 'opacity-0')} aria-hidden>
            <HeroScene models={models} index={modelIndex} scroll={progress} centred={!pinned} active={near} hold={scene === 'words'} onReady={setReady} onTooSlow={onTooSlow} />
          </div>
        )}

        <div className="container-x relative stage:absolute stage:inset-0 stage:mx-auto">
          <motion.div style={{ opacity: copyOpacity, y: copyY, pointerEvents: copyEvents }} className="pb-10 flow:pointer-events-auto! flow:transform-none! flow:opacity-100! beside:flex beside:min-h-svh beside:w-[56%] beside:items-center beside:pt-18 beside:pb-6 stage:absolute stage:inset-y-0 stage:flex stage:items-center stage:pt-14 stage:pb-24">
            <Copy key={banner.id} banner={banner} intro={scene !== 'done'} />
          </motion.div>
          {banner.product && (
            <motion.div style={{ opacity: factsOpacity, y: factsY, pointerEvents: factsEvents }} onFocus={reveal} className="py-10 flow:pointer-events-auto! flow:transform-none! flow:opacity-100! stage:absolute stage:inset-y-0 stage:right-[clamp(1rem,4vw,3rem)] stage:flex stage:w-[48%] stage:items-center stage:justify-end stage:pt-20 stage:pb-16 stage:low:pt-18 stage:low:pb-6">
              <Details product={banner.product} />
            </motion.div>
          )}
        </div>

        <div className="container-x relative flex items-end justify-between gap-6 pb-8 stage:absolute stage:inset-x-0 stage:bottom-0">
          {banners.length > 1 && (
            <div role="group" aria-label="Featured products" className="flex gap-2.5">
              {banners.map((b, i) => (
                <button key={b.id} type="button" aria-pressed={i === index} aria-label={b.product?.name ?? b.title} title={b.product?.name ?? b.title} onClick={() => setIndex(i)} className={cn('plinth relative h-16 w-18 overflow-hidden rounded-md border transition-colors', i === index ? 'border-neon bg-raised/80' : 'border-line bg-bg/75 hover:border-line-strong')}>
                  {b.product?.image && <Image src={b.product.image.url} alt="" fill sizes="72px" className="object-contain p-1.5 pb-2.5" />}
                </button>
              ))}
            </div>
          )}
          <div className="ml-auto flex items-center gap-3 text-sm text-muted">
            {possible && !slow && !beside && (
              <button type="button" onClick={toggle} className="glass flex h-10 items-center gap-2 rounded-full px-4 text-fg/80 hover:text-fg">
                {on ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
                {on ? 'Pause 3D' : 'Play 3D'}
              </button>
            )}
            <motion.span style={{ opacity: copyOpacity }} className="hidden items-center gap-2 stage:flex" aria-hidden><ArrowDown className="size-4 animate-bounce text-neon" />Scroll</motion.span>
          </div>
        </div>
      </div>
    </section>
  );
}

