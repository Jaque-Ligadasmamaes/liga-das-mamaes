// Top tier only: a radial motion blur and a vignette that grow with speed and nitro, as one extra
// pass in a composer that already exists (street and drag). The lite tier never gets it.
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);

/**
 * `speed` 0..1 of the car's top, nitro on or not, `motion` the reduced-motion factor. Nothing below
 * half speed; the blur reaches 1 only with nitro.
 */
export function speedBlurParams(speed: number, nitro: boolean, motion: number): { blur: number; vignette: number } {
  const k = clamp01((speed - 0.5) / 0.5);
  const m = clamp01(motion);
  if (k === 0 && !nitro) return { blur: 0, vignette: 0 };
  return {
    blur: clamp01(0.6 * k + (nitro ? 0.4 : 0)) * m,
    vignette: (0.22 * k + (nitro ? 0.16 : 0)) * m,
  };
}

const SpeedBlurShader = {
  name: 'SpeedBlurShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    blur: { value: 0 },
    vignette: { value: 0 },
    center: { value: new THREE.Vector2(0.5, 0.56) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float blur;
    uniform float vignette;
    uniform vec2 center;
    varying vec2 vUv;
    void main() {
      vec2 dir = vUv - center;
      float d = length(dir);
      // the middle (the car) stays sharp; the edges stretch towards the vanishing point
      float len = blur * 0.075 * smoothstep(0.15, 0.8, d);
      vec4 acc = vec4(0.0);
      for (int i = 0; i < 8; i++) {
        acc += texture2D(tDiffuse, vUv - dir * len * (float(i) / 7.0));
      }
      vec4 col = acc / 8.0;
      col.rgb *= 1.0 - vignette * smoothstep(0.3, 0.85, d);
      gl_FragColor = col;
    }`,
};

/** The pass; drive it with set(). It switches itself off when there is nothing to show. */
export class SpeedBlurPass extends ShaderPass {
  constructor() {
    super(SpeedBlurShader);
    this.enabled = false;
  }

  set(speed: number, nitro: boolean, motion: number): void {
    const p = speedBlurParams(speed, nitro, motion);
    this.uniforms.blur!.value = p.blur;
    this.uniforms.vignette!.value = p.vignette;
    this.enabled = p.blur > 0.01 || p.vignette > 0.01;
  }
}
