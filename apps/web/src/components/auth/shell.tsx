import type { ReactNode } from 'react';

/** Heading and body of a sign-in, registration or recovery form. */
export function AuthShell({ title, intro, children, footer }: { title: string; intro?: ReactNode; children?: ReactNode; footer?: ReactNode }) {
  return (
    <div className="w-full max-w-md">
      <h1 className="text-title">{title}</h1>
      {intro && <div className="mt-3 text-lg text-muted">{intro}</div>}
      {children && <div className="mt-8">{children}</div>}
      {footer && <div className="mt-8 border-t border-line pt-6 text-muted [&_a]:font-semibold [&_a]:text-neon [&_a:hover]:underline">{footer}</div>}
    </div>
  );
}
