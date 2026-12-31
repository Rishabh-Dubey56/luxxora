import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Reveal } from '../motion/reveal';

/** Heading, one line of context and a way to see more. Every homepage section starts with this. */
export function SectionHead({ title, subtitle, href, more = 'View all', extra, className }: { title: string; subtitle?: string; href?: string; more?: string; extra?: ReactNode; className?: string }) {
  return (
    <Reveal className={cn('mb-9 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 md:mb-12', className)}>
      <div className="max-w-2xl">
        <h2 className="text-title">{title}</h2>
        {subtitle && <p className="mt-3 text-lg text-muted">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-4">
        {href && (
          <Link href={href} className="group/more inline-flex items-center gap-2 py-2 font-semibold text-neon">
            {more}
            <ArrowRight className="size-4.5 transition-transform group-hover/more:translate-x-1" aria-hidden />
          </Link>
        )}
        {extra}
      </div>
    </Reveal>
  );
}

export const Section = ({ children, className, label }: { children: ReactNode; className?: string; label?: string }) => (
  <section aria-label={label} className={cn('container-x py-14 md:py-20', className)}>{children}</section>
);
