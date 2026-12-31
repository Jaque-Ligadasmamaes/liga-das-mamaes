// The toy karts, built in code: chunky tyres, a tube frame with side bars, a rounded nose with the
// number plate, a bucket seat, a little engine and a chrome exhaust, a steering wheel on its column,
// and a pennant on a whip so each kart can be told apart in the pack. Each kart is one merged mesh, its
// paint, rubber and chrome told apart per vertex (surface.ts), and the steering wheel; the wheels, the
// neon strips and the pools of light under all the karts are one instanced mesh each. Local axes: +z forward, +x the kart's left, +y up; 1 unit is
// about 2 cm, as in the playroom.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Bucket } from '../stunt/scenery';
import type { Emblem, KartLook } from './look';
import { MATTE, METAL, PAINT, Surfaces, surfaceMaterial, type Finish } from './surface';

export const M = (x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
export const rbox = (w: number, h: number, d: number, r = 0.05): THREE.BufferGeometry =>
  new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
export const cyl = (rt: number, rb: number, h: number, seg = 16): THREE.BufferGeometry => new THREE.CylinderGeometry(rt, rb, h, seg);
export const ball = (r: number, w = 18, h = 12): THREE.BufferGeometry => new THREE.SphereGeometry(r, w, h);

/** Where things sit on every kart (the driver's seat, the wheel, the axles). */
export const KART = {
  length: 3.3,
  rear: { x: 0.93, z: -0.98, r: 0.42, w: 0.44 },
  front: { x: 0.86, z: 1.04, r: 0.33, w: 0.32 },
  /** The seat: its pan's height, and where its back stands. */
  seat: { y: 0.34, back: -0.74 },
  /** The steering wheel's centre, its radius and its tilt back from vertical (radians). */
  wheel: { y: 0.84, z: 0.4, r: 0.21, tilt: 0.62 },
  /** The mouths of the twin exhausts (x: either side), and how far they point up (radians). */
  exhaust: { x: 0.36, y: 0.87, z: -2.05, up: 0.75 },
  /** Contact footprint for the soft shadow. */
  footprint: { w: 2.3, l: 3.4 },
} as const;

/** The shared materials of the karts and the stand-in drivers (one set per scene: fewer shader programs). */
export interface KartMaterials {
  paint: THREE.MeshStandardMaterial;    // glossy bodywork, helmets
  matte: THREE.MeshStandardMaterial;    // seats, floor, rubber, suits
  metal: THREE.MeshStandardMaterial;    // frame, engine, exhaust
  visor: THREE.MeshStandardMaterial;
  wheel: THREE.MeshStandardMaterial;
  /** The whole kart: paint, rubber and chrome in one draw. */
  kart: THREE.MeshStandardMaterial;
}

export function kartMaterials(top: boolean): KartMaterials {
  const paint = top
    ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.08 })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0 });
  const matte = top
    ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffffff') })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 1 });
  const visor = top
    ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.04, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.02 })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.45 });
  const wheel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 });
  for (const [n, m] of Object.entries({ paint, matte, metal, visor, wheel })) m.name = `kart-${n}`;
  return { paint, matte, metal, visor, wheel, kart: surfaceMaterial(top) };
}

// ---- emblems ----------------------------------------------------------------------------------------

