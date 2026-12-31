'use client';

import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CustomBlending, OneFactor, ShaderMaterial, Vector3, ZeroFactor } from 'three';

/** Adds light without adding opacity, so the glow also brightens the page behind the canvas. */
const additive = { transparent: true, depthWrite: false, toneMapped: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;

/** A closed path around the product, tilted and gently waving. */
function orbit(rx: number, rz: number, y: number, wave: number, turns: number, phase: number): CatmullRomCurve3 {
  const points = Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2;
    return new Vector3(Math.cos(a) * rx, y + Math.sin(a * turns + phase) * wave, Math.sin(a) * rz);
  });
  return new CatmullRomCurve3(points, true);
}

function ribbonGeometry(curve: CatmullRomCurve3, steps = 260): BufferGeometry {
  const position: number[] = [];
  const along: number[] = [];
  const data: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const p = curve.getPointAt(u % 1);
    const t = curve.getTangentAt(u % 1);
    for (const side of [-1, 1]) {
      position.push(p.x, p.y, p.z);
      along.push(t.x, t.y, t.z);
      data.push(u, side);
    }
    if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('along', new BufferAttribute(new Float32Array(along), 3));
  g.setAttribute('data', new BufferAttribute(new Float32Array(data), 2));
  g.setIndex(index);
  return g;
}

const RIBBON_VERTEX = `
attribute vec3 along; attribute vec2 data; uniform float width; varying vec2 vData; varying float vTurn;
void main(){
  vData = data;
  vec4 c = modelViewMatrix * vec4(position, 1.);
  vec3 t = normalize((modelViewMatrix * vec4(along, 0.)).xyz);
  vec3 across = cross(t, normalize(-c.xyz));
  // Where the line runs straight at the camera it would fold over itself, so it fades there.
  vTurn = smoothstep(.04, .4, length(across));
  vec3 n = normalize(across + vec3(1e-5));
  c.xyz += n * data.y * width;
  gl_Position = projectionMatrix * c;
}`;
const RIBBON_FRAGMENT = `
uniform float time; uniform float power; uniform float offset; uniform vec3 deep; uniform vec3 hot; varying vec2 vData; varying float vTurn;
void main(){
  float d = abs(vData.y);
  float core = exp(-d * d * 900.);
  float mid = exp(-d * d * 60.) * .42;
  float haze = exp(-d * d * 7.) * (1. - d) * .16;
  float head = fract(vData.x - time + offset);
  float trail = pow(head, 2.6) * smoothstep(1., .965, head);
  float light = .16 + 1.1 * trail;
  float a = (core + mid + haze) * light * power * vTurn;
  gl_FragColor = vec4(mix(deep, hot, clamp(core + mid * .6 * trail, 0., 1.)) * a, a);
}`;

const ORBITS: { args: Parameters<typeof orbit>; width: number; speed: number; offset: number; deep: string; hot: string }[] = [
  { args: [2.0, 1.8, 0.8, 0.26, 2, 0.4], width: 0.3, speed: 0.07, offset: 0, deep: '#8b35ff', hot: '#f3e8ff' },
  { args: [2.3, 1.6, 0.5, 0.36, 1, 2.4], width: 0.24, speed: 0.05, offset: 0.45, deep: '#5b46ff', hot: '#d9d2ff' },
  { args: [1.75, 2.1, 1.25, 0.2, 2, 4.2], width: 0.18, speed: 0.09, offset: 0.07, deep: '#b04dff', hot: '#fbe9ff' },
];

