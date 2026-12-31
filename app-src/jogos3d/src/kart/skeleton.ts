// The family's skinned characters in the karts, the pure parts: which bone is which (tolerant of the
// names exporters and three's sanitiser make), a two-bone IK solver for arms and legs, and how each
// person is fitted into a toy kart (scale, where the hips sit, the helmet). No scene, no allocation per
// call in the solver.
import * as THREE from 'three';
import type { DriverId } from './look';

export const BONE_KEYS = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
] as const;
export type BoneKey = typeof BONE_KEYS[number];
export type BoneMap<T> = Partial<Record<BoneKey, T>>;

type Part = 'upperArm' | 'forearm' | 'hand' | 'thigh' | 'shin' | 'foot';
/** Synonyms of the limb parts (normalised: lower case, letters and digits only), longest first when matched. */
const LIMBS: ReadonlyArray<readonly [string, Part]> = [
  ['upperarm', 'upperArm'], ['lowerarm', 'forearm'], ['forearm', 'forearm'], ['arm', 'upperArm'],
  ['hand', 'hand'], ['wrist', 'hand'],
  ['upperleg', 'thigh'], ['lowerleg', 'shin'], ['upleg', 'thigh'], ['thigh', 'thigh'], ['shin', 'shin'], ['calf', 'shin'], ['knee', 'shin'], ['leg', 'shin'],
  ['foot', 'foot'], ['ankle', 'foot'],
].sort((a, b) => b[0].length - a[0].length) as Array<[string, Part]>;
const CORE: ReadonlyArray<readonly [string, BoneKey]> = [
  ['upperchest', 'chest'], ['spine2', 'chest'], ['chest', 'chest'], ['spine1', 'spine'], ['spine', 'spine'],
  ['hips', 'hips'], ['pelvis', 'hips'], ['hip', 'hips'], ['neck', 'neck'], ['head', 'head'],
].sort((a, b) => b[0].length - a[0].length) as Array<[string, BoneKey]>;

/** Which of the 17 bones a node name is, or null. "UpperArm.L", "UpperArmL", "mixamorig:LeftArm", "Rig_Hips"... */
export function boneKey(raw: string): BoneKey | null {
  if (!raw) return null;
  // the namespace (mixamorig:), Blender's duplicate suffix (.001, or 001 once the dot is gone)
  let n = raw.replace(/^.*:/, '').replace(/[._]?\d{3}$/, '').toLowerCase();
  n = n.replace(/[^a-z0-9]/g, '');
  if (!n) return null;
  // the side: Left/Right anywhere, or a single l/r at the end (after the part's name) or the start
  for (const [syn, part] of LIMBS) {
    for (const [side, re] of [['L', new RegExp(`(?:left${syn}|${syn}left|${syn}l|^l${syn})$`)], ['R', new RegExp(`(?:right${syn}|${syn}right|${syn}r|^r${syn})$`)]] as const) {
      if (re.test(n)) {
        // "lowerleg" must not count as "leg"+... : the longest synonym is tried first, so this is that one
        return `${part}${side}` as BoneKey;
      }
    }
  }
  for (const [syn, key] of CORE) if (n.endsWith(syn)) return key;
  return null;
}

/** The first node for each bone (by name). */
export function matchBones<T extends { name: string }>(nodes: Iterable<T>): BoneMap<T> {
  const out: BoneMap<T> = {};
  for (const node of nodes) {
    const k = boneKey(node.name);
    if (k && !out[k]) out[k] = node;
  }
  return out;
}

/** Enough of a skeleton to sit it down: hips, and both thighs and shins. */
export function canSeat(m: BoneMap<unknown>): boolean {
  return !!(m.hips && m.thighL && m.shinL && m.thighR && m.shinR);
}

const sA = new THREE.Vector3(), sB = new THREE.Vector3(), sC = new THREE.Vector3();

/**
 * Two-bone IK: from the root joint `a`, bones of lengths l1 and l2 reaching for `target`; the middle joint
 * bends towards `pole` (a direction). Writes the middle joint and the end into `mid` and `end`. Returns
 * true when the target was within reach (otherwise the limb points straight at it).
 */
export function solveTwoBone(
  a: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3,
  mid: THREE.Vector3, end: THREE.Vector3,
): boolean {
  const dir = sA.subVectors(target, a);
  let d = dir.length();
  if (!Number.isFinite(d) || d < 1e-6) { dir.set(0, 0, 1); d = Math.abs(l1 - l2) + 1e-3; } else dir.divideScalar(d);
  const reach = l1 + l2;
  const minD = Math.abs(l1 - l2) + 1e-4;
  const reached = d <= reach && d >= minD;
  d = Math.min(reach * 0.99999, Math.max(minD, d));
  // the bend direction: the pole's part across the line, or any direction across it
  const bend = sB.copy(pole);
  if (!Number.isFinite(bend.x + bend.y + bend.z)) bend.set(0, -1, 0);
  bend.addScaledVector(dir, -bend.dot(dir));
  if (bend.lengthSq() < 1e-8) {
    bend.set(0, -1, 0).addScaledVector(dir, dir.y);
    if (bend.lengthSq() < 1e-8) bend.set(1, 0, 0).addScaledVector(dir, -dir.x);
  }
  bend.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const across = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  mid.copy(a).addScaledVector(dir, along).addScaledVector(bend, across);
  const toEnd = sC.copy(a).addScaledVector(dir, d).sub(mid);
  const len = toEnd.length() || 1;
  end.copy(mid).addScaledVector(toEnd, l2 / len);
  return reached;
}

