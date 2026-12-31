import * as THREE from 'three';
import { M, ball, cyl } from './kartModel';
import { Surfaces, partsDepthMaterial, surfaceMaterial, type Finish, type PartsUniform } from './surface';
import { LENGTH, halfWidthAt, leftAt, offsetPoint, pointAt, withTrack } from './track';

/**
 * What moves round the circuit, for show only (the race never touches it): little peg toys on stands that hop
 * as the karts go by, a wooden train on an oval, a toy plane and a star mobile overhead, pinwheels by the
 * bends, and bunting stirring in the air. Everything solid is one mesh whose rigid parts take their matrices
 * from a uniform array, as the toy drivers do; the bunting is one more, moved by its vertex shader.
 */

export interface Stand { x: number; z: number; yaw: number; n: number; w: number }
/** The grandstands: on the infield, facing the road. */
export const STANDS: readonly Stand[] = withTrack('room', () => ([[LENGTH - 20, 11.5, 8], [158, 17.5, 7], [440, 13, 6], [690, 13, 5]] as const).map(([s, lat, n]) => {
  const p = offsetPoint(s, lat), l = leftAt(s);
  return { x: p.x, z: p.z, yaw: Math.atan2(-l.x, -l.z), n, w: Math.ceil(n / 2) * 3.3 + 1.6 };
}));
export const STEP_Y = [1.5, 3.3] as const;
/** The train's oval. */
export const OVAL = { x: 2, z: -34, rx: 31, rz: 20 } as const;
/** The pinwheels: where along the road, and on which side. */
const WHEEL_SPOTS: ReadonlyArray<readonly [number, 1 | -1]> = [[10, 1], [90, -1], [128, 1], [222, -1], [336, 1], [452, -1], [530, 1], [704, 1]];
export const PINWHEELS = withTrack('room', () => WHEEL_SPOTS.map(([s, side]) => {
  const p = offsetPoint(s, side * (halfWidthAt(s) + 3.4)), back = pointAt(s - 22);
  return { x: p.x, z: p.z, yaw: Math.atan2(back.x - p.x, back.z - p.z) };
}));
const POLE_H = 6.2;
export const MOBILE = { x: 78, y: 19, z: -127 } as const;

/** One string of flags: from, to, how far it sags. */
export type FlagString = readonly [number, number, number, number, number, number, number];

const CARS = 5;
const CROWD = STANDS.reduce((n, s) => n + s.n, 0);
const P_TRAIN = CROWD, P_PLANE = P_TRAIN + CARS, P_PROP = P_PLANE + 1, P_MOBILE = P_PROP + 1, P_WHEELS = P_MOBILE + 1;
export const PARTS = P_WHEELS + PINWHEELS.length;

export const GLOSS: Finish = { rough: 0.3, coat: 0.7 }, SOFT: Finish = { rough: 0.8, fuzz: 0.35 }, WOOD: Finish = { rough: 0.55 }, SHINY: Finish = { rough: 0.25, metal: 0.8 };
const box = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d);

/** A peg toy about 3.4 tall, facing +z, feet at the origin. */
export function pegToy(s: Surfaces, part: number, kind: number, body: string, skin: string): void {
  const dark = '#1d1a22';
  s.add(new THREE.LatheGeometry([[0, 0], [0.86, 0], [0.95, 0.35], [0.78, 1.2], [0.5, 1.75], [0, 1.85]].map(([x, y]) => new THREE.Vector2(x, y)), 10), body, GLOSS, undefined, part);
  s.add(ball(0.82, 11, 8), skin, SOFT, M(0, 2.35, 0), part);
  for (const e of [-1, 1]) {
    s.add(ball(0.13, 6, 4), dark, GLOSS, M(e * 0.3, 2.48, 0.72), part);
    // arms up, cheering
    s.add(new THREE.CapsuleGeometry(0.17, 0.75, 2, 6), kind % 2 ? skin : body, GLOSS, M(e * 0.92, 1.9, 0.1, 0, 1, 1, 1, 0, -e * 0.62), part);
    if (kind === 0) s.add(ball(0.32, 8, 6), skin, SOFT, M(e * 0.58, 3.0, 0), part);                                  // bear
    else if (kind === 1) s.add(ball(1, 8, 6), skin, SOFT, M(e * 0.36, 3.5, -0.05, 0, 0.2, 0.72, 0.16, 0, -e * 0.14), part);   // rabbit
    else if (kind === 2) s.add(new THREE.ConeGeometry(0.32, 0.6, 5), skin, SOFT, M(e * 0.5, 3.12, 0, 0, 1, 1, 1, 0, -e * 0.35), part);   // cat
  }
  if (kind === 3) { // chick: a beak and a tuft
    s.add(new THREE.ConeGeometry(0.24, 0.5, 6), '#ff8a1f', GLOSS, M(0, 2.3, 0.95, 0, 1, 1, 1, Math.PI / 2), part);
    s.add(new THREE.ConeGeometry(0.16, 0.6, 5), '#ff8a1f', GLOSS, M(0, 3.35, 0), part);
  } else {
    s.add(ball(0.27, 8, 6), '#fff4e2', SOFT, M(0, 2.2, 0.68, 0, 1.2, 0.85, 0.8), part);
    s.add(ball(0.1, 6, 5), dark, GLOSS, M(0, 2.3, 0.92), part);
  }
  if (part % 3 === 0) { // a pennant in one hand
    s.add(cyl(0.05, 0.05, 1.9, 5), '#fff4e2', WOOD, M(1.3, 3.1, 0.15), part);
    s.add(box(0.95, 0.6, 0.06), ['#ffd23a', '#ff5470', '#37b6ff'][part % 9 / 3 | 0]!, GLOSS, M(1.8, 3.7, 0.15), part);
  }
}

