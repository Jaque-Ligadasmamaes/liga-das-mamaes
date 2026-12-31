// The four rival toys, built in code and seated in their karts: a plush teddy bear with a scarf, a tin
// robot with a wind-up key, a rubber duck with swimming goggles and a little horned dinosaur. Our own
// designs. Each is one mesh of a few thousand triangles in one draw call (surface.ts), its moving parts
// (the body's lean, the head, two arms, the steering wheel and one trinket: the scarf's ends, the key,
// the tail) placed by poseToy() from the same Pose the family's figures take. Kart coordinates.
import * as THREE from 'three';
import { KART, M, ball, cyl, rbox } from './kartModel';
import { TOY_LOOKS, type ToyId } from './look';
import { Surfaces, partsDepthMaterial, surfaceMaterial, type Finish, type PartsUniform } from './surface';
import type { Pose } from './driver';

const BODY = 0, HEAD = 1, ARM_L = 2, ARM_R = 3, WHEEL = 4, EXTRA = 5, PARTS = 6;
/** Where a toy's steering wheel is: close, for short arms. */
export const TOY_WHEEL = { y: 0.9, z: 0.2 } as const;
/** The neck (the head turns on it), the shoulders, and the body's pivot on the seat. */
const NECK = new THREE.Vector3(0, 1.0, -0.4);
const SEAT = new THREE.Vector3(0, 0.42, -0.4);
const SHOULDER = { x: 0.31, y: 0.9, z: -0.32 } as const;
const ARM_LEN = 0.5;
/** The middle of the head over the neck. */
const HY = 0.35;
const GRIP_A = 0.95;

export interface Toy {
  id: ToyId;
  parts: PartsUniform;
  mesh: THREE.Mesh;
  /** The trinket's pivot (kart coordinates) and what carries it. */
  extra: { at: THREE.Vector3; on: typeof BODY | typeof HEAD; kind: 'flutter' | 'wind' | 'wag' };
}

const PLUSH: Finish = { rough: 0.95, fuzz: 0.55 };
const CLOTH: Finish = { rough: 0.85, fuzz: 0.3 };
const GLOSS: Finish = { rough: 0.08, coat: 1 };
const RUBBER: Finish = { rough: 0.26, coat: 0.8 };
const TIN: Finish = { rough: 0.32, metal: 0.45, coat: 0.4 };
const MATTE_DARK: Finish = { rough: 0.7 };
const SKIN: Finish = { rough: 0.5, coat: 0.25, fuzz: 0.15 };

/** Small helpers over a Surfaces collector: ellipsoids and capsules, in kart or head coordinates. */
class Maker {
  readonly s = new Surfaces();
  /** An ellipsoid. */
  egg(x: number, y: number, z: number, rx: number, ry: number, rz: number, color: string, f: Finish, part = BODY, rot = { x: 0, y: 0, z: 0 }, seg = 16): void {
    this.s.add(ball(1, seg, Math.max(6, Math.round(seg * 0.65))), color, f, M(x, y, z, rot.y, rx, ry, rz, rot.x, rot.z), part);
  }
  /** A rounded limb between two points. */
  rod(a: readonly [number, number, number], b: readonly [number, number, number], r: number, color: string, f: Finish, part = BODY): void {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p);
    this.s.add(new THREE.CapsuleGeometry(r, Math.max(0.001, d.length()), 3, 9), color, f,
      new THREE.Matrix4().compose(p.add(q).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)), part);
  }
  /** A curved line (a mouth, a brow): an arc of a circle facing +z, its middle at the bottom (a smile) or the top. */
  arc(x: number, y: number, z: number, r: number, spread: number, w: number, color: string, f: Finish, part: number, down = true, tilt = 0): void {
    const g = new THREE.TorusGeometry(r, w, 5, 12, spread).rotateZ((down ? -Math.PI / 2 : Math.PI / 2) - spread / 2);
    this.s.add(g, color, f, M(x, y, z, 0, 1, 1, 1, tilt), part);
  }
  /** A pair of shiny eyes with two glints each. */
  eyes(x: number, y: number, z: number, r: number, tall: number, turn: number): void {
    for (const sx of [-1, 1]) {
      this.egg(sx * x, y, z, r, r * tall, r * 0.6, '#17120f', GLOSS, HEAD, { x: 0, y: sx * turn, z: 0 }, 14);
      this.egg(sx * x + r * 0.3, y + r * tall * 0.42, z + r * 0.5, r * 0.3, r * 0.34, r * 0.16, '#ffffff', GLOSS, HEAD, undefined, 8);
      this.egg(sx * x - r * 0.28, y - r * tall * 0.4, z + r * 0.5, r * 0.15, r * 0.16, r * 0.1, '#ffffff', GLOSS, HEAD, undefined, 6);
    }
  }
  /** The steering wheel, round the origin (its part places it). */
  wheel(trim: string): void {
    const r = KART.wheel.r, dark: Finish = { rough: 0.6 };
    this.s.add(new THREE.TorusGeometry(r, 0.042, 7, 20), '#1c1d22', dark, undefined, WHEEL);
    for (const a of [Math.PI / 2, Math.PI / 2 + 2.2, Math.PI / 2 - 2.2]) {
      this.s.add(new THREE.BoxGeometry(0.035, r, 0.03), '#3a3c44', dark, M(Math.cos(a) * r * 0.5, -Math.sin(a) * r * 0.5, 0, 0, 1, 1, 1, 0, -a + Math.PI / 2), WHEEL);
    }
    this.s.add(cyl(0.07, 0.07, 0.06, 12), trim, dark, M(0, 0, 0, 0, 1, 1, 1, Math.PI / 2), WHEEL);
    this.s.add(new THREE.BoxGeometry(0.1, 0.045, 0.05), trim, dark, M(0, r, 0), WHEEL);
  }
}