/** An emblem's outlines, about 2 units across, centred. */
export function emblemShape(e: Emblem): THREE.Shape[] {
  const s = new THREE.Shape();
  if (e === 'paw') {
    // a pad and three toes
    s.absellipse(0, -0.38, 0.62, 0.5, 0, Math.PI * 2, false, 0);
    return [s, ...([[-0.66, 0.3, 0.24, 0.32], [0, 0.6, 0.26, 0.36], [0.66, 0.3, 0.24, 0.32]] as const).map(([x, y, rx, ry]) => {
      const t = new THREE.Shape(); t.absellipse(x, y, rx, ry, 0, Math.PI * 2, false, 0); return t;
    })];
  }
  if (e === 'gear') {
    const T = 8;
    for (let i = 0; i < T; i++) {
      for (const [k, r] of [[-0.3, 0.72], [-0.2, 1], [0.2, 1], [0.3, 0.72]] as const) {
        const a = ((i + k) / T) * Math.PI * 2;
        if (i === 0 && k === -0.3) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
    }
    s.closePath();
    const hole = new THREE.Path();
    hole.absellipse(0, 0, 0.34, 0.34, 0, Math.PI * 2, true, 0);
    s.holes.push(hole);
    return [s];
  }
  if (e === 'drop') {
    s.moveTo(0, 1.05);
    s.bezierCurveTo(0.2, 0.55, 0.72, 0.15, 0.72, -0.32);
    s.bezierCurveTo(0.72, -0.75, 0.38, -1, 0, -1);
    s.bezierCurveTo(-0.38, -1, -0.72, -0.75, -0.72, -0.32);
    s.bezierCurveTo(-0.72, 0.15, -0.2, 0.55, 0, 1.05);
    return [s];
  }
  if (e === 'leaf') {
    s.moveTo(-0.9, -0.95);
    s.bezierCurveTo(-1.05, 0.2, -0.4, 0.95, 0.95, 0.95);
    s.bezierCurveTo(1, -0.4, 0.25, -1.05, -0.62, -0.8);
    s.closePath();
    return [s];
  }
  if (e === 'star') {
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 === 0 ? 1 : 0.45;
      if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  } else if (e === 'bolt') {
    const p = [[0.25, 1], [-0.55, -0.1], [-0.05, -0.1], [-0.3, -1], [0.6, 0.2], [0.08, 0.2], [0.45, 1]];
    p.forEach(([x, y], i) => (i === 0 ? s.moveTo(x!, y!) : s.lineTo(x!, y!)));
  } else if (e === 'heart') {
    s.moveTo(0, -0.95);
    s.bezierCurveTo(-0.35, -0.6, -1.05, -0.2, -1.0, 0.35);
    s.bezierCurveTo(-0.95, 0.85, -0.3, 1.05, 0, 0.55);
    s.bezierCurveTo(0.3, 1.05, 0.95, 0.85, 1.0, 0.35);
    s.bezierCurveTo(1.05, -0.2, 0.35, -0.6, 0, -0.95);
  } else {
    const p = [[-0.95, -0.7], [0.95, -0.7], [1, 0.75], [0.5, 0.15], [0, 0.95], [-0.5, 0.15], [-1, 0.75]];
    p.forEach(([x, y], i) => (i === 0 ? s.moveTo(x!, y!) : s.lineTo(x!, y!)));
  }
  s.closePath();
  return [s];
}

/** The emblem as a thin rounded badge, facing +z, `size` units across. */
export function emblemGeometry(e: Emblem, size: number, depth = 0.25, fine = true): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(emblemShape(e), { depth, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: fine ? 2 : 1, curveSegments: fine ? 8 : 4 });
  g.translate(0, 0, -depth / 2);
  g.scale(size / 2, size / 2, size / 2);
  return g;
}

// ---- the wheels ------------------------------------------------------------------------------------

/**
 * One wheel of unit radius and unit width, its axle along x: a chunky tyre with rounded shoulders and
 * three tread grooves, a white-ish rim (tinted per kart by the instance colour) and a hub.
 */
export function wheelGeometry(): THREE.BufferGeometry {
  const b = new Bucket();
  const W = 0.5;
  // the tyre's profile (radius, along the axle), round the lathe
  const prof: Array<[number, number]> = [
    [0.6, -W], [0.86, -W], [0.97, -W + 0.08], [1, -W + 0.2], [1, -0.22], [0.965, -0.19], [0.965, -0.13], [1, -0.1],
    [1, 0.1], [0.965, 0.13], [0.965, 0.19], [1, 0.22], [1, W - 0.2], [0.97, W - 0.08], [0.86, W], [0.6, W],
  ];
  const tyre = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 22);
  b.add(tyre, '#101114', M(0, 0, 0, 0, 1, 1, 1, 0, Math.PI / 2));
  // the rim: a dish with five round holes' worth of spokes, and a hub
  b.add(cyl(0.62, 0.62, 2 * W * 0.9, 18), '#f2f2f2', M(0, 0, 0, 0, 1, 1, 1, 0, Math.PI / 2));
  for (const side of [-1, 1]) {
    b.add(cyl(0.5, 0.58, 0.06, 18), '#d6d6d6', M(side * W * 0.92, 0, 0, 0, 1, 1, 1, 0, side * Math.PI / 2));
    b.add(cyl(0.2, 0.24, 0.12, 12), '#ffffff', M(side * W * 0.98, 0, 0, 0, 1, 1, 1, 0, side * Math.PI / 2));
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      b.add(new THREE.BoxGeometry(0.05, 0.34, 0.12), '#ffffff', M(side * W * 0.95, Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0, 1, 1, 1, a));
    }
  }
  const mesh = b.mesh('tmp', new THREE.MeshBasicMaterial())!;
  const g = mesh.geometry;
  (mesh.material as THREE.Material).dispose();
  return g;
}