function buildTrain(s: Surfaces): void {
  const wheels = (part: number, zs: readonly number[], r: number): void => { for (const z of zs) for (const e of [-1, 1]) s.add(cyl(r, r, 0.4, 14), '#ffd23a', GLOSS, M(e * 1.45, r, z, 0, 1, 1, 1, 0, Math.PI / 2), part); };
  const loco = P_TRAIN;
  s.add(box(2.6, 0.7, 6.4), '#2468e8', GLOSS, M(0, 1.25, 0), loco);
  s.add(cyl(1.15, 1.15, 3.8, 18), '#f04438', GLOSS, M(0, 2.55, 0.9, 0, 1, 1, 1, Math.PI / 2), loco);
  s.add(cyl(1.2, 1.2, 0.4, 18), '#ffd23a', GLOSS, M(0, 2.55, 2.85, 0, 1, 1, 1, Math.PI / 2), loco);
  s.add(box(2.7, 2.9, 2.2), '#2468e8', GLOSS, M(0, 3, -2), loco);
  s.add(box(3.2, 0.4, 2.9), '#ffd23a', GLOSS, M(0, 4.6, -2), loco);
  s.add(box(2.74, 1.1, 1.2), '#c9f0ff', GLOSS, M(0, 3.5, -2), loco);
  s.add(cyl(0.65, 0.4, 1.5, 12), '#2468e8', GLOSS, M(0, 4.3, 1.8), loco);
  s.add(ball(0.5, 10, 7), '#ffd23a', SHINY, M(0, 3.8, 0.3), loco);
  wheels(loco, [-2, 0.2, 2.2], 0.95);
  const cols = ['#37c26a', '#ff9f1c', '#8f5bea', '#ff5c93'];
  for (let i = 1; i < CARS; i++) {
    const p = P_TRAIN + i, c = cols[i - 1]!;
    s.add(box(2.6, 1.2, 4.6), c, GLOSS, M(0, 1.6, 0), p);
    s.add(box(2.8, 0.25, 4.8), '#fff4e2', GLOSS, M(0, 2.25, 0), p);
    s.add(cyl(0.14, 0.14, 1.6, 6), '#5b4632', WOOD, M(0, 1.1, 2.9, 0, 1, 1, 1, Math.PI / 2), p);
    wheels(p, [-1.4, 1.4], 0.75);
    // the load: a ball, blocks, stars of cheese-coloured bricks, a teddy's friend
    if (i === 1) { s.add(ball(1.3, 14, 10), '#ff5470', GLOSS, M(0, 3.1, 0.3), p); s.add(ball(0.8, 12, 8), '#37b6ff', GLOSS, M(0.1, 2.9, -1.4), p); }
    else if (i === 2) for (const [x, y, z, k] of [[-0.5, 3, 1, '#37b6ff'], [0.5, 3, -0.5, '#37c26a'], [0, 4.3, 0.2, '#ffd23a']] as const) s.add(box(1.3, 1.3, 1.3), k, GLOSS, M(x, y, z, z), p);
    else if (i === 3) for (const z of [-1.2, 1.2]) s.add(new THREE.ConeGeometry(1, 2.4, 4), z < 0 ? '#ffd23a' : '#ff8a1f', GLOSS, M(0, 3.5, z, Math.PI / 4), p);
    else { s.add(ball(1.05, 12, 9), '#c98b52', SOFT, M(0, 3.1, 0), p); s.add(ball(0.8, 12, 9), '#c98b52', SOFT, M(0, 4.5, 0.1), p); for (const e of [-1, 1]) s.add(ball(0.3, 7, 5), '#c98b52', SOFT, M(e * 0.6, 5.15, 0.1), p); }
  }
}

