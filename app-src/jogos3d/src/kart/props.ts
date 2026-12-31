import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, paintedTexture } from '../drag/textures';
import { M, ball, cyl } from './kartModel';
import { GLOSS, pegToy } from './life';
import type { Runner } from './place';
import { Surfaces, partsDepthMaterial, surfaceMaterial, type Finish, type PartsUniform } from './surface';
import { LENGTH, edgeAt, offsetPoint, pointAt, riseAt } from './track';

/**
 * What the outdoor places and the fort are dressed with: things that move (one mesh whose rigid parts take
 * their matrices from a uniform array), a crowd of peg toys, grass and flowers swaying in one shader, soft
 * lights, a painted horizon. Each owns its geometry, material and textures: disposing the tree frees all.
 */

type G2 = CanvasRenderingContext2D;
export const SOFT: Finish = { rough: 0.8, fuzz: 0.35 };
export { GLOSS };

/** Rigid moving parts, one draw call. */
export class Movers {
  readonly surf = new Surfaces();
  private readonly parts: PartsUniform;
  private depth: THREE.Material | null = null;
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  constructor(readonly count: number) { this.parts = { value: Array.from({ length: count }, () => new THREE.Matrix4()) }; }
  add(g: THREE.BufferGeometry, color: string, f: Finish, part: number, m?: THREE.Matrix4): void { this.surf.add(g, color, f, m, part); }
  place(part: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): void {
    this.parts.value[part]!.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz, 'YXZ')), this.s.set(sx, sy, sz));
  }
  mesh(top: boolean, name: string): THREE.Mesh {
    const m = new THREE.Mesh(this.surf.merge(), surfaceMaterial(top, this.parts));
    m.name = name;
    m.frustumCulled = false;      // (its parts are placed by the shader, all round the place)
    m.matrixAutoUpdate = false;
    m.customDepthMaterial = this.depth = partsDepthMaterial(this.parts);
    return m;
  }
  dispose(): void { this.depth?.dispose(); }
}

export interface Seat { x: number; y: number; z: number; yaw: number }
const BODIES = ['#ff5470', '#2f7fe0', '#ffd23a', '#37c26a', '#8f5bea', '#ff8a1f', '#22b8c4'], SKINS = ['#c98b52', '#fff1e0', '#9aa4b8', '#ffd84f'];
/** Peg toys watching the race: they hop as the karts go by. `first`: their first part in the movers. */
export class Crowd {
  private readonly ex: Float32Array;
  constructor(private readonly movers: Movers, private readonly first: number, private readonly seats: readonly Seat[]) {
    this.ex = new Float32Array(seats.length);
    seats.forEach((_, i) => { const kind = (i * 5 + (i >> 2)) % 4; pegToy(movers.surf, first + i, kind, BODIES[(i * 2 + (i >> 1)) % 7]!, SKINS[kind]!); });
  }
  update(t: number, dt: number, karts: readonly Runner[], mo: number): void {
    this.seats.forEach((s, i) => {
      let near = Infinity;
      for (const k of karts) near = Math.min(near, (k.x - s.x) ** 2 + (k.z - s.z) ** 2);
      const want = near < 30 * 30 ? 1 : 0.08;
      this.ex[i]! += (want - this.ex[i]!) * Math.min(1, dt * (want > 0.5 ? 6 : 1.2));
      const ex = this.ex[i]!, beat = Math.abs(Math.sin(t * 5.6 + i * 1.7)), sq = 1 + (0.5 - Math.min(0.5, beat)) * -0.22 * ex;
      this.movers.place(this.first + i, s.x, s.y + beat * ex * 1.15 * mo, s.z, 0, s.yaw + Math.sin(t * 1.1 + i) * 0.16, Math.sin(t * 2.8 + i * 2.1) * 0.09 * mo, 2 - sq, sq, 2 - sq);
    });
  }
}

/** Distance from a point on the floor to the road's edge (negative: on it), with where along it that is. */
export function offRoad(x: number, z: number): number {
  let best = Infinity;
  for (let s = 0; s < LENGTH; s += 3) {
    const p = pointAt(s), d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d2 > 900 || d2 > (best + 17) ** 2) continue;
    // on which side of the road is it?
    const l = offsetPoint(s, 1), side = (x - p.x) * (l.x - p.x) + (z - p.z) * (l.z - p.z);
    best = Math.min(best, Math.sqrt(d2) - edgeAt(s, side));
  }
  return best;
}
/** Points beside the road every `step`, `off` (to `off + spread`) from its edge, both sides; not where it climbs. */
export function roadside(step: number, off: number, spread: number, seed: number, each: (x: number, z: number, s: number, side: 1 | -1, r: () => number) => void): void {
  const r = mulberry32(seed);
  for (let s = 2; s < LENGTH - 2; s += step) for (const side of [-1, 1] as const) {
    const at = s + r() * step * 0.7, p = offsetPoint(at, side * (edgeAt(at, side) + off + r() * spread));
    if (riseAt(at) < 0.1) each(p.x, p.z, at, side, r);
  }
}

