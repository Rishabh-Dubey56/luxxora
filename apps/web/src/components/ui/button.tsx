import Link from 'next/link';
import type { ComponentProps, ReactNode, SyntheticEvent } from 'react';
import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Switches a control off without taking the focus from it, which the disabled attribute does. For controls that
 * wait for an answer or have reached a limit, so people who use the keyboard keep their place. Goes last:
 * <button onClick={save} {...off(saving)}>. The style sheet knows both kinds as "off:".
 */
export const off = (when: boolean | undefined) => (when ? { 'aria-disabled': true as const, onClick: (e: SyntheticEvent) => e.preventDefault() } : undefined);

const VARIANTS = {
  primary: 'bg-fill text-white shadow-glow hover:bg-primary hover:shadow-[0_0_0_1px_rgb(221_214_254/0.5),0_10px_50px_-6px_rgb(139_92_246/0.9)]',
  outline: 'border border-line-strong text-fg hover:border-neon hover:bg-primary/12',
  subtle: 'bg-raised text-fg hover:bg-primary/30',
  ghost: 'text-muted hover:bg-primary/12 hover:text-fg',
  danger: 'border border-bad/50 text-bad hover:bg-bad/12',
};
const SIZES = {
  sm: 'h-9 gap-1.5 px-4 text-sm',
  md: 'h-11 gap-2 px-5 text-[0.95rem]',
  lg: 'h-13 gap-2.5 px-7 text-base',
};
export interface ButtonStyle {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
}

export const buttonClass = ({ variant = 'primary', size = 'md' }: ButtonStyle, className?: string) =>
  cn(
    'inline-flex shrink-0 items-center justify-center rounded-full font-semibold whitespace-nowrap select-none',
    'transition-[background-color,border-color,color,box-shadow,transform,opacity] duration-200 active:scale-[0.97] off:pointer-events-none off:opacity-50',
    VARIANTS[variant],
    SIZES[size],
    className,
  );

export function Button({ variant, size, className, loading, children, disabled, type = 'button', ...rest }: ComponentProps<'button'> & ButtonStyle & { loading?: boolean }) {
  return (
    <button type={type} className={buttonClass({ variant, size }, className)} disabled={disabled} aria-busy={loading || undefined} {...rest} {...off(loading)}>
      {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({ variant, size, className, ...rest }: ComponentProps<typeof Link> & ButtonStyle) {
  return <Link className={buttonClass({ variant, size }, className)} {...rest} />;
}

/** A round button that holds only an icon. The label is read aloud and shown as a tooltip. */
export function IconButton({ label, className, children, type = 'button', ...rest }: ComponentProps<'button'> & { label: string; children: ReactNode }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn('relative grid size-11 shrink-0 place-items-center rounded-full text-fg/85 transition-colors hover:bg-primary/16 hover:text-fg off:opacity-40', className)}
      {...rest}
    >
      {children}
    </button>
  );
}
