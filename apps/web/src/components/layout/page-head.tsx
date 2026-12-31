import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Breadcrumbs } from '../ui/bits';

/** Room for the fixed header, then the page. */
export const Page = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn('container-x pt-[calc(var(--header-h)+1.5rem)] md:pt-[calc(var(--header-h)+2.5rem)]', className)}>{children}</div>;

export function PageHead({ title, children, crumbs, aside, className }: { title: ReactNode; children?: ReactNode; crumbs?: { name: string; href?: string }[]; aside?: ReactNode; className?: string }) {
  return (
    <header className={cn('mb-8 md:mb-10', className)}>
      {crumbs && <div className="mb-5"><Breadcrumbs items={[{ name: 'Home', href: '/' }, ...crumbs]} /></div>}
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <h1 className="text-title">{title}</h1>
        {aside}
      </div>
      {children && <div className="mt-3 max-w-2xl text-lg text-muted">{children}</div>}
    </header>
  );
}