const X = NECK.x, HX = X, HYC = NECK.y + HY, HZ = NECK.z + 0.04;

function bear(m: Maker): Toy['extra'] {
  const fur = '#c4813f', dark = '#9a5c2a', cream = '#f7deb6', scarf = '#8f58e0', stripe = '#ffd9a0';
  // the body: a round tummy with a cream patch
  m.egg(0, 0.72, -0.4, 0.37, 0.38, 0.33, fur, PLUSH, BODY, undefined, 22);
  m.egg(0, 0.7, -0.2, 0.26, 0.28, 0.165, cream, PLUSH, BODY, undefined, 18);
  for (const s of [-1, 1]) {
    m.egg(s * 0.21, 0.52, 0.0, 0.14, 0.14, 0.27, fur, PLUSH);
    // the feet, their soles forward: a big pad and three little ones
    m.egg(s * 0.22, 0.58, 0.27, 0.15, 0.175, 0.1, fur, PLUSH);
    m.egg(s * 0.22, 0.55, 0.345, 0.082, 0.078, 0.034, cream, PLUSH, BODY, undefined, 12);
    for (const t of [-1, 0, 1]) m.egg(s * 0.22 + t * 0.072, 0.665 + (t === 0 ? 0.022 : 0), 0.335, 0.03, 0.032, 0.03, cream, PLUSH, BODY, undefined, 8);
  }
  // the head: ears, a muzzle, a shiny nose and a smile
  m.egg(HX, HYC, HZ, 0.47, 0.42, 0.41, fur, PLUSH, HEAD, undefined, 26);
  for (const s of [-1, 1]) {
    m.egg(s * 0.35, HYC + 0.33, HZ - 0.02, 0.17, 0.17, 0.095, fur, PLUSH, HEAD, { x: 0, y: s * 0.25, z: 0 });
    m.egg(s * 0.36, HYC + 0.33, HZ + 0.055, 0.105, 0.105, 0.045, cream, PLUSH, HEAD, { x: 0, y: s * 0.25, z: 0 }, 12);
    m.egg(s * 0.29, HYC - 0.1, HZ + 0.31, 0.07, 0.05, 0.03, '#f08a7a', PLUSH, HEAD, { x: 0, y: s * 0.7, z: 0 }, 10);
    m.arc(s * 0.17, HYC + 0.155, HZ + 0.365, 0.06, 1.3, 0.013, dark, CLOTH, HEAD, false, -0.35);
    m.arc(s * 0.052, HYC - 0.125, HZ + 0.505, 0.052, 2.5, 0.012, '#4a2a18', CLOTH, HEAD);
  }
  m.egg(HX, HYC - 0.1, HZ + 0.35, 0.205, 0.155, 0.155, cream, PLUSH, HEAD, undefined, 18);
  m.egg(HX, HYC - 0.035, HZ + 0.485, 0.075, 0.053, 0.045, '#3a2016', GLOSS, HEAD, undefined, 12);
  m.eyes(0.17, HYC + 0.05, HZ + 0.365, 0.058, 1.15, 0.4);
  // the seam over the top of the head, in little stitches (what the kart behind sees)
  for (let i = 0; i < 9; i++) {
    const a = 0.35 + i * 0.29;
    m.s.add(rbox(0.045, 0.012, 0.075, 0.005), dark, CLOTH, M(0, HYC + Math.sin(a) * 0.421, HZ + Math.cos(a) * 0.411, 0, 1, 1, 1, Math.PI / 2 - a), HEAD);
  }
  // the scarf, and its two ends flying behind
  m.s.add(new THREE.TorusGeometry(0.235, 0.078, 8, 24), scarf, CLOTH, M(0, NECK.y - 0.01, NECK.z + 0.01, 0, 1.08, 1, 1.1, Math.PI / 2 - 0.1), BODY);
  m.egg(0.1, 0, -0.03, 0.075, 0.07, 0.06, scarf, CLOTH, EXTRA, undefined, 10);
  for (const [x, ry, len] of [[0.16, -0.25, 0.42], [0.04, 0.2, 0.34]] as const) {
    m.s.add(rbox(0.13, 0.035, len, 0.016), scarf, CLOTH, M(x, 0, -len / 2 - 0.03, ry), EXTRA);
    m.s.add(rbox(0.134, 0.039, 0.05, 0.016), stripe, CLOTH, M(x - Math.sin(ry) * len * 0.36, 0, -len * 0.86 - 0.03, ry), EXTRA);
  }
  // arms with round paws
  for (const part of [ARM_L, ARM_R]) {
    m.rod([0, 0, 0], [0, -0.03, ARM_LEN - 0.08], 0.108, fur, PLUSH, part);
    m.egg(0, 0, ARM_LEN, 0.125, 0.12, 0.13, fur, PLUSH, part, undefined, 14);
  }
  return { at: new THREE.Vector3(0, NECK.y + 0.02, NECK.z - 0.27), on: BODY, kind: 'flutter' };
}

