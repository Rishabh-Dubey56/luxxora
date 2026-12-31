'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';

const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';

/** Folded ribbons of light, violet running into blue. Sums a few sine curves with soft and sharp edges. */
const FRAGMENT = `
precision highp float;
uniform vec2 r; uniform float t; uniform float power; uniform float lift;
void main(){
  vec2 uv = gl_FragCoord.xy / r;
  vec2 p = vec2((uv.x - .5) * r.x / r.y, uv.y - .5 - lift);
  vec3 col = vec3(0.);
  for (float i = 0.; i < 7.; i++) {
    float k = i / 6.;
    float bend = sin(p.x * (1.1 + k * .5) + t * (.18 + k * .05) + i * .55) * .17
               + sin(p.x * 2.3 - t * .13 + i * .8) * .055;
    float y = p.y - bend * (1. - .35 * k) + (k - .5) * .1;
    float line = .0016 / (abs(y) + .0018);
    float veil = exp(-pow(abs(y) * (y > 0. ? 7. : 15.), 1.3)) * .13;
    float along = .45 + .55 * sin(p.x * 1.4 - t * .35 + i * 1.7);
    vec3 tint = mix(vec3(.62, .30, 1.), vec3(.22, .34, 1.), clamp(uv.x + (k - .5) * .5, 0., 1.));
    tint = mix(tint, vec3(.93, .62, 1.), .35 * along * (1. - k));
    col += tint * (line * .30 + veil) * along;
  }
  float edge = smoothstep(0., .22, uv.x) * smoothstep(1., .78, uv.x);
  float fade = smoothstep(0., .25, uv.y) * smoothstep(1., .7, uv.y);
  col *= edge * fade * power;
  float a = clamp(max(col.r, max(col.g, col.b)), 0., 1.);
  gl_FragColor = vec4(col, a);
}`;

/**
 * The brand's light wave, drawn by one small shader. It runs at reduced resolution, stops when it is off
 * screen or the tab is hidden, and draws a single still frame when the visitor prefers less motion.
 * A new power is reached gradually.
 */
export function LightWaves({ className, power = 1, lift = 0, speed = 1 }: { className?: string; power?: number; lift?: number; speed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const goal = useRef(power);

  useEffect(() => {
    goal.current = power;
  }, [power]);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!canvas || !gl) return;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, 'p');
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
    const u = (name: string) => gl.getUniformLocation(program, name);
    const [r, t, strength] = [u('r'), u('t'), u('power')];
    gl.uniform1f(u('lift'), lift);

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let visible = true;
    let frame = 0;
    let last = 0;
    let time = 14;
    let glow = goal.current;
    const draw = () => {
      gl.uniform2f(r, canvas.width, canvas.height);
      gl.uniform1f(t, time);
      gl.uniform1f(strength, glow);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      // Thirty frames a second is plenty for something this slow.
      if (now - last < 32) return;
      time += Math.min(0.1, (now - last) / 1000) * speed;
      last = now;
      glow += (goal.current - glow) * 0.07;
      draw();
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      if (!still && visible && !document.hidden) frame = requestAnimationFrame(loop);
    };
    const resize = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio, 1.5) * (canvas.clientWidth > 1100 ? 0.6 : 0.75);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
      draw();
    });
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry!.isIntersecting;
      sync();
    });
    resize.observe(canvas);
    seen.observe(canvas);
    // The rest of the page is already on screen by now, so the light comes up instead of appearing.
    canvas.animate([{ opacity: 0 }, {}], { duration: 900, easing: 'ease-out' });
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', sync);
      // Browsers allow only a few live contexts. Wait a tick, since React may remount the same canvas.
      setTimeout(() => canvas.isConnected || gl.getExtension('WEBGL_lose_context')?.loseContext(), 100);
    };
  }, [lift, speed]);

  return <canvas ref={ref} aria-hidden className={cn('pointer-events-none absolute inset-0 size-full', className)} />;
}