// ---- plants ---------------------------------------------------------------------------------------

const sway = (mat: THREE.Material, time: THREE.IUniform<number>, key: string): void => {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSway;\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 at = position;
#ifdef USE_INSTANCING
at = vec3( instanceMatrix[3] );
#endif
float w = aSway * ( sin( uTime * 1.5 + at.x * 0.11 + at.z * 0.07 ) + 0.4 * sin( uTime * 3.7 + at.x * 0.5 + at.z * 0.6 ) );
transformed.x += w * 0.5; transformed.z += w * 0.28;`);
    // both faces of a leaf or a petal are lit from above: the light shines through them
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );');
  };
  mat.customProgramCacheKey = () => `kart-sway-${key}`;
};

/** A tapered blade bent over: `up` tall, leaning `lean` out along `yaw`. Colour runs from root to tip. */
function blade(pos: number[], col: number[], sw: number[], idx: number[], x: number, z: number, up: number, w: number, lean: number, yaw: number, root: THREE.Color, tip: THREE.Color, segs = 3): void {
  const o = pos.length / 3, c = Math.cos(yaw), s = Math.sin(yaw), k = new THREE.Color();
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, h = up * u * (1 - 0.12 * u), out = lean * u * u, hw = (w / 2) * (1 - u) ** 0.7;
    k.copy(root).lerp(tip, u);
    for (const e of i === segs ? [0] : [-1, 1]) { pos.push(x + s * out + c * e * hw, h, z + c * out - s * e * hw); col.push(k.r, k.g, k.b); sw.push(u * u * up * 0.16); }
    if (i === segs) idx.push(o + i * 2 - 2, o + i * 2 - 1, o + i * 2);
    else if (i > 0) { const a = o + i * 2; idx.push(a - 2, a - 1, a, a - 1, a + 1, a); }
  }
}
function leafGeometry(pos: number[], col: number[], sw: number[], idx: number[], tilt = 0.35): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
  // lit from above, softly rounded: a blade's own flat faces would flicker
  const n = new Float32Array(pos.length), v = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 3) { v.set(pos[i]! * tilt, 1, pos[i + 2]! * tilt).normalize(); n.set([v.x, v.y, v.z], i); }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.setIndex(idx);
  return g;
}

export interface Tuft { x: number; z: number; size: number }
/** Clumps of grass, in a few instanced patches so the ones behind the camera cost nothing. */
export function grass(tufts: readonly Tuft[], time: THREE.IUniform<number>, colors: { root: string; tip: string; tints: readonly string[] }, blades = 7): THREE.InstancedMesh[] {
  const pos: number[] = [], col: number[] = [], sw: number[] = [], idx: number[] = [], r = mulberry32(5);
  const root = new THREE.Color(colors.root), tip = new THREE.Color(colors.tip);
  for (let i = 0; i < blades; i++) { const a = (i / blades) * 6.28 + r(); blade(pos, col, sw, idx, Math.sin(a) * 0.32, Math.cos(a) * 0.32, 2.6 + r() * 1.9, 0.42, 0.7 + r() * 1.1, a, root, tip); }
  const g = leafGeometry(pos, col, sw, idx), patches = new Map<string, Tuft[]>();
  for (const t of tufts) { const k = `${t.x > 14 ? 1 : 0}${t.z > -62 ? 1 : 0}`; let l = patches.get(k); if (!l) patches.set(k, l = []); l.push(t); }
  const m = new THREE.Matrix4(), tint = colors.tints.map((c) => new THREE.Color(c));
  return [...patches.values()].map((list, n) => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    sway(mat, time, 'grass');
    const im = new THREE.InstancedMesh(n ? g.clone() : g, mat, list.length);
    list.forEach((t, i) => { im.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, -0.05, t.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28), new THREE.Vector3(t.size, t.size * (0.85 + r() * 0.3), t.size))); im.setColorAt(i, tint[Math.floor(r() * tint.length)]!); });
    im.name = 'grass';
    im.userData.flat = true;
    im.matrixAutoUpdate = false;
    im.computeBoundingSphere();
    return im;
  });
}

/** Flowers and leaves, merged, swaying together. */
export class Flora {
  private readonly geos: THREE.BufferGeometry[] = [];
  constructor(private readonly seed: number, private readonly r = mulberry32(seed)) {}
  get empty(): boolean { return this.geos.length === 0; }
  private put(pos: number[], col: number[], sw: number[], idx: number[], x: number, z: number, size: number, y = 0, lean = 0): void {
    this.geos.push(leafGeometry(pos, col, sw, idx, 0.12).applyMatrix4(M(x, y, z, this.r() * 6.28, size, size, size, lean)));
  }
  private stem(pos: number[], col: number[], sw: number[], idx: number[], h: number, w: number): void {
    const a = new THREE.Color('#2f8a3c'), b = new THREE.Color('#6cc04a'), o = pos.length / 3;
    for (const y of [0, h]) for (let i = 0; i < 4; i++) { const t = (i / 4) * 6.28; pos.push(Math.cos(t) * w, y, Math.sin(t) * w); const c = y ? b : a; col.push(c.r, c.g, c.b); sw.push(y * 0.13); }
    for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; idx.push(o + i, o + 4 + i, o + n, o + n, o + 4 + i, o + 4 + n); }
    for (let i = 0; i < 2; i++) blade(pos, col, sw, idx, 0, 0, h * 0.5, h * 0.12, h * 0.26, i * 3 + this.r() * 2, a, b);
  }
  /** A daisy (or, with a big dark heart, a sunflower): open to the sky, a little towards the road. */
  daisy(x: number, z: number, h: number, petal: string, heart: string, petals = 9, R = h * 0.26, heartR = R * 0.36): void {
    const pos: number[] = [], col: number[] = [], sw: number[] = [], idx: number[] = [], c = new THREE.Color(petal), d = c.clone().multiplyScalar(0.72);
    this.stem(pos, col, sw, idx, h, 0.035 * h ** 0.8);
    const s = h * 0.13, tilt = 0.5, at = (rr: number, a: number, y: number): [number, number, number] => { const px = Math.sin(a) * rr, pz = Math.cos(a) * rr; return [px, h + y * Math.cos(tilt) - pz * Math.sin(tilt), pz * Math.cos(tilt) + y * Math.sin(tilt)]; };
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * 6.283, w = 3.3 / petals, o = pos.length / 3;
      for (const [rr, aa, y, k] of [[heartR * 0.7, a, 0, d], [R * 0.7, a - w * 0.62, R * 0.12, c], [R * 0.7, a + w * 0.62, R * 0.12, c], [R, a - w * 0.26, R * 0.05, c], [R, a + w * 0.26, R * 0.05, c]] as const) { pos.push(...at(rr, aa, y)); col.push(k.r, k.g, k.b); sw.push(s); }
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
    }
    const hc = new THREE.Color(heart), o = pos.length / 3, n = 9;
    pos.push(...at(0, 0, heartR * 0.7)); col.push(hc.r * 1.15, hc.g * 1.15, hc.b * 1.15); sw.push(s);
    for (let i = 0; i < n; i++) { pos.push(...at(heartR, (i / n) * 6.283, R * 0.05)); col.push(hc.r * 0.8, hc.g * 0.8, hc.b * 0.8); sw.push(s); idx.push(o, o + 1 + i, o + 1 + ((i + 1) % n)); }
    this.put(pos, col, sw, idx, x, z, 1);
  }
  /** A tulip: a cup of petals. */
  tulip(x: number, z: number, h: number, petal: string): void {
    const pos: number[] = [], col: number[] = [], sw: number[] = [], idx: number[] = [], c = new THREE.Color(petal), d = c.clone().multiplyScalar(0.6), e = c.clone().lerp(new THREE.Color('#ffffff'), 0.25), R = h * 0.13;
    this.stem(pos, col, sw, idx, h, 0.035 * h ** 0.8);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.283, w = 0.62, o = pos.length / 3;
      for (const [rr, aa, y, k] of [[R * 0.25, a, 0, d], [R, a - w, R * 1.1, c], [R, a + w, R * 1.1, c], [R * 1.02, a - w * 0.55, R * 2.2, e], [R * 1.02, a + w * 0.55, R * 2.2, e], [R * (i % 2 ? 1.1 : 0.85), a, R * 2.75, e]] as const) { pos.push(Math.sin(aa) * rr, h + y, Math.cos(aa) * rr); col.push(k.r, k.g, k.b); sw.push(h * 0.13); }
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4);
    }
    this.put(pos, col, sw, idx, x, z, 1);
  }
  /** A tuft of broad leaves (carrot tops, a plant in a pot, seaweed). */
  leaves(x: number, y: number, z: number, h: number, n: number, root: string, tip: string, wide = 0.2): void {
    const pos: number[] = [], col: number[] = [], sw: number[] = [], idx: number[] = [], a = new THREE.Color(root), b = new THREE.Color(tip);
    for (let i = 0; i < n; i++) blade(pos, col, sw, idx, 0, 0, h * (0.7 + this.r() * 0.45), h * wide, h * (0.25 + this.r() * 0.4), (i / n) * 6.28 + this.r(), a, b);
    this.put(pos, col, sw, idx, x, z, 1, y);
  }
  mesh(time: THREE.IUniform<number>): THREE.Mesh {
    const g = mergeGeometries(this.geos);
    for (const x of this.geos) x.dispose();
    this.geos.length = 0;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    sway(mat, time, 'flora');
    const m = new THREE.Mesh(g, mat);
    m.name = 'flowers';
    m.matrixAutoUpdate = false;
    return m;
  }
}

// ---- horizon, ground, lights ------------------------------------------------------------------------

/** A painted horizon all round (unlit, no fog), its lower edge at `y0`. */
export function horizon(paint: (g: G2, w: number, h: number) => void, w: number, r: number, h: number, y0: number, dim = 1): THREE.Mesh {
  const tex = paintedTexture(w, w / 4, paint);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = -2;            // seen from inside, twice round
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 40, 1, true), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, color: new THREE.Color().setScalar(dim) }));
  m.position.set(14, y0 + h / 2, -65);
  m.name = 'horizon';
  m.userData.unlit = true;
  m.updateMatrix();
  m.matrixAutoUpdate = false;
  return m;
}

/** The ground: a big sheet of a repeating picture. */
export function ground(map: THREE.Texture, tile: number, size = 900, rough = 0.95): THREE.Mesh {
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(size / tile, size / tile);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, roughness: rough }));
  m.position.set(14, 0, -65);
  m.name = 'floor';
  m.updateMatrix();
  m.matrixAutoUpdate = false;
  return m;
}

const GLOW_VERT = `attribute vec3 aAt; attribute vec4 aLight; uniform float uTime; varying vec2 vP; varying vec3 vC;
void main() { vP = position.xy * 2.0; float tw = 0.86 + 0.14 * sin(uTime * 2.2 + aAt.x * 1.7 + aAt.z); vC = aLight.rgb * tw;
vec4 mv = modelViewMatrix * vec4(aAt, 1.0); mv.xy += position.xy * aLight.a; vC *= 1.0 / (1.0 + max(0.0, -mv.z) / 60.0); mv.z += 0.3; gl_Position = projectionMatrix * mv; }`;
const GLOW_FRAG = `varying vec2 vP; varying vec3 vC; void main() { float a = max(0.0, 1.0 - length(vP)); gl_FragColor = vec4(vC * a * a, 1.0);
#include <colorspace_fragment>
}`;
/** Soft halos facing the camera, all one draw: x, y, z, colour, size, strength. */
export function glows(list: ReadonlyArray<readonly [number, number, number, string, number, number]>, time: THREE.IUniform<number>): THREE.Mesh {
  const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(), at = new Float32Array(list.length * 3), li = new Float32Array(list.length * 4), c = new THREE.Color();
  list.forEach(([x, y, z, col, size, k], i) => { at.set([x, y, z], i * 3); c.set(col); li.set([c.r * k, c.g * k, c.b * k, size], i * 4); });
  g.index = quad.index;
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 3));
  g.setAttribute('aLight', new THREE.InstancedBufferAttribute(li, 4));
  g.instanceCount = list.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: time }, vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  m.name = 'glows';
  m.userData.unlit = true;
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}

/** A light bulb's worth of geometry for the kits. */
export const bulb = (r = 0.5): THREE.BufferGeometry => ball(r, 8, 6);
export const tube = (pts: ReadonlyArray<readonly [number, number, number]>, r: number, seg = 40, sides = 7): THREE.BufferGeometry =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), seg, r, sides);
export { M, ball, cyl };