function buildPlane(s: Surfaces): void {
  const p = P_PLANE;
  s.add(new THREE.CapsuleGeometry(1.1, 5, 4, 14), '#ff4b4b', GLOSS, M(0, 0, 0, 0, 1, 1, 1, Math.PI / 2), p);
  s.add(cyl(1.16, 1.16, 1, 14), '#fff4e2', GLOSS, M(0, 0, 2.2, 0, 1, 1, 1, Math.PI / 2), p);
  for (const y of [-0.35, 1.75]) s.add(box(12, 0.28, 2.3), '#ffd23a', GLOSS, M(0, y, 0.9), p);
  for (const e of [-1, 1]) { s.add(cyl(0.1, 0.1, 2.1, 6), '#fff4e2', GLOSS, M(e * 4.2, 0.7, 1.2), p); s.add(ball(0.55, 8, 6), '#2a2d38', GLOSS, M(e * 1.2, -1.7, 1.4), p); }
  s.add(box(4.4, 0.24, 1.4), '#ffd23a', GLOSS, M(0, 0.2, -3.2), p);
  s.add(box(0.24, 1.9, 1.5), '#2f7fe0', GLOSS, M(0, 1.1, -3.3), p);
  s.add(ball(0.75, 10, 8), '#c98b52', SOFT, M(0, 1.35, -0.6), p);
  s.add(ball(0.35, 8, 6), '#2f7fe0', GLOSS, M(0, 0, 3.7), P_PROP);
  s.add(box(0.42, 4.2, 0.14), '#fff4e2', GLOSS, M(0, 0, 3.8), P_PROP);
}

export function starGeo(r: number, depth: number): THREE.BufferGeometry {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.5 : r; if (i) sh.lineTo(Math.cos(a) * q, Math.sin(a) * q); else sh.moveTo(Math.cos(a) * q, Math.sin(a) * q); }
  return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

function buildMobile(s: Surfaces): void {
  const p = P_MOBILE, string = (x: number, y: number, z: number, l: number): void => { s.add(cyl(0.05, 0.05, l, 4), '#ffffff', WOOD, M(x, y + l / 2, z), p); };
  string(0, 6, 0, 30);
  for (const a of [0, Math.PI / 2]) s.add(cyl(0.22, 0.22, 17, 8), '#e9c38c', WOOD, M(0, 6, 0, a, 1, 1, 1, 0, Math.PI / 2), p);
  [['#ffd23a', 8, 0, 3.4], ['#ff5c93', -8, 0, 2], ['#37b6ff', 0, 8, 2.6], ['#8f5bea', 0, -8, 1.6]].forEach(([c, x, z, l]) => {
    string(x as number, 6 - (l as number), z as number, l as number);
    s.add(starGeo(2, 0.6), c as string, GLOSS, M(x as number, 6 - (l as number) - 1.6, z as number), p);
  });
  s.add(ball(1.7, 14, 10), '#ff8a1f', GLOSS, M(0, 3.4, 0), p);
  s.add(new THREE.TorusGeometry(2.5, 0.22, 5, 20), '#fff4e2', GLOSS, M(0, 3.4, 0, 0, 1, 1, 1, Math.PI / 2 - 0.35), p);
}

function buildPinwheel(s: Surfaces, part: number, i: number): void {
  const pal = [['#ff5470', '#ffd23a'], ['#2f9bff', '#ffffff'], ['#8f5bea', '#ffd23a'], ['#ff8a1f', '#37d0c0']][i % 4]!;
  // four folded sails, each a triangle standing off the wheel's plane (both faces)
  for (let k = 0; k < 4; k++) {
    const R = 2.5, tri = [0, 0, 0.1, R, 0, 0.1, R * 0.72, R * 0.72, 0.1, 0, 0, 0.1, R * 0.72, R * 0.72, 0.1, 0.1, 0.45, 0.75];
    for (const back of [false, true]) {
      const v = back ? [tri.slice(0, 3), tri.slice(6, 9), tri.slice(3, 6), tri.slice(9, 12), tri.slice(15, 18), tri.slice(12, 15)].flat() : tri;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      s.add(g, k % 2 ? pal[0]! : pal[1]!, GLOSS, M(0, 0, back ? -0.02 : 0, 0, 1, 1, 1, 0, (k * Math.PI) / 2), part);
    }
  }
  s.add(ball(0.34, 8, 6), '#fff4e2', GLOSS, M(0, 0, 0.6), part);
}

