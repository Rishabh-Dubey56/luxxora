import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** Knows our own type sizes, so `text-title` is not mistaken for a colour. */
const merge = extendTailwindMerge({ extend: { theme: { text: ['display', 'title', 'heading'], radius: ['sm', 'md', 'lg', 'xl'], shadow: ['soft', 'glow'] } } });

/** Joins class names. When two of them set the same thing, the last one wins. */
export const cn = (...inputs: ClassValue[]) => merge(clsx(inputs));
