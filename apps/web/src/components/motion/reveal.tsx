'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/**
 * Lifts content into place as it scrolls into view. The server sends it fully visible, and only what is
 * still below the fold is hidden once script runs, so nothing depends on JavaScript to be seen.
 */
export function Reveal({ children, className, delay = 0, y = 28 }: { children: ReactNode; className?: string; delay?: number; y?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const [state, setState] = useState<'shown' | 'waiting'>('shown');

  useEffect(() => {
    const el = ref.current;
    if (!el || still || el.getBoundingClientRect().top < innerHeight * 0.92) return;
    setState('waiting');
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry!.isIntersecting) return;
        setState('shown');
        seen.disconnect();
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, [still]);

  return (
    <motion.div
      ref={ref}
      className={className}
      initial={false}
      animate={state === 'waiting' ? { opacity: 0, y } : { opacity: 1, y: 0 }}
      transition={state === 'waiting' ? { duration: 0 } : { duration: 0.8, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}
