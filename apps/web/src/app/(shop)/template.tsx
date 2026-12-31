'use client';

import { useEffect, type ReactNode } from 'react';
import { motion } from 'framer-motion';

let moved = false;

/** A short fade between pages. The first page a visitor opens is never held back by it. */
export default function ShopTemplate({ children }: { children: ReactNode }) {
  useEffect(() => {
    moved = true;
  }, []);
  return (
    <motion.div initial={moved ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ duration: 0.32, ease: 'easeOut' }}>
      {children}
    </motion.div>
  );
}
