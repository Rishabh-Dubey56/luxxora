'use client';

import { useCallback, useEffect, useState } from 'react';

const STORE = 'luxora.motion';
interface Hints {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

/** What the visitor chose with the button in the hero, if anything. */
export function motionChoice(): string | null {
  try {
    return localStorage.getItem(STORE);
  } catch {
    // Storage may be blocked. The device check decides then.
    return null;
  }
}

/** A real graphics chip that can draw WebGL 2. Software rendering would make the whole page crawl. */
function hasGpu(): boolean {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return !/swiftshader|llvmpipe|software|basic render/i.test(name);
}

function capable(): boolean {
  const { deviceMemory, connection } = navigator as Navigator & Hints;
  return matchMedia('(min-width: 768px) and (prefers-reduced-motion: no-preference)').matches && !connection?.saveData && (deviceMemory ?? 8) >= 4 && navigator.hardwareConcurrency >= 4 && hasGpu();
}

/**
 * Whether to run live 3D here. Phones, small machines, data saving and reduced motion get the still
 * pictures instead. A visitor's own choice, made with the button in the hero, always wins.
 */
export function use3d() {
  const [on, setOn] = useState(false);
  const [possible, setPossible] = useState(false);

  useEffect(() => {
    // The page itself comes first. Testing the graphics and loading the scene wait until the browser is idle.
    const start = () => {
      const choice = motionChoice();
      const able = capable();
      setPossible(able || choice === 'on');
      setOn(choice === 'on' || (able && choice !== 'off'));
    };
    if ('requestIdleCallback' in window) {
      const id = requestIdleCallback(start, { timeout: 1500 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(start, 400);
    return () => clearTimeout(id);
  }, []);

  const toggle = useCallback(() => {
    setOn((now) => {
      try {
        localStorage.setItem(STORE, now ? 'off' : 'on');
      } catch {
        // The choice still holds for this page.
      }
      return !now;
    });
  }, []);
  return { on, possible, toggle };
}
