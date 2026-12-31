'use client';

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { create } from 'zustand';
import { messageOf } from '@/lib/api';
import { useOpenDialogs } from './dialog';

interface Toast {
  id: number;
  kind: 'ok' | 'error';
  text: string;
  action?: { label: string; run: () => void };
}
const useToasts = create<{ items: Toast[] }>(() => ({ items: [] }));
let next = 1;

const push = (t: Omit<Toast, 'id'>) => useToasts.setState((s) => ({ items: [...s.items.slice(-2), { ...t, id: next++ }] }));
const drop = (id: number) => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }));

export const toast = {
  ok: (text: string, action?: Toast['action']) => push({ kind: 'ok', text, action }),
  error: (err: unknown) => push({ kind: 'error', text: typeof err === 'string' ? err : messageOf(err) }),
};

function Item({ t }: { t: Toast }) {
  useEffect(() => {
    const timer = setTimeout(() => drop(t.id), t.kind === 'error' ? 7000 : 4500);
    return () => clearTimeout(timer);
  }, [t]);
  const Icon = t.kind === 'ok' ? CircleCheck : CircleAlert;
  return (
    <motion.li layout initial={{ opacity: 0, y: 20, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }} className="glass pointer-events-auto flex items-center gap-3 rounded-full py-2 pr-2 pl-4 text-sm shadow-soft">
      <Icon className={`size-5 shrink-0 ${t.kind === 'ok' ? 'text-good' : 'text-bad'}`} aria-hidden />
      <span className="max-w-xs">{t.text}</span>
      {t.action && (
        <button type="button" className="rounded-full px-3 py-1.5 font-semibold text-neon hover:bg-primary/20" onClick={() => { t.action!.run(); drop(t.id); }}>
          {t.action.label}
        </button>
      )}
      <button type="button" aria-label="Dismiss" className="grid size-8 place-items-center rounded-full text-muted hover:text-fg" onClick={() => drop(t.id)}>
        <X className="size-4" aria-hidden />
      </button>
    </motion.li>
  );
}

/**
 * Lives in a popover so it stays above everything, and inside the open dialog when there is one, because
 * the rest of the page cannot be pressed or read aloud then. The list is always in the page: screen readers
 * only announce changes inside a live region they already know.
 */
export function Toaster() {
  const items = useToasts((s) => s.items);
  const dialog = useOpenDialogs((s) => s.stack.at(-1));
  const list = (
    <ul role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-5 z-(--z-toast) flex flex-col items-center gap-2" ref={(el) => {
      // A dialog can leave the page together with this list, which then moves on to its next place.
      if (!el?.isConnected || !el.showPopover) return;
      el.popover = 'manual';
      // Showing it again moves it in front of a dialog that opened later.
      if (el.matches(':popover-open')) el.hidePopover();
      if (items.length) el.showPopover();
    }} style={{ background: 'none', border: 0, padding: 0, margin: 0, width: 'auto', top: 'auto', color: 'inherit', overflow: 'visible' }}>
      <AnimatePresence>{items.map((t) => <Item key={t.id} t={t} />)}</AnimatePresence>
    </ul>
  );
  return dialog ? createPortal(list, dialog) : list;
}
