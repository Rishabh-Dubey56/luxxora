'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { SectionHead } from '../home/section';
import { IconButton, off } from './button';

/** A row that scrolls sideways by touch, wheel, keyboard or the two arrows. */
export function Rail({ title, subtitle, href, more, children, itemClass = 'w-[44vw] sm:w-[30vw] lg:w-[17.5rem]' }: { title: string; subtitle?: string; href?: string; more?: string; children: ReactNode[]; itemClass?: string }) {
  const ref = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () => setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
    sync();
    el.addEventListener('scroll', sync, { passive: true });
    const size = new ResizeObserver(sync);
    size.observe(el);
    return () => {
      el.removeEventListener('scroll', sync);
      size.disconnect();
    };
  }, [children.length]);

  const go = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  const arrow = 'border border-line-strong off:border-line max-sm:hidden';
  return (
    <>
      <SectionHead
        title={title}
        subtitle={subtitle}
        href={href}
        more={more}
        extra={!(edge.start && edge.end) && (
          <div className="flex gap-2">
            <IconButton label={`Back in ${title}`} className={arrow} onClick={() => go(-1)} {...off(edge.start)}><ChevronLeft className="size-5" aria-hidden /></IconButton>
            <IconButton label={`Forward in ${title}`} className={arrow} onClick={() => go(1)} {...off(edge.end)}><ChevronRight className="size-5" aria-hidden /></IconButton>
          </div>
        )}
      />
      <ul ref={ref} className="no-scrollbar bleed -my-6 flex snap-x snap-proximity gap-4 overflow-x-auto py-6 sm:gap-5">
        {children.map((child, i) => <li key={i} className={cn('flex shrink-0 snap-start [&>*]:flex-1', itemClass)}>{child}</li>)}
      </ul>
    </>
  );
}
