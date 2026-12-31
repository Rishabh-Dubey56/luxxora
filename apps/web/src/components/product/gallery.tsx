'use client';

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useReducedMotion } from 'framer-motion';
import { Box, ChevronLeft, ChevronRight, ImageIcon, LoaderCircle, Maximize2 } from 'lucide-react';
import type { ImageDto } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
import { IconButton } from '../ui/button';
import { Modal } from '../ui/dialog';

const Viewer = dynamic(() => import('../three/viewer'), { ssr: false });
const picture = (i: ImageDto) => (i.isCutout ? 'object-contain p-[9%] pb-[13%]' : 'object-cover');

/** Pictures of the chosen variant, a closer look under the pointer, a full view, and a live 3D model. */
export function Gallery({ images, modelUrl, name }: { images: ImageDto[]; modelUrl: string | null; name: string }) {
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState<'photo' | '3d'>('photo');
  const [loaded, setLoaded] = useState(false);
  const [turned, setTurned] = useState(false);
  const [full, setFull] = useState(false);
  const zoom = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const first = images[0]?.url;
  const [shown, setShown] = useState(first);
  // A new colour brings its own pictures, so start at the first one again.
  if (shown !== first) {
    setShown(first);
    setIndex(0);
    setMode('photo');
  }

  const current = images[Math.min(index, images.length - 1)];
  const step = (by: number) => setIndex((i) => (i + by + images.length) % images.length);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'ArrowLeft') step(-1);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !zoom.current) return;
    const box = e.currentTarget.getBoundingClientRect();
    zoom.current.style.transformOrigin = `${((e.clientX - box.left) / box.width) * 100}% ${((e.clientY - box.top) / box.height) * 100}%`;
    zoom.current.style.transform = 'scale(1.9)';
  };
  const leave = () => zoom.current && (zoom.current.style.transform = '');

  return (
    <div>
      <div className="plinth relative aspect-square overflow-hidden rounded-xl border border-line bg-surface">
        {mode === '3d' && modelUrl ? (
          <div onPointerDown={() => setTurned(true)} onWheel={() => setTurned(true)} className="absolute inset-0 cursor-grab bg-[radial-gradient(70%_60%_at_50%_60%,rgb(76_29_149/0.4),transparent)] active:cursor-grabbing">
            {!loaded && <LoaderCircle className="absolute top-1/2 left-1/2 size-8 -translate-1/2 animate-spin text-neon" aria-label="Loading the 3D model" />}
            <Viewer url={modelUrl} spin={!still} onReady={() => setLoaded(true)} />
            <p className={cn('pointer-events-none absolute inset-x-0 bottom-20 text-center text-sm text-fg/80 transition-opacity duration-500', (turned || !loaded) && 'opacity-0')}>Drag to turn, pinch or scroll to zoom</p>
          </div>
        ) : (
          current && (
            <div onPointerMove={move} onPointerLeave={leave} className="absolute inset-0 cursor-zoom-in" onClick={() => setFull(true)}>
              <div ref={zoom} className="absolute inset-0 transition-transform duration-300 ease-out">
                <Image key={current.url} src={current.url} alt={current.alt} fill priority quality={88} sizes="(min-width: 1024px) 42rem, 100vw" className={cn('animate-[rise_0.6s_cubic-bezier(0.16,1,0.3,1)_both]', picture(current))} />
              </div>
            </div>
          )
        )}
        <div className="absolute inset-x-4 bottom-4 flex items-center justify-between">
          {modelUrl ? (
            <button type="button" onClick={() => { setLoaded(false); setMode(mode === '3d' ? 'photo' : '3d'); }} className="glass inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors hover:border-line-strong">
              {mode === '3d' ? <ImageIcon className="size-4.5 text-neon" aria-hidden /> : <Box className="size-4.5 text-neon" aria-hidden />}
              {mode === '3d' ? 'Back to photos' : 'View in 3D'}
            </button>
          ) : <span />}
          {mode === 'photo' && current && <IconButton label="Full screen" className="glass" onClick={() => setFull(true)}><Maximize2 className="size-4.5" aria-hidden /></IconButton>}
        </div>
      </div>
      {images.length > 1 && (
        <ul aria-label="Pictures" className="no-scrollbar mt-4 flex gap-3 overflow-x-auto p-0.5">
          {images.map((image, i) => (
            <li key={image.id}>
              <button type="button" aria-label={`Picture ${i + 1} of ${images.length}`} aria-current={mode === 'photo' && i === index} onClick={() => { setIndex(i); setMode('photo'); }} className={cn('relative block size-20 overflow-hidden rounded-md border bg-surface transition-colors sm:size-24', mode === 'photo' && i === index ? 'border-neon' : 'border-line hover:border-line-strong')}>
                <Image src={image.url} alt="" fill sizes="96px" className={image.isCutout ? 'object-contain p-2' : 'object-cover'} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Modal open={full} onClose={() => setFull(false)} title={`Pictures of ${name}`} hideTitle className="w-[min(72rem,calc(100vw-2rem))] bg-bg">
        {current && (
          <div className="relative h-[min(50rem,calc(100dvh-4rem))]" tabIndex={-1} onKeyDown={onKeyDown}>
            <Image src={current.url} alt={current.alt} fill quality={88} sizes="72rem" className="object-contain p-4 sm:p-12" />
            {images.length > 1 && (
              <>
                <IconButton label="Previous picture" onClick={() => step(-1)} className="glass absolute top-1/2 left-3 -translate-y-1/2"><ChevronLeft className="size-5" aria-hidden /></IconButton>
                <IconButton label="Next picture" onClick={() => step(1)} className="glass absolute top-1/2 right-3 -translate-y-1/2"><ChevronRight className="size-5" aria-hidden /></IconButton>
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
