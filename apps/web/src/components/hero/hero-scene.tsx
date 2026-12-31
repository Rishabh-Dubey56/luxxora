'use client';

import { Suspense, useEffect, useRef, useState, type RefObject } from 'react';
import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { MathUtils, type Group } from 'three';
import { Dust, Plinth, Ribbons } from '../three/glow';
import { preloadModel, ProductModel } from '../three/model';
import { StudioLight } from '../three/studio-light';

const { damp, lerp, smoothstep } = MathUtils;

export interface HeroModel {
  url: string;
  /** Turn that shows the product's best side, in radians. */
  angle: number;
}

type OnReady = (ready: boolean) => void;

/** Tells the page when the first real frame is on screen, so the still picture can step aside, and when it is gone. */
function Ready({ onReady }: { onReady: OnReady }) {
  const frames = useRef(0);
  useFrame(() => {
    if (++frames.current === 3) onReady(true);
  });
  useEffect(() => () => onReady(false), [onReady]);
  return null;
}

/** How far the stage stands from the middle of the window at each end of the hero, as a share of its width. */
const RIGHT = 0.215;
const LEFT = -0.235;
/** And how much higher, as a share of the height. hero.tsx puts the still picture in the same place. */
const RISE = 0.03;

function Stage({ model, scroll, centred, hold, onReady }: { model: HeroModel; scroll: RefObject<number>; centred: boolean; hold: boolean; onReady: OnReady }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const stage = useRef<Group>(null);
  const product = useRef<Group>(null);
  const light = useRef(0);
  const entered = useRef(0);
  const aside = useRef(0);
  const age = useRef(0);
  const [shown, setShown] = useState(model);
  const leaving = shown.url !== model.url;

  useFrame(({ pointer }, rawDt) => {
    if (!stage.current || !product.current) return;
    const dt = Math.min(rawDt, 0.05);
    const p = scroll.current ?? 0;
    const turn = smoothstep(p, 0.08, 0.75);
    // The first product has loaded. After the opening scene it makes an entrance. Without one a still picture of
    // this very scene is on the page, so everything starts where that picture has it.
    if (!age.current) {
      if (!product.current.children.length) return;
      aside.current = centred ? 0 : lerp(RIGHT, LEFT, turn);
      if (!hold) {
        light.current = entered.current = 1;
        product.current.rotation.y = shown.angle + turn * 1.45;
      }
    }
    age.current += dt;
    const t = age.current;

    // Swap products while the old one is out of sight.
    entered.current = damp(entered.current, leaving || hold ? 0 : 1, leaving ? 9 : 3.2, dt);
    if (leaving && entered.current < 0.03) setShown(model);
    light.current = damp(light.current, hold ? 0 : leaving ? 0.35 : 1, 2.2, dt);

    stage.current.rotation.x = damp(stage.current.rotation.x, -pointer.y * 0.05, 3, dt);
    stage.current.rotation.z = damp(stage.current.rotation.z, -pointer.x * 0.015, 3, dt);
    const e = entered.current;
    product.current.position.y = 0.2 + Math.sin(t * 0.9) * 0.05 + (1 - e) * 0.7;
    product.current.scale.setScalar(Math.max(0.001, 0.82 + 0.18 * e) * (e < 0.02 ? 0.001 : 1));
    product.current.rotation.y = damp(product.current.rotation.y, shown.angle + Math.sin(t * 0.35) * 0.14 + pointer.x * 0.34 + turn * 1.45 + (1 - e) * 1.2, 4, dt);
    camera.position.x = damp(camera.position.x, pointer.x * 0.3, 2.5, dt);
    camera.position.y = damp(camera.position.y, 1.25 + pointer.y * 0.18 - turn * 0.35, 2.5, dt);
    camera.lookAt(0, 0.12, 0);
    // Right of the headline first, then across to the left to make room for the details. The picture shifts and the
    // stage stays in front of the camera, as with a shift lens. Seen from the side, the platform would look tilted.
    aside.current = damp(aside.current, centred ? 0 : lerp(RIGHT, LEFT, turn), 5, dt);
    camera.setViewOffset(size.width, size.height, -aside.current * size.width, centred ? 0 : RISE * size.height, size.width, size.height);
  });

  return (
    <group ref={stage} position-y={-1.04}>
      <Plinth power={() => light.current} />
      <Ribbons power={() => light.current} />
      <group ref={product} rotation-y={shown.angle - 1.2}>
        <Suspense fallback={null}>
          <ProductModel url={shown.url} />
          <Ready onReady={onReady} />
        </Suspense>
      </group>
      <Dust power={() => light.current} />
    </group>
  );
}

/** Loaded only on devices that can run it well. Everything it shows also exists as text and a still picture. */
export default function HeroScene({ models, index, scroll, centred, active, hold, onReady, onTooSlow }: { models: HeroModel[]; index: number; scroll: RefObject<number>; /** Puts the product in the middle, for layouts with the text below it. */ centred: boolean; active: boolean; /** Keeps the stage dark and empty until the opening scene hands over. */ hold: boolean; onReady: OnReady; onTooSlow: () => void }) {
  const [dpr, setDpr] = useState(1.5);
  useEffect(() => {
    // The other products wait their turn, so they never compete with the first one.
    const timer = setTimeout(() => models.forEach((m) => preloadModel(m.url)), 3500);
    return () => clearTimeout(timer);
  }, [models]);
  return (
    <Canvas frameloop={active ? 'always' : 'never'} dpr={[1, dpr]} camera={{ position: [0, 1.25, 9.4], fov: 27.4 }} gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }} eventSource={typeof document === 'undefined' ? undefined : document.body} eventPrefix="client" style={{ pointerEvents: 'none' }}>
      <PerformanceMonitor onIncline={() => setDpr(1.75)} onDecline={() => setDpr(1)} flipflops={2} onFallback={({ fps }) => fps < 24 && onTooSlow()} />
      <StudioLight />
      <Stage model={models[index]!} scroll={scroll} centred={centred} hold={hold} onReady={onReady} />
    </Canvas>
  );
}