/** Lines of light that circle the product. They face the camera, so they need no post-processing to glow. */
export function Ribbons({ power }: { power: () => number }) {
  const ribbons = useMemo(
    () =>
      ORBITS.map((o) => ({
        speed: o.speed,
        geometry: ribbonGeometry(orbit(...o.args)),
        material: new ShaderMaterial({
          ...additive,
          side: 2,
          vertexShader: RIBBON_VERTEX,
          fragmentShader: RIBBON_FRAGMENT,
          uniforms: { time: { value: 0 }, power: { value: 0 }, offset: { value: o.offset }, width: { value: o.width }, deep: { value: new Color(o.deep) }, hot: { value: new Color(o.hot) } },
        }),
      })),
    [],
  );
  useFrame((_, dt) => {
    const light = power();
    // In the dark they wait at the start, so they set out when the stage lights up.
    if (!light) return;
    for (const r of ribbons) {
      r.material.uniforms.time!.value += Math.min(dt, 0.05) * r.speed * 2;
      r.material.uniforms.power!.value = light;
    }
  });
  return ribbons.map((r, i) => <mesh key={i} geometry={r.geometry} material={r.material} frustumCulled={false} renderOrder={3} />);
}

const FLAT_VERTEX = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const PLINTH_GLOW = `
uniform float power; varying vec2 vUv;
void main(){
  float r = length(vUv - .5) * 2.;
  float ring = exp(-pow((r - .56) / .006, 2.)) * 1.5 + exp(-pow((r - .56) / .05, 2.)) * .55;
  float outer = exp(-pow((r - .735) / .004, 2.)) * .5 + exp(-pow((r - .735) / .035, 2.)) * .2;
  float core = exp(-pow(r / .13, 2.)) * .95 + exp(-pow(r / .4, 2.)) * .42;
  vec3 col = vec3(.80, .66, 1.) * (ring + outer) + mix(vec3(.45, .16, 1.), vec3(.95, .85, 1.), exp(-pow(r / .12, 2.))) * core;
  float a = clamp(ring + outer + core, 0., 1.) * smoothstep(1., .82, r) * power;
  gl_FragColor = vec4(col * a, a);
}`;
const BEAM_VERTEX = `
varying vec2 vUv; varying float vFacing;
void main(){
  vUv = uv;
  vec4 c = modelViewMatrix * vec4(position, 1.);
  vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-c.xyz)));
  gl_Position = projectionMatrix * c;
}`;
/** A soft column of light. It thins out towards its edges, so it never shows an outline. */
const BEAM = `
uniform float power; varying vec2 vUv; varying float vFacing;
void main(){
  float a = pow(1. - vUv.y, 2.2) * vFacing * vFacing * power * .2;
  gl_FragColor = vec4(vec3(.52, .28, 1.) * a, a);
}`;