function robot(m: Maker): Toy['extra'] {
  const tin = '#c3d2de', light = '#edf3f7', orange = '#ff8a3a', dark = '#1c2b3a', glow = '#6ff4ff';
  const lamp: Finish = { rough: 0.2, coat: 1, fuzz: 0.4 };
  const rb = (w: number, h: number, d: number, r: number): THREE.BufferGeometry => rbox(w, h, d, r);
  // the body: a rounded tin box with a dial and three lamps
  m.s.add(rb(0.64, 0.56, 0.5, 0.12), tin, TIN, M(0, 0.7, -0.4), BODY);
  m.s.add(rb(0.5, 0.36, 0.06, 0.03), light, TIN, M(0, 0.74, -0.145), BODY);
  m.s.add(cyl(0.1, 0.1, 0.03, 20), dark, TIN, M(-0.11, 0.78, -0.11, 0, 1, 1, 1, Math.PI / 2), BODY);
  m.s.add(new THREE.TorusGeometry(0.1, 0.018, 6, 20), orange, RUBBER, M(-0.11, 0.78, -0.095), BODY);
  m.s.add(rbox(0.016, 0.085, 0.012, 0.005), '#ffffff', TIN, M(-0.09, 0.8, -0.088, 0, 1, 1, 1, 0, -0.6), BODY);
  ['#ff4d5e', '#ffd21f', '#4be07a'].forEach((c, i) => m.egg(0.1 + (i % 2) * 0.09, 0.84 - i * 0.075, -0.11, 0.032, 0.032, 0.025, c, lamp, BODY, undefined, 10));
  m.s.add(new THREE.TorusGeometry(0.17, 0.045, 7, 18), dark, MATTE_DARK, M(0, NECK.y, NECK.z, 0, 1, 1, 1, Math.PI / 2), BODY);
  m.s.add(cyl(0.13, 0.15, 0.1, 14), tin, TIN, M(0, NECK.y, NECK.z), BODY);
  for (const s of [-1, 1]) {
    m.egg(s * 0.33, 0.9, -0.35, 0.115, 0.115, 0.115, orange, RUBBER);
    m.rod([s * 0.19, 0.5, -0.1], [s * 0.2, 0.52, 0.16], 0.075, dark, MATTE_DARK);
    m.s.add(rb(0.24, 0.24, 0.28, 0.08), orange, RUBBER, M(s * 0.2, 0.55, 0.26), BODY);
    m.s.add(rb(0.2, 0.18, 0.04, 0.02), light, TIN, M(s * 0.2, 0.55, 0.4), BODY);
  }
  // the head: a big rounded tin with a dark glass face, round glowing eyes and a smile
  m.s.add(rb(0.84, 0.64, 0.66, 0.2), tin, TIN, M(HX, HYC, HZ), HEAD);
  m.s.add(rb(0.68, 0.45, 0.1, 0.05), dark, { rough: 0.12, coat: 1 }, M(HX, HYC, HZ + 0.305), HEAD);
  m.s.add(rb(0.74, 0.51, 0.06, 0.03), light, TIN, M(HX, HYC, HZ + 0.3), HEAD);
  for (const s of [-1, 1]) {
    m.s.add(cyl(0.098, 0.098, 0.03, 20), glow, lamp, M(s * 0.165, HYC + 0.04, HZ + 0.355, 0, 1, 1.0, 1, Math.PI / 2), HEAD);
    m.egg(s * 0.165, HYC + 0.03, HZ + 0.365, 0.05, 0.062, 0.02, '#0d2236', GLOSS, HEAD, undefined, 12);
    m.egg(s * 0.165 + 0.02, HYC + 0.06, HZ + 0.385, 0.018, 0.02, 0.01, '#ffffff', GLOSS, HEAD, undefined, 6);
    m.egg(s * 0.265, HYC - 0.1, HZ + 0.352, 0.04, 0.024, 0.012, '#ff8fa8', lamp, HEAD, undefined, 8);
    // ears: a bolt each side
    m.s.add(cyl(0.12, 0.14, 0.08, 16), orange, RUBBER, M(s * 0.45, HYC, HZ, 0, 1, 1, 1, 0, s * -Math.PI / 2), HEAD);
    m.s.add(cyl(0.06, 0.07, 0.06, 12), light, TIN, M(s * 0.51, HYC, HZ, 0, 1, 1, 1, 0, s * -Math.PI / 2), HEAD);
    for (const y of [-0.22, 0.22]) m.egg(s * 0.3, HYC + y, HZ - 0.32, 0.026, 0.026, 0.02, light, TIN, HEAD, undefined, 8);
  }
  m.arc(HX, HYC - 0.06, HZ + 0.36, 0.085, 2.0, 0.015, glow, lamp, HEAD);
  // a cap with the antenna and its red lamp
  m.s.add(new THREE.SphereGeometry(0.2, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2), orange, RUBBER, M(HX, HYC + 0.3, HZ, 0, 1, 0.6, 1), HEAD);
  m.rod([0, HYC + 0.4, HZ], [0, HYC + 0.56, HZ], 0.018, light, TIN, HEAD);
  m.egg(0, HYC + 0.61, HZ, 0.065, 0.065, 0.065, '#ff4d5e', lamp, HEAD, undefined, 14);
  // the wind-up key at the back of the head: a shaft and two rounded wings
  m.s.add(cyl(0.032, 0.032, 0.2, 10), '#ffd36a', { rough: 0.25, metal: 0.7 }, M(0, 0, -0.08, 0, 1, 1, 1, Math.PI / 2), EXTRA);
  for (const s of [-1, 1]) m.s.add(new THREE.TorusGeometry(0.085, 0.034, 7, 16), '#ffd36a', { rough: 0.25, metal: 0.7 }, M(s * 0.105, 0, -0.18, 0, 1.1, 1, 0.8), EXTRA);
  // arms: a hose of rings and a claw round the wheel
  for (const part of [ARM_L, ARM_R]) {
    m.rod([0, 0, 0], [0, 0, ARM_LEN - 0.12], 0.05, dark, MATTE_DARK, part);
    for (let i = 0; i < 4; i++) m.s.add(new THREE.TorusGeometry(0.058, 0.024, 6, 12), tin, TIN, M(0, 0, 0.09 + i * 0.08), part);
    m.s.add(cyl(0.085, 0.07, 0.08, 12), orange, RUBBER, M(0, 0, ARM_LEN - 0.12, 0, 1, 1, 1, Math.PI / 2), part);
    m.s.add(new THREE.TorusGeometry(0.075, 0.034, 7, 14, Math.PI * 1.5).rotateZ(-Math.PI * 0.75).rotateX(Math.PI / 2).rotateY(-Math.PI / 2), light, TIN, M(0, 0, ARM_LEN), part);
  }
  return { at: new THREE.Vector3(0, HYC, HZ - 0.34), on: HEAD, kind: 'wind' };
}

