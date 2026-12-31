// Top tier only: the "macro photograph of a toy" look as one extra pass in the composer that already
// exists: a tilt-shift blur that softens the top of the picture (the far side of the room) and a
// little of the bottom edge, and a gentle lens vignette. The lite tier never gets it.
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The sharp band of the picture (screen y, 0 bottom, 1 top) and how fast the blur grows outside it. */
export const TILT = { below: 0.1, above: 0.6, fade: 0.32, bottomK: 0.45 } as const;

/** Blur amount 0..1 at screen height `y` (0 bottom .. 1 top): none in the band where the car is. */
export function tiltShiftWeight(y: number): number {
  const up = smooth(TILT.above, TILT.above + TILT.fade, y);
  const down = 1 - smooth(TILT.below - TILT.fade * 0.5, TILT.below, y);
  return Math.max(up, down * TILT.bottomK);
}

const MiniatureShader = {
  name: 'MiniatureShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    texel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
    radius: { value: 4.5 },
    vignette: { value: 0.28 },
    below: { value: TILT.below }, above: { value: TILT.above }, fade: { value: TILT.fade }, bottomK: { value: TILT.bottomK },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 texel;
    uniform float radius, vignette, below, above, fade, bottomK;
    varying vec2 vUv;
    void main() {
      float up = smoothstep(above, above + fade, vUv.y);
      float down = 1.0 - smoothstep(below - fade * 0.5, below, vUv.y);
      float w = max(up, down * bottomK);
      vec4 col = texture2D(tDiffuse, vUv);
      if (w > 0.01) {
        // a 12-tap disc, rotated a little per ring so it reads as a soft lens blur, not a grid
        vec4 acc = col;
        float r = radius * w;
        for (int i = 0; i < 12; i++) {
          float a = float(i) * 2.39996;
          float k = sqrt((float(i) + 0.5) / 12.0);
          acc += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * k * r * texel);
        }
        col = acc / 13.0;
      }
      vec2 d = vUv - 0.5;
      col.rgb *= 1.0 - vignette * smoothstep(0.25, 0.75, length(d * vec2(1.15, 1.0)));
      gl_FragColor = col;
    }`,
};

export class MiniaturePass extends ShaderPass {
  constructor() {
    super(MiniatureShader);
  }

  /** Drawing-buffer size in pixels; the blur radius scales with the picture's height. */
  setSize(w: number, h: number): void {
    super.setSize?.(w, h);
    this.uniforms.texel!.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
    this.uniforms.radius!.value = 4.5 * Math.max(1, h / 810);
  }
}
