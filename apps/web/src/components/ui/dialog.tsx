'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useIsPresent, type TargetAndTransition, type Transition } from 'framer-motion';
import { X } from 'lucide-react';
import { create } from 'zustand';
import { cn } from '@/lib/cn';
import { IconButton } from './button';

interface Props {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Hides the visible heading but keeps it for screen readers. */
  hideTitle?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/** Dialogs that are open, oldest first. Messages show inside the top one, since nothing outside it can be reached. */
export const useOpenDialogs = create<{ stack: HTMLElement[] }>(() => ({ stack: [] }));

/**
 * Built on the native dialog element, which already traps focus, closes on Escape, restores focus and makes
 * the page behind it inert. It exists only while it is open or on its way out. On the way out it is closed
 * already, so the page can be used again at once. Mark the field that should have the focus first with
 * data-autofocus: React focuses autoFocus fields before the dialog is showing.
 */
function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const staying = useIsPresent();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !staying) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    useOpenDialogs.setState((s) => ({ stack: [...s.stack, dialog] }));
    return () => {
      useOpenDialogs.setState((s) => ({ stack: s.stack.filter((d) => d !== dialog) }));
      dialog.close();
    };
  }, [staying]);
  return {
    ref,
    // A dialog on its way out is only for the eyes.
    inert: !staying,
    'aria-hidden': !staying || undefined,
    onCancel: (e: React.SyntheticEvent) => {
      if (e.target !== e.currentTarget) return;
      e.preventDefault();
      onClose();
    },
    // The dialog has no padding of its own, so a press on the element itself is a press outside.
    onMouseDown: (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) onClose();
    },
  };
}

/** Numbers the openings. Each gets a dialog of its own, so a form never starts with what the last one held. */
function useOpening(open: boolean): number {
  const [last, setLast] = useState({ open, number: 0 });
  if (last.open !== open) setLast({ open, number: last.number + (open ? 1 : 0) });
  return last.number;
}

const ARRIVE: Transition = { duration: 0.38, ease: [0.16, 1, 0.3, 1] };
const LEAVE: Transition = { duration: 0.24, ease: [0.4, 0, 1, 1] };

function Heading({ id, title, hideTitle, onClose }: { id: string; title: ReactNode; hideTitle?: boolean; onClose: () => void }) {
  return (
    <div className={cn('flex items-center justify-between gap-4 px-5 pt-4 pb-3 sm:px-6', hideTitle && 'absolute top-0 right-0 z-10 p-3 sm:p-4')}>
      <h2 id={id} className={hideTitle ? 'sr-only' : 'text-xl tracking-tight'}>{title}</h2>
      <IconButton label="Close" onClick={onClose} className={cn('-mr-2', hideTitle && 'mr-0 bg-bg/60')}>
        <X className="size-5" aria-hidden />
      </IconButton>
    </div>
  );
}

type PanelProps = Omit<Props, 'open'>;

function ModalPanel({ onClose, title, hideTitle, children, footer, className }: PanelProps) {
  const id = useId();
  return (
    <motion.dialog {...useDialog(onClose)} initial={{ opacity: 0, y: 18, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.98, transition: LEAVE }} transition={ARRIVE} aria-labelledby={id} className={cn('modal m-auto w-[min(34rem,calc(100vw-2rem))] rounded-lg border border-line bg-card shadow-soft', className)} style={{ maxHeight: 'min(54rem, calc(100dvh - 2rem))' }}>
      <div className="relative flex max-h-[inherit] flex-col">
        <Heading id={id} title={title} hideTitle={hideTitle} onClose={onClose} />
        <div className={cn('min-h-0 flex-1 overflow-y-auto', !hideTitle && 'px-5 pb-5 sm:px-6 sm:pb-6')}>{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-3 border-t border-line px-5 py-4 sm:px-6">{footer}</div>}
      </div>
    </motion.dialog>
  );
}

/** A window in the middle of the page. Its children exist only while it is open. */
export function Modal({ open, ...rest }: Props) {
  const opening = useOpening(open);
  return <AnimatePresence>{open && <ModalPanel key={opening} {...rest} />}</AnimatePresence>;
}

const SIDES = {
  right: { place: 'mr-0 ml-auto h-dvh w-[min(27rem,100vw)] border-l', away: { x: '100%' } },
  left: { place: 'mr-auto ml-0 h-dvh w-[min(22rem,88vw)] border-r', away: { x: '-100%' } },
  top: { place: 'mx-0 mt-0 mb-auto w-screen border-b', away: { y: '-100%' } },
} satisfies Record<string, { place: string; away: TargetAndTransition }>;

function SheetPanel({ onClose, title, hideTitle, children, footer, className, side }: PanelProps & { side: keyof typeof SIDES }) {
  const id = useId();
  const { place, away } = SIDES[side];
  return (
    <motion.dialog {...useDialog(onClose)} initial={away} animate={{ x: '0%', y: '0%' }} exit={{ ...away, transition: LEAVE }} transition={ARRIVE} aria-labelledby={id} className={cn('sheet border-line bg-surface shadow-soft', place, className)}>
      <div className="relative flex h-full max-h-dvh flex-col">
        <Heading id={id} title={title} hideTitle={hideTitle} onClose={onClose} />
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="border-t border-line p-5">{footer}</div>}
      </div>
    </motion.dialog>
  );
}

/** A panel that slides in from an edge of the window. */
export function Sheet({ open, side = 'right', ...rest }: Props & { side?: keyof typeof SIDES }) {
  const opening = useOpening(open);
  return <AnimatePresence>{open && <SheetPanel key={opening} side={side} {...rest} />}</AnimatePresence>;
}