export type HelmetKind = 'open' | 'cap' | 'none';
export interface Fit {
  /** Kart units per metre of the person (real heights; the children share one scale). */
  scale: number;
  /** Where the hip joints sit along the kart (kart z). */
  hipZ: number;
  /** A head a little bigger than true (1 = true): toy proportions that read from the chase camera. */
  headScale: number;
  /** Lean of the back against the seat (radians). */
  recline: number;
  /** The kart drawn this much bigger (the grown-ups' karts: a size up, same handling). */
  kartScale: number;
  /** Where this racer's steering wheel is (its centre, kart units): the column is set for the arms. */
  wheel: { y: number; z: number };
  helmet: { kind: HelmetKind };
  /** One colour for the torso's back (where the front projection shows the wrong garment there). */
  backPaint?: string;
  /** The model's file name under assets/drivers (without .glb) when it is not the id: a replaced model
   * takes a new name, because the runtime cache keeps the old file. */
  file?: string;
  /** An arm left as modelled (its hand is part of the body there): the other hand does the steering. */
  restArm?: 'L' | 'R';
  /** Modelled all the way round with its own texture: none of the repairs a front-projected model needs. */
  round?: boolean;
}

/**
 * How each person sits in a kart. The children keep their true sizes to each other; the parents are
 * scaled down a little (the karts are toys sized for the children) but stay clearly the grown-ups.
 */
export const FITS: Readonly<Record<DriverId, Fit>> = {
  raio: { scale: 2.8, hipZ: -0.4, headScale: 1, recline: 0.02, kartScale: 1, wheel: { y: 0.86, z: 0.16 }, helmet: { kind: 'none' }, file: 'raio-5', round: true },
  pipa: { scale: 2.8, hipZ: -0.36, headScale: 1, recline: 0.02, kartScale: 1, wheel: { y: 0.84, z: 0.1 }, helmet: { kind: 'none' }, file: 'pipa-5', round: true },
  coroa: { scale: 1.95, hipZ: -0.46, headScale: 1.12, recline: 0.1, kartScale: 1.14, wheel: { y: 1.18, z: 0.22 }, helmet: { kind: 'none' }, file: 'coroa-4', round: true },
  flor: { scale: 1.95, hipZ: -0.46, headScale: 1.1, recline: 0.1, kartScale: 1.14, wheel: { y: 0.98, z: 0.24 }, helmet: { kind: 'none' }, file: 'flor-4', round: true },
};

/**
 * The axis a cloud of points is thinnest along (the smallest principal axis): a hand's palm normal,
 * up to its sign. Null for fewer than 4 points.
 */
export function thinAxis(points: readonly THREE.Vector3[]): THREE.Vector3 | null {
  if (points.length < 4) return null;
  const c = new THREE.Vector3();
  for (const p of points) c.add(p);
  c.divideScalar(points.length);
  // covariance
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  for (const p of points) {
    const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z;
    xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z;
  }
  // Jacobi rotations on the symmetric 3x3
  const a = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]];
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 24; sweep++) {
    let off = 0;
    for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) off += Math.abs(a[p]![q]!);
    if (off < 1e-14) break;
    for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) {
      const apq = a[p]![q]!;
      if (Math.abs(apq) < 1e-18) continue;
      const theta = (a[q]![q]! - a[p]![p]!) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const cs = 1 / Math.sqrt(t * t + 1), sn = t * cs;
      for (let k = 0; k < 3; k++) {
        const akp = a[k]![p]!, akq = a[k]![q]!;
        a[k]![p] = cs * akp - sn * akq; a[k]![q] = sn * akp + cs * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p]![k]!, aqk = a[q]![k]!;
        a[p]![k] = cs * apk - sn * aqk; a[q]![k] = sn * apk + cs * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k]![p]!, vkq = v[k]![q]!;
        v[k]![p] = cs * vkp - sn * vkq; v[k]![q] = sn * vkp + cs * vkq;
      }
    }
  }
  let best = 0;
  for (let i = 1; i < 3; i++) if (a[i]![i]! < a[best]![best]!) best = i;
  const out = new THREE.Vector3(v[0]![best]!, v[1]![best]!, v[2]![best]!);
  return out.lengthSq() > 0 ? out.normalize() : null;
}
