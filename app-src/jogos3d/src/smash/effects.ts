import * as THREE from 'three';
import { mulberry32 } from '../drag/textures';
import { softDotTexture } from '../street/textures';
import { starGeometry } from '../stunt/scenery';

/**
 * The destruction's juice, one draw call each, fixed pools, no allocation per frame:
 * - Dust: soft puffs of rug fluff where pieces land and the car hits (alpha-blended billboards);
 * - Confetti: little paper squares bursting out of a big hit, fluttering down;
 * - StarPops: gold stars that pop up and spin where pieces go down (pictures, never numbers).
 * Times are game seconds: everything slows down with the slow motion.
 */

const DUST_VERT = /* glsl */ `
attribute vec3 aCenter;
attribute vec4 aColorAlpha;
attribute float aSize;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vUv = uv;
  vCol = aColorAlpha;
  vec4 mv = modelViewMatrix * vec4(aCenter, 1.0);
  mv.xy += position.xy * aSize;
  gl_Position = projectionMatrix * mv;
}`;
const DUST_FRAG = /* glsl */ `
uniform sampler2D map;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  float a = texture2D(map, vUv).a * vCol.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCol.rgb, a);
  #include <colorspace_fragment>
}`;

const DUST_LIFE = 1.1;

export class Dust {
  readonly mesh: THREE.Mesh;
  private readonly st: Float32Array;    // x, y, z, vx, vy, vz, age, size0, grow
  private readonly center: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private readonly geo: THREE.InstancedBufferGeometry;
  private next = 0;
  private readonly rnd = mulberry32(911);

  constructor(readonly capacity: number) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('uv', quad.getAttribute('uv'));
    this.st = new Float32Array(capacity * 9);
    for (let i = 0; i < capacity; i++) this.st[i * 9 + 6] = DUST_LIFE;
    this.center = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 4);
    this.size = new Float32Array(capacity);
    const attr = (a: Float32Array, n: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aCenter', attr(this.center, 3));
    this.geo.setAttribute('aColorAlpha', attr(this.col, 4));
    this.geo.setAttribute('aSize', attr(this.size, 1));
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: softDotTexture() } }, vertexShader: DUST_VERT, fragmentShader: DUST_FRAG,
      transparent: true, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = 'dust';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  /** `count` puffs at (x, y, z), `power` 0..1 sets their size and speed. */
  emit(count: number, x: number, y: number, z: number, power: number): void {
    const r = this.rnd;
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.capacity;
      const o = i * 9, a = r() * Math.PI * 2, sp = (1.5 + r() * 3) * (0.5 + power);
      this.st[o] = x + Math.cos(a) * 0.6; this.st[o + 1] = Math.max(0.4, y); this.st[o + 2] = z + Math.sin(a) * 0.6;
      this.st[o + 3] = Math.cos(a) * sp; this.st[o + 4] = 0.8 + r() * 1.6 * (0.5 + power); this.st[o + 5] = Math.sin(a) * sp;
      this.st[o + 6] = r() * 0.15;
      this.st[o + 7] = (1.2 + r() * 1.2) * (0.6 + power * 0.8);
      this.st[o + 8] = 2 + r() * 2.5;
    }
  }

  clear(): void { for (let i = 0; i < this.capacity; i++) this.st[i * 9 + 6] = DUST_LIFE; }

  update(dt: number): void {
    const h = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;
    let n = 0;
    for (let i = 0; i < this.capacity; i++) {
      const o = i * 9;
      if (this.st[o + 6]! >= DUST_LIFE) continue;
      this.st[o + 6]! += h;
      const drag = Math.exp(-3 * h);
      this.st[o + 3]! *= drag; this.st[o + 4]! *= drag; this.st[o + 5]! *= drag;
      this.st[o]! += this.st[o + 3]! * h; this.st[o + 1]! += this.st[o + 4]! * h; this.st[o + 2]! += this.st[o + 5]! * h;
      const t = this.st[o + 6]! / DUST_LIFE;
      this.center[n * 3] = this.st[o]!; this.center[n * 3 + 1] = this.st[o + 1]!; this.center[n * 3 + 2] = this.st[o + 2]!;
      this.col[n * 4] = 0.86; this.col[n * 4 + 1] = 0.8; this.col[n * 4 + 2] = 0.7;
      this.col[n * 4 + 3] = Math.min(1, t * 8) * (1 - t) * (1 - t) * 0.55;
      this.size[n] = this.st[o + 7]! + this.st[o + 8]! * Math.sqrt(t);
      n++;
    }
    this.geo.instanceCount = n;
    for (const k of ['aCenter', 'aColorAlpha', 'aSize']) (this.geo.getAttribute(k) as THREE.InstancedBufferAttribute).needsUpdate = true;
  }

  get alive(): number { return this.geo.instanceCount; }
}

const CONFETTI_LIFE = 2.6;
const CONFETTI_COLORS = ['#ff4f5e', '#ffcf1f', '#2f7fe0', '#3cb465', '#ff7a1a', '#ec5d9b', '#9a5bd6', '#ffffff'];

