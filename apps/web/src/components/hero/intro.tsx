'use client';

import { useEffect, useRef } from 'react';
import { MAIN_NAV } from '@/lib/nav';
import { motionChoice } from '@/lib/use-3d';

/** Milliseconds from the first paint. The same timeline is in globals.css, for when this script is late. */
const LEAVE = 1250;
const FADED = 2300;
/** The whole click, not the press that starts it: ending the scene moves the buttons, and a click has to end where it began. */
const INPUTS = ['click', 'keydown', 'wheel', 'touchmove'] as const;

let played = false;
/** The page can come back from the browser's history. The opening does not. */
export const introPlayed = () => played;

/** Where the word sits in the top bar, without the padding around it. */
function target(label: string): DOMRect | undefined {
  const text = document.querySelector(`[data-nav="${label}"]`)?.firstChild;
  if (!text) return undefined;
  const range = document.createRange();
  range.selectNodeContents(text);
  return range.getBoundingClientRect();
}

/**
 * The opening of the reference film: the menu appears word by word over the light, then flies up into the
 * top bar while the hero arrives. It plays once per visit, on large screens, for people who have not asked
 * for less motion, and any input ends it. The page underneath is complete the whole time.
 */
export function Intro({ onLeave, onDone }: { onLeave: () => void; onDone: (skipped: boolean) => void }) {
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.cookie = `lx_intro=1; path=/; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`;
    played = true;
    const words = [...row.current!.children] as HTMLElement[];
    const now = words[0]?.getAnimations()[0]?.currentTime;
    // No animation means that the styles left it out for this screen or this person.
    if (typeof now !== 'number' || now > FADED || motionChoice() === 'off') return onDone(true);

    let flights: Animation[] = [];
    const leave = () => {
      onLeave();
      flights = words.flatMap((word, i) => {
        const to = target(word.textContent);
        if (!to?.width) return [];
        const from = word.getBoundingClientRect();
        const scale = to.height / from.height;
        const end = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${scale})`;
        return word.animate([{ transform: 'none' }, { transform: end, opacity: i ? 0.7 : 1 }], { duration: 680, delay: i * 35, easing: 'cubic-bezier(0.65, 0, 0.12, 1)', fill: 'both' });
      });
      Promise.all(flights.map((f) => f.finished)).then(() => onDone(false), () => undefined);
    };
    const timer = setTimeout(leave, Math.max(0, LEAVE - now));
    const skip = () => onDone(true);
    for (const type of INPUTS) addEventListener(type, skip, { passive: true, once: true });
    return () => {
      clearTimeout(timer);
      for (const type of INPUTS) removeEventListener(type, skip);
      for (const f of flights) f.cancel();
    };
  }, [onLeave, onDone]);

  return (
    <div ref={row} aria-hidden className="intro-words">
      {MAIN_NAV.map(({ label }, i) => (
        <span key={label} style={{ animationDelay: `${i * 105}ms` }}>{label}</span>
      ))}
    </div>
  );
}