// ---- the plate -------------------------------------------------------------------------------------

/** Each digit as strokes of a round pen, in a box about 0.7 wide and 1 high (no letters, no fonts, no textures). */
const DIGITS: Readonly<Record<number, ReadonlyArray<ReadonlyArray<readonly [number, number]>>>> = {
  1: [[[-0.2, 0.26], [0.06, 0.48], [0.06, 0], [0.06, -0.48]]],
  2: [[[-0.28, 0.24], [-0.16, 0.44], [0.06, 0.48], [0.27, 0.34], [0.24, 0.08], [0, -0.18], [-0.3, -0.47]], [[-0.3, -0.47], [0, -0.47], [0.32, -0.47]]],
  3: [[[-0.27, 0.36], [-0.05, 0.48], [0.2, 0.4], [0.24, 0.18], [0.02, 0.03]], [[0.02, 0.03], [0.26, -0.08], [0.28, -0.32], [0.04, -0.48], [-0.28, -0.36]]],
  4: [[[0.12, 0.48], [-0.1, 0.16], [-0.32, -0.16]], [[-0.32, -0.16], [0, -0.16], [0.34, -0.16]], [[0.16, 0.12], [0.16, -0.18], [0.16, -0.48]]],
  5: [[[0.26, 0.47], [0, 0.47], [-0.22, 0.47]], [[-0.22, 0.47], [-0.25, 0.28], [-0.27, 0.06]], [[-0.27, 0.06], [-0.02, 0.15], [0.24, 0.04], [0.27, -0.24], [0.06, -0.47], [-0.28, -0.38]]],
  6: [[[0.18, 0.47], [-0.1, 0.28], [-0.27, -0.06], [-0.24, -0.34], [0, -0.48], [0.25, -0.34], [0.24, -0.08], [0, 0.04], [-0.22, -0.08]]],
  7: [[[-0.28, 0.47], [0, 0.47], [0.28, 0.47]], [[0.28, 0.47], [0.1, 0.06], [-0.08, -0.47]]],
  8: [[[0, 0.04], [-0.21, 0.16], [-0.2, 0.38], [0, 0.48], [0.2, 0.38], [0.21, 0.16], [0, 0.04], [-0.27, -0.12], [-0.25, -0.38], [0, -0.48], [0.25, -0.38], [0.27, -0.12], [0, 0.04]]],
};

/** A digit as a raised shape facing +z, `size` high. */
export function digitGeometry(n: number, size: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const r = 0.085;
  for (const stroke of DIGITS[Math.min(8, Math.max(1, Math.round(n)))]!) {
    const pts = stroke.map(([x, y]) => new THREE.Vector3(x, y, 0));
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), stroke.length * 4, r, 6, false).toNonIndexed());
    for (const p of [pts[0]!, pts[pts.length - 1]!]) parts.push(new THREE.SphereGeometry(r, 7, 5).toNonIndexed().translate(p.x, p.y, 0));
  }
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return g.scale(size, size, size * 0.45);
}

let glowTex: THREE.Texture | null | undefined;
/** A soft rounded pool of light (shared), or null without a canvas (tests). */
function glowTexture(): THREE.Texture | null {
  if (glowTex !== undefined) return glowTex;
  glowTex = null;
  if (typeof document === 'undefined') return glowTex;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    if (!g) return glowTex;
    const grad = g.createRadialGradient(64, 64, 12, 64, 64, 64);
    for (let i = 0; i <= 8; i++) { const k = 1 - i / 8; grad.addColorStop(i / 8, `rgba(255,255,255,${(k * k * (3 - 2 * k)).toFixed(3)})`); }   // no edge to be seen
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    glowTex = new THREE.CanvasTexture(c);
  } catch { glowTex = null; }
  return glowTex;
}