export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private readonly st: Float32Array;   // x, y, z, vx, vy, vz, age, spin, phase
  private next = 0;
  private readonly rnd = mulberry32(4242);
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3(1, 1, 1);
  private readonly zero = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(readonly capacity: number) {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.55, 0.32), mat, capacity);
    this.mesh.name = 'confetti';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const c = new THREE.Color();
    for (let i = 0; i < capacity; i++) {
      this.mesh.setColorAt(i, c.set(CONFETTI_COLORS[i % CONFETTI_COLORS.length]!));
      this.mesh.setMatrixAt(i, this.zero);
    }
    this.st = new Float32Array(capacity * 9);
    for (let i = 0; i < capacity; i++) this.st[i * 9 + 6] = CONFETTI_LIFE;
    this.mesh.count = capacity;
  }

  /** A burst of `count` from (x, y, z), thrown up and out, more along (dx, dz). */
  emit(count: number, x: number, y: number, z: number, dx: number, dz: number, power: number): void {
    const r = this.rnd;
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.capacity;
      const o = i * 9, a = r() * Math.PI * 2, sp = (3 + r() * 7) * (0.5 + power);
      this.st[o] = x; this.st[o + 1] = y; this.st[o + 2] = z;
      this.st[o + 3] = Math.cos(a) * sp + dx * sp * 0.6; this.st[o + 4] = 6 + r() * 10 * (0.5 + power); this.st[o + 5] = Math.sin(a) * sp + dz * sp * 0.6;
      this.st[o + 6] = 0;
      this.st[o + 7] = 4 + r() * 8;
      this.st[o + 8] = r() * 6.28;
    }
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i++) { this.st[i * 9 + 6] = CONFETTI_LIFE; this.mesh.setMatrixAt(i, this.zero); }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    const h = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;
    let any = false;
    for (let i = 0; i < this.capacity; i++) {
      const o = i * 9;
      const age = this.st[o + 6]!;
      if (age >= CONFETTI_LIFE) continue;
      any = true;
      const t = age + h;
      this.st[o + 6] = t;
      if (t >= CONFETTI_LIFE) { this.mesh.setMatrixAt(i, this.zero); continue; }
      // paper: falls slowly, flutters, air drag
      const drag = Math.exp(-2.2 * h);
      this.st[o + 3]! *= drag; this.st[o + 5]! *= drag;
      this.st[o + 4] = Math.max(-5, this.st[o + 4]! * drag - 16 * h);
      this.st[o]! += (this.st[o + 3]! + Math.sin(t * 7 + this.st[o + 8]!) * 1.2) * h;
      this.st[o + 1] = Math.max(0.15, this.st[o + 1]! + this.st[o + 4]! * h);
      this.st[o + 2]! += this.st[o + 5]! * h;
      const sp = this.st[o + 7]!, ph = this.st[o + 8]!;
      const onFloor = this.st[o + 1]! <= 0.16;
      this.e.set(onFloor ? Math.PI / 2 : t * sp + ph, onFloor ? ph : t * sp * 0.7, onFloor ? 0 : t * sp * 0.4);
      this.q.setFromEuler(this.e);
      const fade = Math.min(1, (CONFETTI_LIFE - t) * 3);
      this.s.set(fade, fade, fade);
      this.p.set(this.st[o]!, this.st[o + 1]!, this.st[o + 2]!);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const STAR_LIFE = 0.9;

export class StarPops {
  readonly mesh: THREE.InstancedMesh;
  private readonly st: Float32Array;   // x, y, z, age, scale
  private next = 0;
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly zero = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(readonly capacity: number) {
    const mat = new THREE.MeshStandardMaterial({ color: '#ffcc33', emissive: '#ffa800', emissiveIntensity: 0.6, metalness: 0.5, roughness: 0.25 });
    this.mesh = new THREE.InstancedMesh(starGeometry(), mat, capacity);
    this.mesh.name = 'starPops';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.st = new Float32Array(capacity * 5);
    for (let i = 0; i < capacity; i++) { this.st[i * 5 + 3] = STAR_LIFE; this.mesh.setMatrixAt(i, this.zero); }
  }

  emit(x: number, y: number, z: number, scale = 1): void {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    const o = i * 5;
    this.st[o] = x; this.st[o + 1] = y; this.st[o + 2] = z; this.st[o + 3] = 0; this.st[o + 4] = scale;
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i++) { this.st[i * 5 + 3] = STAR_LIFE; this.mesh.setMatrixAt(i, this.zero); }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  get alive(): number {
    let n = 0;
    for (let i = 0; i < this.capacity; i++) if (this.st[i * 5 + 3]! < STAR_LIFE) n++;
    return n;
  }

  update(dt: number, cameraQuat: THREE.Quaternion): void {
    const h = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;
    let any = false;
    for (let i = 0; i < this.capacity; i++) {
      const o = i * 5;
      if (this.st[o + 3]! >= STAR_LIFE) continue;
      any = true;
      const t = (this.st[o + 3]! += h);
      if (t >= STAR_LIFE) { this.mesh.setMatrixAt(i, this.zero); continue; }
      const k = t / STAR_LIFE;
      // pops up, overshoots in size, spins, shrinks away
      const sc = this.st[o + 4]! * (k < 0.25 ? 1.3 * (k / 0.25) : 1.3 - (k - 0.25) * 1.6) * 1.2;
      this.p.set(this.st[o]!, this.st[o + 1]! + 1.5 + k * 3.2, this.st[o + 2]!);
      this.q.setFromAxisAngle(this.up, k * 7);
      this.q.premultiply(cameraQuat); // facing the camera, spinning about its own up
      this.s.setScalar(Math.max(0, sc));
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
