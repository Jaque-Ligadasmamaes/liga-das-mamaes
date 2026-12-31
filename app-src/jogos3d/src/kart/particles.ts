import * as THREE from 'three';

/**
 * All the kart race's little effects in one draw call: glows, puffs of dust, sparks drawn out along their
 * flight, confetti turning as it falls, little stars. Camera-facing quads, shaped in the shader (no picture),
 * blended premultiplied: `cover` 0 only adds light, 1 paints over what is behind, so a yellow spark stays
 * yellow over the orange road instead of washing out to white.
 */

export const GLOW = 0, PUFF = 1, SPARK = 2, PAPER = 3, STAR = 4;
export type SpriteKind = typeof GLOW | typeof PUFF | typeof SPARK | typeof PAPER | typeof STAR;

const VERT = /* glsl */ `
attribute vec3 aCenter;
attribute vec4 aColor;   // rgb, cover
attribute vec3 aShape;   // size, kind, turn
attribute vec3 aFlight;  // velocity
varying vec2 vP;
varying vec4 vColor;
varying float vKind;
void main() {
  vP = position.xy * 2.0;
  vColor = aColor;
  vKind = aShape.y;
  vec4 mv = modelViewMatrix * vec4(aCenter, 1.0);
  vec2 q = position.xy * aShape.x;
  if (aShape.y > 1.5 && aShape.y < 2.5) {            // a spark: long the way it flies
    vec2 d = (viewMatrix * vec4(aFlight, 0.0)).xy;
    float l = length(d);
    d = l > 0.001 ? d / l : vec2(0.0, 1.0);
    q = d * position.y * (aShape.x * 1.2 + l * 0.075) + vec2(-d.y, d.x) * position.x * aShape.x * 0.55;
  } else {
    if (aShape.y > 2.5 && aShape.y < 3.5) {          // a scrap of paper: tumbling
      float f = cos(aShape.z * 1.7);
      q *= vec2(0.6, 0.25 + 0.75 * abs(f));
      vColor.rgb *= 0.8 + 0.25 * f;
    }
    float c = cos(aShape.z), s = sin(aShape.z);
    q = mat2(c, s, -s, c) * q;
  }
  mv.xy += q * smoothstep(0.8, 3.4, -mv.z);           // nothing right in the camera's face
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
varying vec2 vP;
varying vec4 vColor;
varying float vKind;
void main() {
  float d = length(vP), a;
  vec3 c = vColor.rgb;
  if (vKind < 0.5) { a = max(0.0, 1.0 - d); a *= a; }
  else if (vKind < 1.5) { a = (1.0 - smoothstep(0.1, 1.0, d)) * vColor.a; c *= 0.95 + 0.08 * vP.y; }
  else if (vKind < 2.5) { a = max(0.0, 1.0 - abs(vP.x)) * max(0.0, 1.0 - abs(vP.y)); a = smoothstep(0.0, 0.45, a); c = mix(c, vec3(1.0, 1.0, 0.86), smoothstep(0.55, 1.0, a) * 0.55); }
  else if (vKind < 3.5) a = 1.0;
  else {
    float t = abs(mod(atan(vP.x, vP.y) + 0.6283, 1.2566) - 0.6283);
    a = 1.0 - smoothstep(0.0, 0.09, d - 0.43 / (cos(t) * 0.45 + sin(t) * 1.1));
  }
  if (a < 0.004) discard;
  // the colour goes to the screen's space before it is weighed, or a thin veil would come out bright
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, vKind > 0.5 && vKind < 1.5 ? a : a * vColor.a);
}`;

/** The sprites of a frame: begin(), add what shows, end(). Nothing is allocated after the constructor. */
export class Sprites {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private n = 0;
  constructor(readonly capacity: number, name: string) {
    const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    this.attrs = [3, 4, 3, 3].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; });
    ['aCenter', 'aColor', 'aShape', 'aFlight'].forEach((k, i) => g.setAttribute(k, this.attrs[i]!));
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }
  get count(): number { return this.n; }
  begin(): void { this.n = 0; }
  put(kind: SpriteKind, x: number, y: number, z: number, r: number, g: number, b: number, cover: number, size: number, turn = 0, vx = 0, vy = 0, vz = 0): void {
    if (this.n >= this.capacity) return;
    const i = this.n++, a = this.attrs, c = a[0]!, k = a[1]!, s = a[2]!, f = a[3]!;
    c.setXYZ(i, x, y, z); k.setXYZW(i, r, g, b, cover); s.setXYZ(i, size, kind, turn); f.setXYZ(i, vx, vy, vz);
  }
  /** A soft light. */
  add(x: number, y: number, z: number, r: number, g: number, b: number, size: number, cover = 0): void { this.put(GLOW, x, y, z, r, g, b, cover, size); }
  end(): void {
    this.mesh.geometry.instanceCount = this.n;
    for (let i = 0; i < this.attrs.length; i++) this.attrs[i]!.needsUpdate = true;
  }
}

