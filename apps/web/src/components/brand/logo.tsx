import Image from 'next/image';
import { BRAND } from '@luxora/shared-types';
import { cn } from '@/lib/cn';
// Imported, not named by its address: the address then changes with the file, so nobody sees an old logo from a cache.
import logo from './logo.webp';

/** Room for a wide logo, as width to height. Without a limit it would be as tall as a compact one and far too large. */
const WIDEST = 2.6;

/** The official logo image. Size it by height only; the width follows, so it can never stretch. */
export function Logo({ className, priority }: { className?: string; priority?: boolean }) {
  return <Image src={logo} alt={BRAND.name} priority={priority} sizes="180px" quality={88} style={{ aspectRatio: Math.min(logo.width / logo.height, WIDEST) }} className={cn('h-14 w-auto object-contain select-none', className)} draggable={false} />;
}