const TURNED_VERTEX = `
varying vec3 vGroove; varying vec3 vView; varying float vR;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.);
  vR = length(uv - .5) * 2.;
  // The tool that turned the metal left grooves that run around the middle.
  vGroove = mat3(modelMatrix) * vec3(-position.z, 0., position.x);
  vView = cameraPosition - w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
/** Turned metal: nearly black, with streaks of light that run from the middle to the edge and follow the eye. */
const TURNED = `
uniform float power; uniform float inner; varying vec3 vGroove; varying vec3 vView; varying float vR;
float streak(vec3 light, float sharp){
  float along = dot(normalize(vGroove), normalize(normalize(light) + normalize(vView)));
  return pow(max(0., 1. - along * along), sharp);
}
void main(){
  float spill = exp(-max(0., vR - inner) * 17.);
  vec3 col = vec3(.0045, .0035, .0095);
  col += vec3(.115, .075, .30) * streak(vec3(-1., .5, -.35), 26.) * (.35 + .65 * vR);
  col += vec3(.085, .070, .26) * streak(vec3(1., .45, -.8), 34.) * (.35 + .65 * vR);
  col += vec3(.085, .028, .26) * spill * power * step(.001, inner);
  col += vec3(.42, .27, .85) * smoothstep(.978, .996, vR) * (.25 + .75 * power) * .5;
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** One step of the platform. The top is lit by the shader above, the side reflects the studio. */
function Tier({ y, radius, height, inner, power }: { y: number; radius: number; height: number; /** Where the next step begins, as a share of the radius. Its light spills over from there. */ inner: number; power: () => number }) {
  const top = useMemo(() => new ShaderMaterial({ vertexShader: TURNED_VERTEX, fragmentShader: TURNED, uniforms: { power: { value: 0 }, inner: { value: inner } } }), [inner]);
  useFrame(() => {
    top.uniforms.power!.value = power();
  });
  return (
    <mesh position={[0, y, 0]}>
      <cylinderGeometry args={[radius, radius + 0.06, height, 128]} />
      <meshStandardMaterial attach="material-0" color="#110e1a" metalness={0.95} roughness={0.32} envMapIntensity={0.24} />
      <primitive attach="material-1" object={top} />
      <meshBasicMaterial attach="material-2" color="#000000" />
    </mesh>
  );
}

/** The round metal platform with its ring of light, the same one the CSS plinth draws for product cards. */
export function Plinth({ power }: { power: () => number }) {
  const glow = useMemo(() => new ShaderMaterial({ ...additive, vertexShader: FLAT_VERTEX, fragmentShader: PLINTH_GLOW, uniforms: { power: { value: 0 } } }), []);
  const beam = useMemo(() => new ShaderMaterial({ ...additive, side: 2, vertexShader: BEAM_VERTEX, fragmentShader: BEAM, uniforms: { power: { value: 0 } } }), []);
  useFrame(() => {
    glow.uniforms.power!.value = power();
    beam.uniforms.power!.value = power();
  });
  return (
    <group position={[0, -0.13, 0]} scale={0.8}>
      <Tier y={-0.13} radius={1.96} height={0.26} inner={0} power={power} />
      <Tier y={-0.36} radius={2.3} height={0.2} inner={1.96 / 2.3} power={power} />
      <mesh position={[0, 0.02, 0]} rotation-x={-Math.PI / 2} material={glow} renderOrder={1}>
        <planeGeometry args={[5.3, 5.3]} />
      </mesh>
      <mesh position={[0, 0.95, 0]} material={beam} renderOrder={2}>
        <cylinderGeometry args={[1.7, 1.49, 1.9, 96, 1, true]} />
      </mesh>
    </group>
  );
}

const DUST_VERTEX = `
attribute vec3 seed; uniform float time; uniform float ratio; varying float vA;
void main(){
  vec3 p = position;
  p.y = mod(p.y + time * (.05 + seed.x * .09) + 2., 7.) - 2.;
  p.x += sin(time * .3 * seed.y + seed.z * 6.28) * .25;
  vec4 c = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * c;
  gl_PointSize = (3. + seed.y * 9.) * ratio * (6. / -c.z);
  vA = (.25 + .75 * abs(sin(time * (.4 + seed.x) + seed.z * 6.28))) * smoothstep(-2., -.6, p.y) * smoothstep(5., 3., p.y);
}`;
const DUST_FRAGMENT = `
uniform float power; varying float vA;
void main(){
  float d = length(gl_PointCoord - .5) * 2.;
  float a = (exp(-d * d * 26.) + exp(-d * d * 5.) * .22) * vA * power * smoothstep(1., .7, d);
  gl_FragColor = vec4(vec3(.80, .64, 1.) * a, a);
}`;

/** Scattered but always the same, so a new render never moves the dust. */
const scatter = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43_758.5453;
  return x - Math.floor(x);
};

export function Dust({ count = 110, power }: { count?: number; power: () => number }) {
  const { geometry, material } = useMemo(() => {
    const g = new BufferGeometry();
    const spread = [11, 7, 7];
    g.setAttribute('position', new BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => scatter(i) * spread[i % 3]! - (i % 3 === 1 ? 2 : spread[i % 3]! / 2)), 3));
    g.setAttribute('seed', new BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => scatter(i + 0.5)), 3));
    return { geometry: g, material: new ShaderMaterial({ ...additive, vertexShader: DUST_VERTEX, fragmentShader: DUST_FRAGMENT, uniforms: { time: { value: 0 }, power: { value: 0 }, ratio: { value: 1 } } }) };
  }, [count]);
  useFrame(({ gl }, dt) => {
    material.uniforms.time!.value += Math.min(dt, 0.05);
    material.uniforms.power!.value = power() * 0.8;
    material.uniforms.ratio!.value = gl.getPixelRatio();
  });
  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
