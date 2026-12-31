'use client';

import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import { Box3, Vector3 } from 'three';

// Models are packed with Meshopt, whose decoder ships in our own bundle. Draco would fetch one from a CDN.
const useModel = (url: string) => useGLTF(url, false, true);

/** Loads a product and fits it into a box of the given size, standing on y = 0. */
export function ProductModel({ url, size = 2.4 }: { url: string; size?: number }) {
  const { scene } = useModel(url);
  const { object, scale, offset } = useMemo(() => {
    const object = scene.clone(true);
    // Measured point by point. The quick way adds up the boxes of tilted parts, and comes out too large.
    const box = new Box3().setFromObject(object, true);
    const dims = box.getSize(new Vector3());
    const centre = box.getCenter(new Vector3());
    // Flat, wide things may use more width than tall things use height.
    const scale = size / Math.max(dims.y, dims.x * 0.86, dims.z * 0.86);
    return { object, scale, offset: new Vector3(-centre.x, -box.min.y, -centre.z).multiplyScalar(scale) };
  }, [scene, size]);
  return <primitive object={object} scale={scale} position={offset} />;
}

export const preloadModel = (url: string) => useGLTF.preload(url, false, true);