// ---- the kart ----------------------------------------------------------------------------------------

export interface KartBody {
  /** Everything that moves as one with the chassis (bodywork, seat, engine, plate, the driver's seat). */
  group: THREE.Group;
  /** The steering wheel: turns round its own axis (null: the toy driver has it). */
  steering: THREE.Object3D | null;
  /** Where the driver is seated (add the driver here). */
  seat: THREE.Object3D;
  /** The meshes (for shadows and counting). */
  meshes: THREE.Mesh[];
}

function tubeOf(points: Array<[number, number, number]>, r: number, closed: boolean, fine: boolean): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)), closed, 'centripetal');
  return new THREE.TubeGeometry(curve, (closed ? 48 : 24) / (fine ? 1 : 2), r, fine ? 8 : 6, closed);
}

export interface KartOptions {
  /** Where the steering wheel's centre is, for the driver's arms. */
  wheel?: { y: number; z: number };
  /** More triangles (the top tier's family karts); default: the light build, about a sixth of them. */
  fine?: boolean;
  /** No steering wheel of its own (a toy driver brings one in its own mesh). */
  bare?: boolean;
}

/** One kart in a racer's livery: one mesh, and the steering wheel. */
export function buildKart(look: KartLook, mats: KartMaterials, opts: KartOptions = {}): KartBody {
  const wheel = opts.wheel ?? KART.wheel, fine = opts.fine ?? false;
  const group = new THREE.Group();
  group.name = `kart-${look.id}`;
  const all = new Surfaces();
  const pen = (f: Finish) => ({ add: (g: THREE.BufferGeometry, color: string, m?: THREE.Matrix4): void => { all.add(g, color, f, m); } });
  const paint = pen(PAINT), matte = pen(MATTE), metal = pen(METAL);
  // the same parts, rounded with fewer segments in the light build (the normals stay smooth)
  const rbox = (w: number, h: number, d: number, r = 0.05): THREE.BufferGeometry =>
    new RoundedBoxGeometry(w, h, d, fine ? 3 : Math.min(w, h) > 0.2 ? 2 : 1, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
  const cyl = (rt: number, rb: number, h: number, seg = 16): THREE.BufferGeometry => new THREE.CylinderGeometry(rt, rb, h, fine ? seg : Math.max(8, Math.round(seg * 0.65)));
  const tube = (points: Array<[number, number, number]>, r: number, closed = false): THREE.BufferGeometry => tubeOf(points, r, closed, fine);
  const badge = (size: number, depth: number): THREE.BufferGeometry => emblemGeometry(look.emblem, size, depth, fine);
  const { rear, front } = KART;
  const dark = '#24262d', grey = '#9aa0aa';

  // floor tray and the tube frame round it
  matte.add(rbox(1.34, 0.08, 2.6, 0.04), dark, M(0, 0.17, -0.05));
  metal.add(tube([[0.42, 0.2, 1.45], [0.66, 0.2, 0.75], [0.7, 0.2, -0.5], [0.62, 0.2, -1.32], [-0.62, 0.2, -1.32], [-0.7, 0.2, -0.5], [-0.66, 0.2, 0.75], [-0.42, 0.2, 1.45]], 0.055, true), grey);
  // axles
  metal.add(cyl(0.06, 0.06, 2 * rear.x, 12), grey, M(0, rear.r, rear.z, 0, 1, 1, 1, 0, Math.PI / 2));
  for (const s of [-1, 1]) metal.add(cyl(0.05, 0.05, 0.36, 10), grey, M(s * (front.x - 0.18), front.r, front.z, 0, 1, 1, 1, 0, Math.PI / 2));

  // side bars (nerf bars) in the trim colour, between the wheels
  for (const s of [-1, 1]) {
    paint.add(tube([[s * 0.66, 0.22, 0.72], [s * 1.02, 0.27, 0.5], [s * 1.06, 0.29, -0.15], [s * 1.0, 0.27, -0.55], [s * 0.66, 0.22, -0.72]], 0.075), look.kartTrim);
  }
  // side pods with a stripe and the racer's emblem
  for (const s of [-1, 1]) {
    paint.add(rbox(0.34, 0.3, 1.08, 0.12), look.kart, M(s * 0.8, 0.36, -0.06, 0, 1, 1, 1, 0, s * 0.12));
    paint.add(rbox(0.06, 0.08, 1.0, 0.03), look.kartTrim, M(s * 0.96, 0.43, -0.06, 0, 1, 1, 1, 0, s * 0.12));
    paint.add(badge(0.26, 0.2), look.emblemColor, M(s * 0.985, 0.34, 0.05, s * Math.PI / 2, 1, 1, 1, 0, 0));
  }
  // the nose: a rounded fairing over the driver's feet, a big front bumper
  paint.add(ball(1, fine ? 28 : 18, fine ? 16 : 10), look.kart, M(0, 0.36, 0.92, 0, 0.62, 0.3, 0.72));
  paint.add(rbox(1.1, 0.22, 0.5, 0.1), look.kart, M(0, 0.3, 1.36, 0, 1, 1, 1, -0.15));
  paint.add(tube([[0.72, 0.24, 1.42], [0.62, 0.25, 1.68], [0, 0.26, 1.76], [-0.62, 0.25, 1.68], [-0.72, 0.24, 1.42]], 0.09), look.kartTrim);
  paint.add(rbox(0.5, 0.06, 0.62, 0.03), look.kartTrim, M(0, 0.665, 0.92, 0, 1, 1, 1, 0.12));     // stripe on the nose
  // the rear bumper
  paint.add(tube([[0.98, 0.3, -1.3], [0.9, 0.31, -1.58], [0, 0.32, -1.66], [-0.9, 0.31, -1.58], [-0.98, 0.3, -1.3]], 0.1), look.kartTrim);
  // the bucket seat
  matte.add(rbox(0.72, 0.12, 0.62, 0.05), look.seat, M(0, KART.seat.y, -0.42));
  matte.add(rbox(0.76, 0.6, 0.14, 0.07), look.seat, M(0, 0.62, KART.seat.back, 0, 1, 1, 1, -0.32));
  for (const s of [-1, 1]) matte.add(rbox(0.12, 0.5, 0.6, 0.05), look.seat, M(s * 0.4, 0.5, -0.52, 0, 1, 1, 1, -0.2));
  paint.add(rbox(0.8, 0.08, 0.16, 0.04), look.kartTrim, M(0, 0.93, KART.seat.back - 0.09, 0, 1, 1, 1, -0.32));
  // the engine at the back right, with an air box
  metal.add(rbox(0.42, 0.36, 0.48, 0.06), '#b9bec6', M(-0.52, 0.46, -1.0));
  for (let k = 0; k < 4; k++) metal.add(rbox(0.46, 0.035, 0.5, 0.015), '#d5d9df', M(-0.52, 0.66 + k * 0.05, -1.0));
  paint.add(cyl(0.16, 0.16, 0.26, 18), look.kartTrim, M(-0.3, 0.62, -0.82, 0, 1, 1, 1, 0, Math.PI / 2));
  // the steering column
  metal.add(tube([[0, 0.3, 0.95], [0, (0.3 + wheel.y) / 2, (0.95 + wheel.z) / 2 + 0.05], [0, wheel.y - 0.04, wheel.z + 0.07]], 0.04), grey);
  // ---- tuned: a tall two-plane wing on chrome stays, twin upswept exhausts, a splitter with canards,
  // a roll hoop, an intake scoop and racing stripes
  const wingZ = -1.52, wingY = 1.02;
  for (const s of [-1, 1]) {
    metal.add(rbox(0.05, 0.62, 0.1, 0.02), '#e4e7ec', M(s * 0.5, 0.68, wingZ + 0.06, 0, 1, 1, 1, 0.18));          // stays
    paint.add(rbox(0.06, 0.4, 0.62, 0.03), look.kartTrim, M(s * 0.98, wingY + 0.06, wingZ));                       // end plates
    paint.add(badge(0.2, 0.1), look.emblemColor, M(s * 1.015, wingY + 0.08, wingZ, s * Math.PI / 2));
  }
  paint.add(rbox(1.94, 0.06, 0.46, 0.03), look.kart, M(0, wingY, wingZ, 0, 1, 1, 1, 0.16));                         // main plane
  paint.add(rbox(1.94, 0.05, 0.26, 0.02), look.kartTrim, M(0, wingY + 0.2, wingZ - 0.14, 0, 1, 1, 1, 0.34));        // upper flap
  paint.add(rbox(1.9, 0.035, 0.05, 0.012), look.emblemColor, M(0, wingY + 0.045, wingZ - 0.2, 0, 1, 1, 1, 0.16));   // gurney lip
  // twin exhausts sweeping up either side of the engine, with big slash-cut tips
  for (const s of [-1, 1]) {
    metal.add(tube([[s * 0.3, 0.4, -1.1], [s * 0.34, 0.4, -1.4], [s * 0.36, 0.5, -1.66], [s * 0.36, 0.66, -1.84]], 0.07), '#e9ecf0');
    metal.add(cyl(0.12, 0.085, 0.3, 18), '#f4f6f8', M(s * 0.36, 0.76, -1.94, 0, 1, 1, 1, Math.PI / 2 - 0.75));
    matte.add(cyl(0.09, 0.09, 0.02, 14), '#08090b', M(s * 0.36, 0.865, -2.045, 0, 1, 1, 1, Math.PI / 2 - 0.75));
  }
  // the front splitter and its canards
  matte.add(rbox(1.7, 0.04, 0.5, 0.02), '#15161a', M(0, 0.13, 1.62));
  for (const s of [-1, 1]) {
    paint.add(rbox(0.3, 0.035, 0.24, 0.015), look.kartTrim, M(s * 0.74, 0.34, 1.5, s * 0.3, 1, 1, 1, -0.3, s * -0.35));
    matte.add(rbox(0.05, 0.16, 0.5, 0.02), '#15161a', M(s * 0.84, 0.2, 1.62));
  }
  // side skirts, low
  for (const s of [-1, 1]) matte.add(rbox(0.07, 0.1, 1.5, 0.03), '#15161a', M(s * 1.02, 0.15, -0.05));
  // the chrome roll hoop behind the seat
  metal.add(tube([[0.44, 0.3, -1.0], [0.42, 0.95, -0.98], [0.2, 1.16, -0.97], [-0.2, 1.16, -0.97], [-0.42, 0.95, -0.98], [-0.44, 0.3, -1.0]], 0.045), '#e4e7ec');
  // an intake scoop on the nose and twin stripes along it
  matte.add(rbox(0.3, 0.1, 0.34, 0.04), '#15161a', M(0, 0.69, 1.16, 0, 1, 1, 1, 0.2));
  for (const s of [-1, 1]) paint.add(rbox(0.07, 0.04, 1.0, 0.015), look.emblemColor, M(s * 0.36, 0.6, 1.0, 0, 1, 1, 1, 0.2));

  // the number plate on the nose, tilted back, with its raised digit
  const plate = M(0, 0.6, 1.55, 0, 1, 1, 1, -0.55);
  paint.add(rbox(0.62, 0.44, 0.04, 0.02), '#fbfaf5', plate.clone());
  paint.add(digitGeometry(look.number, 0.32), look.id === 'flor' ? '#c7546f' : look.kart, plate.clone().multiply(M(0, 0, 0.018)));

  const meshes: THREE.Mesh[] = [];
  const body = new THREE.Mesh(all.merge(), mats.kart);
  body.name = 'kartBody';
  body.matrixAutoUpdate = false;
  group.add(body);
  meshes.push(body);

  const seat = new THREE.Group();
  seat.name = 'seat';
  group.add(seat);
  if (opts.bare) return { group, steering: null, seat, meshes };

  // the steering wheel: a padded rim, three spokes, a hub in the trim colour; it turns round its axis
  const sw = new Bucket();
  sw.add(new THREE.TorusGeometry(KART.wheel.r, 0.042, fine ? 10 : 7, fine ? 28 : 20), '#1c1d22');
  for (const a of [Math.PI / 2, Math.PI / 2 + 2.2, Math.PI / 2 - 2.2]) sw.add(rbox(0.035, KART.wheel.r, 0.03, 0.012), '#3a3c44', M(Math.cos(a) * KART.wheel.r * 0.5, -Math.sin(a) * KART.wheel.r * 0.5, 0, 0, 1, 1, 1, 0, -a + Math.PI / 2));
  sw.add(cyl(0.07, 0.07, 0.06, 16), look.kartTrim, M(0, 0, 0, 0, 1, 1, 1, Math.PI / 2));
  sw.add(rbox(0.1, 0.045, 0.05, 0.02), look.kartTrim, M(0, KART.wheel.r, 0));          // the top marker
  const steeringMesh = sw.mesh('steeringWheel', mats.matte)!;
  steeringMesh.matrixAutoUpdate = true;
  const steering = new THREE.Group();
  steering.name = 'steeringPivot';
  steering.position.set(0, wheel.y, wheel.z);
  steering.rotation.set(-KART.wheel.tilt, 0, 0, 'YXZ');   // leaning back towards the driver
  steering.add(steeringMesh);
  group.add(steering);
  meshes.push(steeringMesh);

  return { group, steering, seat, meshes };
}

/** The bright frame of light strips under each kart: one draw for all (placed by the scene, a colour each). */
export function neonStrips(count: number, top: boolean): THREE.InstancedMesh {
  const bar = (w: number, d: number, x: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, 0.03, d).translate(x, 0.1, z);
  const m = new THREE.InstancedMesh(mergeGeometries([bar(0.05, 2.2, 0.72, -0.05), bar(0.05, 2.2, -0.72, -0.05), bar(1.2, 0.05, 0, 1.3), bar(1.3, 0.05, 0, -1.4)]),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(top ? 2.2 : 1.4), toneMapped: false }), count);
  m.name = 'neonStrips';
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  return m;
}