function duck(m: Maker): Toy['extra'] {
  const yellow = '#ffcb12', pale = '#ffe06a', orange = '#ff7d1a', strap = '#18a7d8';
  m.egg(0, 0.68, -0.4, 0.39, 0.35, 0.38, yellow, RUBBER, BODY, undefined, 24);
  m.egg(0, 0.76, -0.22, 0.28, 0.26, 0.22, pale, RUBBER, BODY, undefined, 18);
  m.egg(0, 0.96, -0.4, 0.22, 0.12, 0.21, yellow, RUBBER, BODY);
  for (const s of [-1, 1]) {
    m.rod([s * 0.18, 0.5, -0.05], [s * 0.2, 0.5, 0.18], 0.06, orange, RUBBER);
    // webbed feet, soles forward: a fan of three toes
    for (const t of [-1, 0, 1]) m.egg(s * 0.21 + t * 0.075, 0.6 - Math.abs(t) * 0.02, 0.28, 0.055, 0.14, 0.04, orange, RUBBER, BODY, { x: -0.1, y: 0, z: -t * 0.38 }, 10);
    m.egg(s * 0.21, 0.52, 0.26, 0.1, 0.08, 0.06, orange, RUBBER, BODY, undefined, 10);
  }
  // the head: round, a wide smiling beak, big eyes
  m.egg(HX, HYC, HZ, 0.45, 0.43, 0.42, yellow, RUBBER, HEAD, undefined, 28);
  m.egg(HX, HYC - 0.07, HZ + 0.44, 0.225, 0.065, 0.2, orange, RUBBER, HEAD, { x: -0.12, y: 0, z: 0 }, 18);
  m.egg(HX, HYC - 0.145, HZ + 0.4, 0.165, 0.05, 0.155, '#e85f0c', RUBBER, HEAD, { x: 0.16, y: 0, z: 0 }, 14);
  for (const s of [-1, 1]) {
    m.egg(s * 0.055, HYC - 0.015, HZ + 0.53, 0.014, 0.012, 0.012, '#b84a08', RUBBER, HEAD, undefined, 6);
    m.egg(s * 0.3, HYC - 0.07, HZ + 0.305, 0.075, 0.05, 0.03, '#ff9a5a', RUBBER, HEAD, { x: 0, y: s * 0.75, z: 0 }, 10);
  }
  m.eyes(0.185, HYC + 0.09, HZ + 0.36, 0.07, 1.35, 0.45);
  // swimming goggles pushed up on the forehead, the strap round the back
  m.s.add(new THREE.TorusGeometry(0.432, 0.034, 6, 36), strap, { rough: 0.5 }, M(HX, HYC + 0.17, HZ - 0.02, 0, 0.95, 0.89, 1.4, Math.PI / 2 + 0.42), HEAD);
  for (const s of [-1, 1]) {
    const at = M(s * 0.135, HYC + 0.325, HZ + 0.28, s * 0.3, 1, 1, 1, Math.PI / 2 - 0.85);
    m.s.add(cyl(0.12, 0.135, 0.085, 18), strap, RUBBER, at, HEAD);
    m.s.add(cyl(0.092, 0.092, 0.02, 18), '#c9f7ff', GLOSS, at.clone().multiply(M(0, 0.045, 0)), HEAD);
    m.s.add(cyl(0.03, 0.03, 0.012, 8), '#ffffff', GLOSS, at.clone().multiply(M(-0.035, 0.055, -0.03)), HEAD);
  }
  // a tuft on top
  for (const [z, h, r] of [[0.02, 0.15, -0.5], [-0.05, 0.19, -0.95], [-0.1, 0.13, -1.4]] as const) m.egg(0, HYC + 0.44, HZ + z - 0.05, 0.035, h * 0.62, 0.045, yellow, RUBBER, HEAD, { x: r, y: 0, z: 0 }, 10);
  // the tail, turned up behind the seat
  m.egg(0, 0.1, -0.1, 0.17, 0.1, 0.24, yellow, RUBBER, EXTRA, { x: 0.75, y: 0, z: 0 }, 14);
  m.egg(0, 0.22, -0.22, 0.09, 0.055, 0.14, pale, RUBBER, EXTRA, { x: 1.0, y: 0, z: 0 }, 10);
  // wings for arms: flat, with three feather tips round the wheel
  for (const part of [ARM_L, ARM_R]) {
    m.egg(0, 0, ARM_LEN * 0.45, 0.075, 0.14, ARM_LEN * 0.55, yellow, RUBBER, part);
    for (const t of [-1, 0, 1]) m.egg(0, t * 0.06, ARM_LEN - 0.02 - Math.abs(t) * 0.03, 0.045, 0.045, 0.11, t === 0 ? yellow : pale, RUBBER, part, { x: -t * 0.35, y: 0, z: 0 }, 10);
  }
  return { at: new THREE.Vector3(0, 0.88, -0.78), on: BODY, kind: 'wag' };
}

