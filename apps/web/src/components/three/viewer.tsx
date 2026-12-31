'use client';

import { Suspense, useState } from 'react';
import { OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Plinth } from './glow';
import { ProductModel } from './model';
import { StudioLight } from './studio-light';

/** One product on the plinth that can be turned and zoomed by mouse, touch or arrow keys. */
export default function Viewer({ url, angle = -30, spin, onReady }: { url: string; angle?: number; spin: boolean; onReady: () => void }) {
  const [touched, setTouched] = useState(false);
  return (
    <Canvas dpr={[1, 2]} camera={{ position: [0, 1.5, 6.6], fov: 32 }} gl={{ alpha: true, antialias: true }} onCreated={onReady} aria-label="Interactive 3D view" role="img">
      <StudioLight />
      <group position={[0, -1.08, 0]}>
        <Plinth power={() => 0.85} />
        <group rotation-y={(angle * Math.PI) / 180} position-y={0.06}>
          <Suspense fallback={null}><ProductModel url={url} size={2.1} /></Suspense>
        </group>
      </group>
      <OrbitControls makeDefault enablePan={false} minDistance={3.4} maxDistance={8.5} minPolarAngle={0.35} maxPolarAngle={1.62} enableDamping dampingFactor={0.07} autoRotate={spin && !touched} autoRotateSpeed={1.4} onStart={() => setTouched(true)} />
    </Canvas>
  );
}