/** Rim colours of the racers' wheels, for the shared instanced wheels. */
export function rimColor(look: KartLook): THREE.Color {
  return new THREE.Color(look.rim);
}

/** The karts' pools of neon light on the road: flat, one draw, a colour each (set as instance colours). */
export function neonPools(count: number, top: boolean): THREE.InstancedMesh {
  // painted over the road, not added to it: added light only turns the orange deck pale
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    map: glowTexture(), color: new THREE.Color().setScalar(top ? 1.2 : 1), transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  }), count);
  m.name = 'neonPools';
  m.renderOrder = 2;                     // over the room's soft shadows, under the kart's own
  m.frustumCulled = false;
  return m;
}

/**
 * One exhaust flame, its root at the origin, blowing along -z, 1 long, for an additive material: a white-hot
 * core in an orange cone, both fading to nothing at the tip.
 */
export function flameGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const cone = (r: number, len: number, rgb: readonly [number, number, number]): void => {
    const prof: Array<[number, number, number]> = [[0.001, 0, 1], [r * 0.7, 0, 1], [r, 0.2, 0.9], [r * 0.85, 0.45, 0.6], [r * 0.5, 0.75, 0.25], [0.001, 1, 0]];
    const g = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y * len)), 14).toNonIndexed();
    const p = g.getAttribute('position'), col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / len;
      let k = 0;
      for (let j = 1; j < prof.length; j++) if (y >= prof[j - 1]![1] - 1e-6) k = prof[j]![1] > prof[j - 1]![1] ? prof[j - 1]![2] + (prof[j]![2] - prof[j - 1]![2]) * Math.min(1, (y - prof[j - 1]![1]) / (prof[j]![1] - prof[j - 1]![1])) : prof[j]![2];
      col.set([rgb[0] * k, rgb[1] * k, rgb[2] * k], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g.rotateX(-Math.PI / 2));
  };
  cone(0.17, 1, [1, 0.3, 0.02]);
  cone(0.1, 0.62, [0.8, 0.6, 0.25]);
  return mergeGeometries(parts);
}

/** The soap bubble round a kart: nearly clear in the middle, a bright rim of blue and pink. */
export function bubbleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vN; varying vec3 vP;
void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vP = p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vP;
void main() {
  vec3 n = normalize(vN);
  float rim = pow(1.0 - abs(dot(n, normalize(-vP))), 1.8);
  float glint = smoothstep(0.93, 0.98, dot(n, normalize(vec3(-0.45, 0.7, 0.6))));
  vec3 c = mix(vec3(0.25, 0.75, 1.0), vec3(1.0, 0.5, 0.9), 0.5 + 0.5 * sin(n.y * 6.0 + n.x * 4.0));
  c = mix(c, vec3(1.0), max(glint, rim * 0.35));
  gl_FragColor = vec4(c, clamp(0.1 + rim * 0.9 + glint * 0.8, 0.0, 0.95));
  #include <colorspace_fragment>
}`,
  });
}
