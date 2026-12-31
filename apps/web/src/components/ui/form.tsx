'use client';

import { createContext, useContext, useId, useState, type ComponentProps, type ReactNode } from 'react';
import { Check, ChevronDown, CircleAlert, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/cn';

const FieldContext = createContext<{ id: string; describedBy?: string; invalid: boolean } | null>(null);

/** Ties a label, hint and error message to the control inside it. */
export function Field({ label, hint, error, optional, className, children }: { label: ReactNode; hint?: ReactNode; error?: string; optional?: boolean; className?: string; children: ReactNode }) {
  const id = useId();
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-semibold text-fg/90">
        {label}
        {optional && <span className="ml-1.5 font-normal text-muted">(optional)</span>}
      </label>
      <FieldContext value={{ id, describedBy, invalid: !!error }}>{children}</FieldContext>
      {hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      {error && (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm text-bad">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}

function useField() {
  const field = useContext(FieldContext);
  return field ? { id: field.id, 'aria-describedby': field.describedBy, 'aria-invalid': field.invalid || undefined } : {};
}

const control =
  'w-full min-w-0 rounded-md border border-line bg-surface px-3.5 text-base text-fg transition-[border-color,box-shadow] duration-150 hover:border-line-strong focus:border-neon focus:shadow-[0_0_0_3px_rgb(139_92_246/0.28)] focus:outline-none off:opacity-60 aria-invalid:border-bad';

export function Input({ className, ...rest }: ComponentProps<'input'>) {
  return <input className={cn(control, 'h-11.5', className)} {...useField()} {...rest} />;
}

export function Textarea({ className, rows = 4, ...rest }: ComponentProps<'textarea'>) {
  return <textarea rows={rows} className={cn(control, 'resize-y py-3 leading-relaxed', className)} {...useField()} {...rest} />;
}

export function Select({ className, children, ...rest }: ComponentProps<'select'>) {
  return (
    <span className="relative block min-w-0">
      <select className={cn(control, 'h-11.5 appearance-none truncate pr-10', className)} {...useField()} {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
    </span>
  );
}

export function PasswordInput(props: ComponentProps<'input'>) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <span className="relative block">
      <Input {...props} type={shown ? 'text' : 'password'} className="pr-12" />
      <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-1 grid w-11 place-items-center text-muted hover:text-fg">
        <Icon className="size-4.5" aria-hidden />
      </button>
    </span>
  );
}

export function Checkbox({ children, error, className, ...rest }: ComponentProps<'input'> & { error?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label className="flex items-start gap-3 text-[0.95rem] leading-snug text-fg/85">
        <span className="relative mt-px grid size-5 shrink-0 place-items-center">
          <input type="checkbox" aria-describedby={error ? `${id}-error` : undefined} aria-invalid={!!error || undefined} className="peer size-5 appearance-none rounded-[6px] border border-line-strong bg-surface transition-colors checked:border-primary checked:bg-fill aria-invalid:border-bad" {...rest} />
          <Check className="pointer-events-none absolute size-3.5 scale-50 text-white opacity-0 transition peer-checked:scale-100 peer-checked:opacity-100" strokeWidth={3.5} aria-hidden />
        </span>
        <span>{children}</span>
      </label>
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm text-bad">{error}</p>}
    </div>
  );
}

export function Switch({ label, description, ...rest }: Omit<ComponentProps<'input'>, 'type'> & { label: string; description?: string }) {
  const id = useId();
  return (
    <label className="flex items-center justify-between gap-6 py-1">
      <span>
        <span className="block font-semibold">{label}</span>
        {description && <span id={id} className="mt-0.5 block text-sm text-muted">{description}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" role="switch" aria-describedby={description ? id : undefined} className="peer h-7 w-12 appearance-none rounded-full border border-line-strong bg-surface transition-colors checked:border-primary checked:bg-fill off:opacity-50" {...rest} />
        <span className="pointer-events-none absolute top-1 left-1 size-5 rounded-full bg-muted transition-transform duration-200 ease-spring peer-checked:translate-x-5 peer-checked:bg-white" />
      </span>
    </label>
  );
}

/** The message for a form that failed as a whole. Announced as soon as it appears. */
export function FormError({ children }: { children?: ReactNode }) {
  return (
    <div role="alert">
      {children && (
        <p className="flex items-start gap-2.5 rounded-md border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-fg">
          <CircleAlert className="mt-px size-4.5 shrink-0 text-bad" aria-hidden />
          <span>{children}</span>
        </p>
      )}
    </div>
  );
}
