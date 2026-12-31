'use client';

import type { PointerEvent, ReactNode } from 'react';
import { useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/cn';

const MAX = 6;

/** Leans towards the pointer. Mouse only: touch and reduced motion get a still card. */
export function Tilt({ children, className }: { children: ReactNode; className?: string }) {
  const still = useReducedMotion();
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (still || e.pointerType !== 'mouse') return;
    const el = e.currentTarget;
    const box = el.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width - 0.5;
    const y = (e.clientY - box.top) / box.height - 0.5;
    el.style.setProperty('--rx', `${(-y * MAX).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${(x * MAX).toFixed(2)}deg`);
  };
  const leave = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty('--rx', '0deg');
    e.currentTarget.style.setProperty('--ry', '0deg');
  };
  return (
    <div onPointerMove={move} onPointerLeave={leave} className={cn('transition-transform duration-300 ease-out will-change-transform [transform:perspective(900px)_rotateX(var(--rx,0deg))_rotateY(var(--ry,0deg))]', className)}>
      {children}
    </div>
  );
}