/** Pennants hung on strings, one merged two-sided mesh; `aSway` is 1 at each tip. */
export function buildBunting(strings: readonly FlagString[], time: THREE.IUniform<number>): THREE.Mesh {
  const pos: number[] = [], col: number[] = [], sway: number[] = [], idx: number[] = [];
  const cols = ['#ff4f5e', '#ffd23a', '#2f9bff', '#3fcb78', '#ffffff', '#ff8fbe'].map((c) => new THREE.Color(c)), cord = new THREE.Color('#fff4e2');
  const v = (x: number, y: number, z: number, c: THREE.Color, w: number): number => { pos.push(x, y, z); col.push(c.r, c.g, c.b); sway.push(w); return pos.length / 3 - 1; };
  let f = 0;
  for (const [ax, ay, az, bx, by, bz, sag] of strings) {
    const len = Math.hypot(bx - ax, by - ay, bz - az), n = Math.max(2, Math.round(len / 2.6));
    const at = (u: number): [number, number, number] => [ax + (bx - ax) * u, ay + (by - ay) * u - sag * 4 * u * (1 - u), az + (bz - az) * u];
    for (let i = 0; i < n; i++) {
      const a = at(i / n), b = at((i + 1) / n), c = cols[f++ % cols.length]!;
      const p = v(a[0], a[1], a[2], cord, 0), q = v(b[0], b[1], b[2], cord, 0), r = v(a[0], a[1] - 0.12, a[2], cord, 0), t = v(b[0], b[1] - 0.12, b[2], cord, 0);
      idx.push(p, r, q, q, r, t);
      const lerp = (u: number, y: number, w: number): number => v(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - y, a[2] + (b[2] - a[2]) * u, c, w);
      idx.push(lerp(0.1, 0.1, 0), lerp(0.5, 2.3, 1), lerp(0.9, 0.1, 0));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSway;\nuniform float uTime;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat w = aSway * sin( uTime * 2.6 + position.x * 0.45 + position.z * 0.6 );\ntransformed.z += w * 0.45;\ntransformed.x += w * 0.3;');
  };
  mat.customProgramCacheKey = () => 'kart-bunting';
  const m = new THREE.Mesh(g, mat);
  m.name = 'bunting';
  m.matrixAutoUpdate = false;
  return m;
}

interface Runner { x: number; z: number }

export class Life {
  readonly group = new THREE.Group();
  private readonly parts: PartsUniform = { value: Array.from({ length: PARTS }, () => new THREE.Matrix4()) };
  private readonly time = { value: 0 };
  private readonly seats: Float32Array;      // x, y, z, yaw, excitement of each spectator
  private readonly depth: THREE.Material;
  private train = 0;
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();
  /** The top of the train's funnel (the scene lets puffs of steam out there). */
  readonly funnel = new THREE.Vector3();

  constructor(top: boolean, strings: readonly FlagString[], private readonly motion = 1) {
    this.group.name = 'toyLife';
    const s = new Surfaces();
    this.seats = new Float32Array(CROWD * 5);
    const bodies = ['#ff5470', '#2f7fe0', '#ffd23a', '#37c26a', '#8f5bea', '#ff8a1f', '#22b8c4'], skins = ['#c98b52', '#fff1e0', '#9aa4b8', '#ffd84f'];
    let i = 0;
    for (const st of STANDS) for (let k = 0; k < st.n; k++) {
      const row = k % 2, along = (Math.floor(k / 2) - (Math.ceil(st.n / 2) - 1) / 2) * 3.3 + (row ? 0.9 : -0.6), back = row ? -1.6 : 1.1;
      const c = Math.cos(st.yaw), n = Math.sin(st.yaw), kind = (i * 5 + (i >> 2)) % 4;
      this.seats.set([st.x + along * c + back * n, STEP_Y[row]!, st.z - along * n + back * c, st.yaw, 0], i * 5);
      pegToy(s, i, kind, bodies[(i * 2 + row) % bodies.length]!, skins[kind]!);
      i++;
    }
    buildTrain(s);
    buildPlane(s);
    buildMobile(s);
    PINWHEELS.forEach((_, k) => buildPinwheel(s, P_WHEELS + k, k));
    const mesh = new THREE.Mesh(s.merge(), surfaceMaterial(top, this.parts));
    mesh.name = 'toyLifeParts';
    mesh.frustumCulled = false;      // (its parts are placed by the shader, all round the room)
    mesh.matrixAutoUpdate = false;
    this.depth = partsDepthMaterial(this.parts);
    mesh.customDepthMaterial = this.depth;
    const flags = buildBunting(strings, this.time);
    this.group.add(mesh, flags);
    this.update(0, []);
  }

  private place(part: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx = 1, sy = 1): void {
    this.parts.value[part]!.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz, 'YXZ')), this.s.set(sx, sy, sx));
  }

  /** `karts`: who is racing past (the crowd hops when they are near). */
  update(dt: number, karts: readonly Runner[]): void {
    const t = (this.time.value += dt), mo = 0.35 + 0.65 * this.motion, seats = this.seats;
    for (let i = 0; i < CROWD; i++) {
      const o = i * 5, x = seats[o]!, z = seats[o + 2]!;
      let near = Infinity;
      for (let k = 0; k < karts.length; k++) { const dx = karts[k]!.x - x, dz = karts[k]!.z - z, d = dx * dx + dz * dz; if (d < near) near = d; }
      const want = near < 26 * 26 ? 1 : 0.08;
      seats[o + 4]! += (want - seats[o + 4]!) * Math.min(1, dt * (want > 0.5 ? 6 : 1.2));
      const ex = seats[o + 4]!, beat = Math.abs(Math.sin(t * 5.6 + i * 1.7)), hop = beat * ex * 1.15 * mo;
      const sq = 1 + (0.5 - Math.min(0.5, beat)) * -0.22 * ex;      // squashed as it lands
      this.place(i, x, seats[o + 1]! + hop, z, 0, seats[o + 3]! + Math.sin(t * 1.1 + i) * 0.16, Math.sin(t * 2.8 + i * 2.1) * 0.09 * mo, 2 - sq, sq);
    }
    // the train goes round its oval at a steady pace, each car a little behind the one in front
    const speed = (a: number): number => 1 / Math.hypot(OVAL.rx * Math.sin(a), OVAL.rz * Math.cos(a));
    this.train += 9 * dt * speed(this.train);
    let a = this.train;
    for (let c = 0; c < CARS; c++) {
      const x = OVAL.x + Math.cos(a) * OVAL.rx, z = OVAL.z + Math.sin(a) * OVAL.rz;
      const yaw = Math.atan2(-Math.sin(a) * OVAL.rx, Math.cos(a) * OVAL.rz), y = 0.55 + Math.abs(Math.sin(t * 9 + c)) * 0.06;
      this.place(P_TRAIN + c, x, y, z, 0, yaw, Math.sin(t * 6 + c * 2) * 0.02);
      if (c === 0) this.funnel.set(x + Math.sin(yaw) * 1.8, y + 5.2, z + Math.cos(yaw) * 1.8);
      for (let k = 0; k < 4; k++) a -= ((c === 0 ? 6.6 : 5.7) / 4) * speed(a);
    }
    // the plane: a wide lazy ring over the infield, banked into it
    const f = t * 0.24, fx = 14 + Math.cos(f) * 62, fz = -66 + Math.sin(f) * 52, fy = 21 + Math.sin(f * 2.3) * 3.5;
    this.place(P_PLANE, fx, fy, fz, -Math.cos(f * 2.3) * 0.12, Math.atan2(-Math.sin(f) * 62, Math.cos(f) * 52), 0.38 + Math.sin(t * 0.9) * 0.06);
    this.m.makeRotationZ(t * 17);
    this.parts.value[P_PROP]!.multiplyMatrices(this.parts.value[P_PLANE]!, this.m);
    this.place(P_MOBILE, MOBILE.x, MOBILE.y, MOBILE.z, Math.sin(t * 0.7) * 0.04, t * 0.35, Math.cos(t * 0.6) * 0.04);
    for (let k = 0; k < PINWHEELS.length; k++) {
      const w = PINWHEELS[k]!;
      this.place(P_WHEELS + k, w.x + Math.sin(w.yaw) * 0.35, POLE_H, w.z + Math.cos(w.yaw) * 0.35, 0, w.yaw, -t * (2.4 + (k % 3) * 0.7));
    }
  }

  /** How excited spectator i is, 0..1 (tests). */
  excitement(i: number): number { return this.seats[i * 5 + 4] ?? 0; }

  /** What the scene's tree-wide clean-up does not reach. */
  dispose(): void { this.depth.dispose(); }
}
export { CROWD, POLE_H };
