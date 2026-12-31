import type { ReactNode } from 'react';
import { Page, PageHead } from './page-head';

/** A page of text: one column at a comfortable reading width. */
export function TextPage({ title, intro, updated, children }: { title: string; intro?: ReactNode; updated?: string; children: ReactNode }) {
  return (
    <Page>
      <PageHead title={title} crumbs={[{ name: title }]}>{intro}</PageHead>
      <div className="prose max-w-2xl text-[1.05rem]">{children}</div>
      {updated && <p className="mt-12 text-sm text-muted">Last updated {updated}</p>}
    </Page>
  );
}