function dino(m: Maker): Toy['extra'] {
  const green = '#62c94a', deep = '#3f9f38', belly = '#f2f5bf', orange = '#ff9130', yellow = '#ffd84a', horn = '#fff3d6';
  m.egg(0, 0.7, -0.4, 0.36, 0.37, 0.33, green, SKIN, BODY, undefined, 22);
  m.egg(0, 0.69, -0.2, 0.25, 0.28, 0.165, belly, SKIN, BODY, undefined, 18);
  for (const y of [0.56, 0.67, 0.78]) m.arc(0, y + 0.16, -0.055 - Math.abs(y - 0.67) * 0.28, 0.19, 1.25, 0.01, '#d5d98a', SKIN, BODY);
  for (const s of [-1, 1]) {
    m.egg(s * 0.21, 0.52, 0.0, 0.145, 0.145, 0.27, green, SKIN);
    m.egg(s * 0.22, 0.57, 0.27, 0.15, 0.16, 0.1, green, SKIN);
    m.egg(s * 0.22, 0.55, 0.345, 0.085, 0.085, 0.03, belly, SKIN, BODY, undefined, 12);
    for (const t of [-1, 0, 1]) m.egg(s * 0.22 + t * 0.085, 0.7, 0.29, 0.034, 0.045, 0.04, horn, RUBBER, BODY, undefined, 8);
  }
  // the head: a round snout with a small beak, big eyes, three little horns
  m.egg(HX, HYC, HZ, 0.41, 0.39, 0.39, green, SKIN, HEAD, undefined, 26);
  m.egg(HX, HYC - 0.13, HZ + 0.27, 0.3, 0.21, 0.25, '#84dc68', SKIN, HEAD, undefined, 20);
  m.arc(HX, HYC - 0.09, HZ + 0.46, 0.16, 1.7, 0.014, '#2b6b2a', SKIN, HEAD, true, 0.2);
  for (const s of [-1, 1]) {
    m.egg(s * 0.07, HYC - 0.04, HZ + 0.485, 0.02, 0.016, 0.016, '#2b6b2a', SKIN, HEAD, undefined, 6);
    m.egg(s * 0.285, HYC - 0.1, HZ + 0.33, 0.06, 0.042, 0.03, '#ff9d7a', SKIN, HEAD, { x: 0, y: s * 0.7, z: 0 }, 10);
    m.s.add(new THREE.ConeGeometry(0.062, 0.25, 10), horn, RUBBER, M(s * 0.2, HYC + 0.4, HZ + 0.2, 0, 1, 1, 1, 0.55, s * -0.22), HEAD);
    // spots on the cheeks and the back of the head
    m.egg(s * 0.36, HYC + 0.08, HZ - 0.02, 0.05, 0.08, 0.08, deep, SKIN, HEAD, undefined, 8);
  }
  m.s.add(new THREE.ConeGeometry(0.058, 0.14, 10), horn, RUBBER, M(0, HYC + 0.06, HZ + 0.49, 0, 1, 1, 1, 0.6), HEAD);
  m.eyes(0.18, HYC + 0.1, HZ + 0.345, 0.072, 1.3, 0.45);
  // the frill: a scalloped fan behind the head, orange with a yellow button on every scallop
  const fan = new THREE.Shape();
  const N = 7, A0 = -0.42, A1 = Math.PI + 0.42;
  for (let i = 0; i <= N * 6; i++) {
    const u = i / (N * 6), a = A0 + (A1 - A0) * u, r = 0.54 + 0.075 * Math.abs(Math.sin(u * N * Math.PI));
    if (i === 0) fan.moveTo(Math.cos(a) * r, Math.sin(a) * r); else fan.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  fan.closePath();
  const frill = new THREE.ExtrudeGeometry(fan, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -0.025);
  const back = M(0, HYC + 0.02, HZ - 0.12, 0, 1, 1, 1, -0.22);
  m.s.add(frill, orange, SKIN, back, HEAD);
  m.s.add(new THREE.TorusGeometry(0.43, 0.028, 5, 24, A1 - A0).rotateZ(A0), deep, SKIN, back.clone().multiply(M(0, 0, 0.0, 0, 1, 1, 2.2)), HEAD);
  for (let i = 0; i < N; i++) {
    const a = A0 + (A1 - A0) * ((i + 0.5) / N);
    m.s.add(ball(1, 10, 6), yellow, SKIN, back.clone().multiply(M(Math.cos(a) * 0.515, Math.sin(a) * 0.515, 0, 0, 0.048, 0.048, 0.066)), HEAD);
  }
  // the tail, curling up behind the seat with its little plates
  const tail: Array<[number, number, number]> = [[0, 0, 0], [0.02, -0.02, -0.14], [0.05, 0.06, -0.27], [0.08, 0.2, -0.34], [0.09, 0.34, -0.33]];
  tail.forEach(([x, y, z], i) => {
    if (i > 0) m.rod(tail[i - 1]!, [x, y, z], 0.125 - i * 0.022, green, SKIN, EXTRA);
    if (i > 0) m.s.add(new THREE.ConeGeometry(0.055, 0.12, 8), orange, SKIN, M(x, y + (i < 3 ? 0.13 : 0.04), z - (i < 3 ? 0.02 : 0.1), 0, 0.5, 1, 1, i < 3 ? -0.3 : -1.3), EXTRA);
  });
  for (const part of [ARM_L, ARM_R]) {
    m.rod([0, 0, 0], [0, -0.03, ARM_LEN - 0.08], 0.088, green, SKIN, part);
    m.egg(0, 0, ARM_LEN, 0.1, 0.095, 0.105, green, SKIN, part, undefined, 12);
    for (const t of [-1, 0, 1]) m.egg(t * 0.05, 0.045, ARM_LEN + 0.085, 0.022, 0.022, 0.035, horn, RUBBER, part, undefined, 6);
  }
  return { at: new THREE.Vector3(0, 0.78, -0.74), on: BODY, kind: 'wag' };
}

const BUILD: Readonly<Record<ToyId, (m: Maker) => Toy['extra']>> = { bear, robot, duck, dino };

/** A toy driver sitting in kart coordinates: a group holding its one mesh, posed at the wheel. */
export function buildToy(id: ToyId, top: boolean): THREE.Group {
  const m = new Maker();
  const extra = BUILD[id](m);
  m.wheel(TOY_LOOKS[id].kartTrim);
  const parts: PartsUniform = { value: Array.from({ length: PARTS }, () => new THREE.Matrix4()) };
  const mesh = new THREE.Mesh(m.s.merge(), surfaceMaterial(top, parts));
  mesh.name = 'toyBody';
  mesh.customDepthMaterial = partsDepthMaterial(parts);
  // (arms are modelled round the origin: the sphere that holds the toy whatever it does)
  mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, -0.3), 1.5);
  const g = new THREE.Group();
  g.name = `driver-${id}`;
  g.userData.toy = { id, parts, mesh, extra } satisfies Toy;
  g.add(mesh);
  poseToy(g.userData.toy as Toy, { steer: 0, look: 0, cheer: 0, t: 0 });
  return g;
}