const S = 16;
/** Flying particles: a ring of them (the oldest gives way), drawn through Sprites. */
export class ParticlePool {
  private readonly d: Float32Array;
  private n = 0;
  constructor(private readonly size: number) { this.d = new Float32Array(size * S); }

  emit(kind: SpriteKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, g: number, b: number, cover: number, size: number, life: number, gravity: number, drag: number, grow = 0): void {
    const d = this.d, o = (this.n++ % this.size) * S;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = life; d[o + 7] = life;
    d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = cover; d[o + 12] = size; d[o + 13] = kind; d[o + 14] = gravity + drag / 100; d[o + 15] = grow;
  }
  spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, g: number, b: number, size: number, life: number): void {
    this.emit(SPARK, x, y, z, vx, vy, vz, r, g, b, 0.75, size, life, 22, 0);
  }
  /** A puff of dust that swells and thins out. */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, tint: number, size: number, life: number, alpha: number): void {
    this.emit(PUFF, x, y, z, vx, vy, vz, 1, 0.9 * tint + 0.06, 0.78 * tint + 0.1, alpha, size, life, -1, 3, size * 2.4);
  }
  paper(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, g: number, b: number, size: number, life: number): void {
    this.emit(PAPER, x, y, z, vx, vy, vz, r, g, b, 1, size, life, 7, 2);
  }

  /** How many are alive (tests). */
  alive(): number { let n = 0; for (let i = 0; i < this.size; i++) if (this.d[i * S + 6]! > 0) n++; return n; }
  clear(): void { this.d.fill(0); this.n = 0; }

  update(dt: number, out: Sprites): void {
    const d = this.d;
    for (let i = 0; i < this.size; i++) {
      const o = i * S;
      if (d[o + 6]! <= 0) continue;
      d[o + 6]! -= dt;
      const life = d[o + 6]!;
      if (life <= 0) continue;
      const pack = d[o + 14]!, gravity = Math.round(pack), drag = Math.max(0, (pack - gravity) * 100), slow = 1 / (1 + drag * dt);
      d[o + 4]! -= gravity * dt;
      d[o + 3]! *= slow; d[o + 4]! *= slow; d[o + 5]! *= slow;
      d[o]! += d[o + 3]! * dt; d[o + 1]! += d[o + 4]! * dt; d[o + 2]! += d[o + 5]! * dt;
      d[o + 12]! += d[o + 15]! * dt;
      const kind = d[o + 13] as SpriteKind, u = life / d[o + 7]!;
      const k = kind === PUFF ? 1 : Math.min(1, u * 2.2), size = d[o + 12]! * (kind === PUFF ? 1 : 0.35 + 0.65 * k), cover = kind === PUFF ? d[o + 11]! * u * u : kind === PAPER ? 1 : d[o + 11]!;
      // a puff rests on the ground rather than sink into it: the road would cut it off in a straight line
      out.put(kind, d[o]!, kind === PUFF ? Math.max(0.7 + size * 0.34, d[o + 1]!) : Math.max(0.75, d[o + 1]!), d[o + 2]!, d[o + 8]!, d[o + 9]!, d[o + 10]!, cover, size, kind === PAPER || kind === STAR ? life * 9 + i : 0, d[o + 3]!, d[o + 4]!, d[o + 5]!);
    }
  }
}

/** The colours of the confetti (linear light). */
export const PAPERS: ReadonlyArray<readonly [number, number, number]> = [[1, 0.09, 0.14], [1, 0.62, 0.03], [0.04, 0.4, 1], [0.05, 0.62, 0.2], [0.95, 0.2, 0.55], [1, 0.95, 0.85]];
