'use client';

import { Environment, Lightformer } from '@react-three/drei';

/** A photo studio in code: soft boxes and coloured strips that show up as reflections. No image to download. */
export function StudioLight({ intensity = 1 }: { intensity?: number }) {
  return (
    <>
      <ambientLight intensity={0.35 * intensity} color="#b9a7ff" />
      <directionalLight position={[3, 5, 4]} intensity={1.5 * intensity} color="#ffffff" />
      <directionalLight position={[-5, 2, -3]} intensity={2.4 * intensity} color="#8b5cf6" />
      <pointLight position={[0, 0.25, 0]} intensity={5 * intensity} distance={3.2} color="#a855f7" />
      <Environment resolution={256} frames={1}>
        <color attach="background" args={['#07060d']} />
        <Lightformer form="rect" intensity={3.2} color="#ffffff" position={[2.5, 4.5, 3]} scale={[5, 2.4, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={7} color="#8b3dff" position={[-5, 1.4, 1]} scale={[1.1, 5, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={5} color="#6a5cff" position={[5, 0.8, -1.5]} scale={[1, 5, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={4} color="#e9d5ff" position={[0, 2.4, -5]} scale={[7, 0.7, 1]} target={[0, 0, 0]} />
        <Lightformer form="ring" intensity={2.4} color="#c084fc" position={[0, -3, 0]} scale={3.4} target={[0, 0, 0]} />
      </Environment>
    </>
  );
}