/** Where the middle of a toy's head is (kart coordinates) and its size, for its picture. */
export const TOY_HEAD = { at: new THREE.Vector3(0, HYC + 0.06, HZ), r: 0.5 } as const;

// scratch (posing allocates nothing)
const q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
const v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), hand = new THREE.Vector3(), sh = new THREE.Vector3(), up = new THREE.Vector3();
const Zed = new THREE.Vector3(0, 0, 1);
const tmp = new THREE.Matrix4();

/** out = a turn of (x, y, z) about `pivot`, shifted up by `lift`. */
function turnAbout(out: THREE.Matrix4, pivot: THREE.Vector3, x: number, y: number, z: number, lift = 0): THREE.Matrix4 {
  q.setFromEuler(e.set(x, y, z));
  out.compose(v.set(pivot.x, pivot.y + lift, pivot.z), q, one);
  return out.multiply(tmp.makeTranslation(-pivot.x, -pivot.y, -pivot.z));
}

/** Poses a toy: the same motions as the family's (leaning, looking, holding the wheel, cheering, waving, startled). */
export function poseToy(toy: Toy, p: Pose): void {
  const P = toy.parts.value;
  const cheer = Math.min(1, Math.max(0, p.cheer || 0)), flail = Math.min(1, Math.max(0, p.flail ?? 0)), wave = Math.min(1, Math.max(0, p.wave ?? 0)) * (1 - cheer);
  const lean = Math.max(-1, Math.min(1, p.lean ?? 0)), glance = (p.glance ?? 0) * (1 - cheer), bump = p.bump ?? 0;
  const bounce = cheer * Math.abs(Math.sin(p.t * 7)) * 0.07;
  turnAbout(P[BODY]!, SEAT, 0.02 - 0.05 * cheer, glance * 0.2, -lean * 0.16 + Math.sin(p.t * 7) * 0.07 * cheer, bump + bounce);
  turnAbout(P[HEAD]!, NECK, -0.14 * cheer + Math.sin(p.t * 9) * 0.05 * cheer - flail * 0.12 + flail * Math.sin(p.t * 13) * 0.12 + bump * 0.8,
    p.look * (1 - cheer) + glance * 1.2, lean * 0.06 + Math.sin(p.t * 6) * 0.13 * (cheer + 0.5 * wave), bump * 0.6);
  P[HEAD]!.premultiply(P[BODY]!);
  // the steering wheel
  q.setFromEuler(e.set(-KART.wheel.tilt, 0, 0));
  P[WHEEL]!.compose(v.set(0, TOY_WHEEL.y, TOY_WHEEL.z), q, one).multiply(tmp.makeRotationZ(-p.steer * 1.5));
  // the arms: onto their grips, up for the cheer (or one of them, for a wave), flung about when hit
  for (const side of [1, -1] as const) {
    sh.set(side * SHOULDER.x, SHOULDER.y, SHOULDER.z).applyMatrix4(P[BODY]!);
    hand.set(side * Math.sin(GRIP_A) * KART.wheel.r, Math.cos(GRIP_A) * KART.wheel.r, 0.03).applyMatrix4(P[WHEEL]!);
    const lift = Math.max(cheer, side === 1 ? wave : 0);
    if (lift > 0) hand.lerp(up.set(sh.x + side * (0.3 + Math.sin(p.t * 10 + side) * 0.13), sh.y + 0.46, sh.z + 0.16), lift);
    if (flail > 0) hand.lerp(up.set(sh.x + side * (0.42 + 0.08 * Math.sin(p.t * 17 + side)), sh.y + 0.12 + 0.22 * Math.sin(p.t * 19 + 2.3 * side), sh.z + 0.14), flail * (1 - cheer));
    hand.sub(sh);
    const len = Math.max(0.05, hand.length());
    q.setFromUnitVectors(Zed, hand.divideScalar(len));
    P[side === 1 ? ARM_L : ARM_R]!.compose(sh, q, v.set(1, 1, Math.min(1.3, Math.max(0.75, len / ARM_LEN))));
  }
  // the trinket
  const x = toy.extra;
  if (x.kind === 'wind') q.setFromEuler(e.set(0, 0, p.t * 3));
  else if (x.kind === 'flutter') q.setFromEuler(e.set(0.12 + Math.sin(p.t * 11) * 0.16, Math.sin(p.t * 7.3) * 0.18 - p.steer * 0.3, Math.sin(p.t * 9) * 0.1));
  else q.setFromEuler(e.set(Math.sin(p.t * 5.1) * 0.06, Math.sin(p.t * (6 + 5 * cheer)) * (0.16 + 0.25 * cheer) - p.steer * 0.25, 0));
  P[EXTRA]!.compose(v.copy(x.at), q, one).premultiply(P[x.on]!);
}
