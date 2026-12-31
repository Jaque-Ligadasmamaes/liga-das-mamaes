// The drivers in the karts: the family. The real 3D characters, and a well-made stand-in for when a
// file is missing.
//
// loadDriver(id) first tries /assets/drivers/<id>.glb (public/assets/drivers/<id>.glb in the repo). The
// family's files are skinned standing characters: figureDriver() merges each into one skinned draw,
// finds its 17 bones by name, sits it in the kart by posing the bones (figure.ts: legs to the pedals,
// arms solved onto the wheel) and puts an open-face helmet on its head (helmet.ts). A plain model without
// a usable skeleton is seated by its bounding box instead (scaled to the seated height, its back to the
// seat back) and turned by the optional pivots `cabeca_pivo`, `ombro_direito`, `ombro_esquerdo`. If the
// file is missing (or anything goes wrong), the stand-in is used: a small racing driver in the person's
// colours whose look IS the helmet (a big rounded shell, a tinted visor, stripes and an emblem: bolt,
// star, crown or heart; no face), with a racing suit, gloves on the wheel and boots; child-sized for Raio
// and Pipa, adult-sized for the parents. loadDriver never rejects.
import * as THREE from 'three';
import { Bucket } from '../stunt/scenery';
import { KART, M, ball, cyl, emblemGeometry, kartMaterials, rbox, type KartMaterials } from './kartModel';
import { LOOKS, type DriverId, type Look } from './look';
import { assembleCharacter, poseFigure, rigFigure, seatFigure, type Figure } from './figure';
import { buildHelmet } from './helmet';
import { FITS } from './skeleton';
import { poseToy, type Toy } from './toys';
import { copyCharacter } from '../family/characters';

export const HEAD_NODE = 'cabeca_pivo';
export const SHOULDER_R = 'ombro_direito';
export const SHOULDER_L = 'ombro_esquerdo';

/** Seated height (seat pan to the top of the head, in kart units) each person's model is scaled to. */
export const SEATED_HEIGHT: Readonly<Record<DriverId, number>> = { raio: 1.18, pipa: 1.05, coroa: 1.48, flor: 1.42 };

export interface DriverRig {
  root: THREE.Object3D;
  head: THREE.Object3D | null;
  shoulderL: THREE.Object3D | null;
  shoulderR: THREE.Object3D | null;
  /** True for the built-in stand-in (its arms reach for the grips); false for a dropped-in model. */
  standIn: boolean;
  /** Where the hands hold the wheel (set when the driver is put in a kart). */
  gripL: THREE.Object3D | null;
  gripR: THREE.Object3D | null;
  restHead: THREE.Quaternion;
  restL: THREE.Quaternion;
  restR: THREE.Quaternion;
  /** Rest length of the stand-in's arms (shoulder to grip). */
  armLen: number;
  /** A skinned family character driven by its bones (null for the stand-in and plain models). */
  figure: Figure | null;
  /** One of the rival toys (toys.ts), or null. */
  toy: Toy | null;
}

export interface Pose {
  /** Steering -1 (right) .. 1 (left). */
  steer: number;
  /** Where the head looks: radians, positive to the left. */
  look: number;
  /** 0..1: arms up, cheering (the finish). */
  cheer: number;
  /** Time (s), for the cheer's wave. */
  t: number;
  /** Sideways pull of the bend, -1..1 (positive: a left bend; the body leans into it). */
  lean?: number;
  /** A jolt up from a bump or a landing (kart units). */
  bump?: number;
  /** 0..1 arms flailing (spun out by a hit). */
  flail?: number;
  /** 0..1 a glance back (a rival close behind). */
  glance?: number;
  /** 0..1 one arm up, waving (the other stays on the wheel). */
  wave?: number;
}

// ---- the stand-in ------------------------------------------------------------------------------------

const UP = new THREE.Vector3(0, 1, 0);

/** A rounded limb from a to b (a capsule), for a Bucket. */
function limb(b: Bucket, a: THREE.Vector3, c: THREE.Vector3, r: number, color: string): void {
  const len = a.distanceTo(c);
  const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len), 6, 12);
  const mid = a.clone().add(c).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, c.clone().sub(a).normalize());
  b.add(g, color, new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
}

/** The body measures of a stand-in, from the person's size. */
export function standInMeasures(look: Look) {
  const s = look.size;
  const lean = 0.24;
  const up = new THREE.Vector3(0, Math.cos(lean), -Math.sin(lean));
  const hip = new THREE.Vector3(0, KART.seat.y + 0.13, -0.5 + (1 - s) * 0.08);
  const torsoR = 0.2 + 0.07 * s;
  const torsoLen = 0.16 + 0.3 * s;
  const shoulderC = hip.clone().addScaledVector(up, torsoLen * 0.95 + torsoR * 0.9);
  const helmetR = 0.4 * (0.74 + 0.26 * s);   // big, round helmets: the cute proportion
  const neckTop = shoulderC.clone().addScaledVector(up, 0.05 + 0.08 * s);
  const helmetC = neckTop.clone().addScaledVector(up, helmetR * 0.8);
  const shoulderW = torsoR * 1.08;
  return { s, lean, up, hip, torsoR, torsoLen, shoulderC, helmetR, neckTop, helmetC, shoulderW };
}

/** The built-in driver: a small racer in the person's colours, in kart coordinates (sitting on the seat). */
export function buildStandIn(id: DriverId, mats?: KartMaterials, top = false): THREE.Group {
  const look = LOOKS[id];
  const m = mats ?? kartMaterials(top);
  const d = standInMeasures(look);
  const root = new THREE.Group();
  root.name = `driver-${id}`;
  root.userData.standIn = true;

  // ---- the body: suit, legs, boots, collar, belt, the chest badge (one mesh)
  const body = new Bucket();
  const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  body.add(ball(1, 18, 12), look.suit, M(d.hip.x, d.hip.y, d.hip.z, 0, d.torsoR * 1.15, d.torsoR * 0.8, d.torsoR * 1.1));
  const chestTop = d.shoulderC.clone().addScaledVector(d.up, -d.torsoR * 0.55);
  limb(body, d.hip, chestTop, d.torsoR, look.suit);
  // trim stripes down the sides, the belt, the zip
  for (const sx of [-1, 1]) {
    const a = d.hip.clone().add(V(sx * d.torsoR * 0.98, 0.02, 0)), c = chestTop.clone().add(V(sx * d.torsoR * 0.98, 0, 0));
    limb(body, a, c, 0.028, look.suitTrim);
  }
  body.add(new THREE.TorusGeometry(d.torsoR * 1.0, 0.035, 8, 24), '#26272d', M(d.hip.x, d.hip.y + 0.12, d.hip.z + 0.0, 0, 1, 1, 1, Math.PI / 2 - d.lean));
  const front = d.shoulderC.clone().addScaledVector(d.up, -d.torsoLen * 0.45).add(V(0, 0, d.torsoR * 0.96));
  body.add(rbox(0.03, d.torsoLen * 0.7, 0.02, 0.01), look.suitTrim, M(front.x, front.y, front.z, 0, 1, 1, 1, -d.lean));
  body.add(emblemGeometry(look.emblem, 0.13 + 0.03 * d.s, 0.3), look.emblemColor, M(front.x + 0.1 * d.s, front.y + 0.06, front.z + 0.02, 0, 1, 1, 1, -d.lean));
  // shoulders
  for (const sx of [-1, 1]) body.add(ball(d.torsoR * 0.55, 14, 10), look.suit, M(sx * d.shoulderW, d.shoulderC.y - 0.03, d.shoulderC.z));
  // neck (a dark balaclava) and the collar
  limb(body, d.shoulderC, d.neckTop.clone().addScaledVector(d.up, 0.06), 0.085 + 0.02 * d.s, '#1f2026');
  body.add(new THREE.TorusGeometry(0.11 + 0.025 * d.s, 0.035, 8, 20), look.suitTrim, M(d.shoulderC.x, d.shoulderC.y + 0.02, d.shoulderC.z, 0, 1, 1, 1, Math.PI / 2 - d.lean));
  // legs out along the floor under the nose, knees up a little, boots at the pedals
  for (const sx of [-1, 1]) {
    const hipJ = d.hip.clone().add(V(sx * 0.12 * (0.7 + 0.3 * d.s), -0.02, 0.06));
    const knee = V(sx * (0.16 + 0.03 * d.s), d.hip.y + 0.14 + 0.05 * d.s, d.hip.z + 0.25 + 0.38 * d.s);
    const ankle = V(sx * 0.17, KART.seat.y + 0.04, knee.z + 0.22 + 0.24 * d.s);
    const r = 0.075 + 0.03 * d.s;
    limb(body, hipJ, knee, r, look.suit);
    limb(body, knee, ankle, r * 0.9, look.suit);
    body.add(rbox(0.16, 0.17, 0.27, 0.07), look.boots, M(ankle.x, ankle.y + 0.04, ankle.z + 0.08));
  }
  const bodyMesh = body.mesh('driverBody', m.matte)!;
  root.add(bodyMesh);

  // ---- the head: the helmet is the look (pivot at the top of the neck)
  const head = new THREE.Group();
  head.name = HEAD_NODE;
  head.position.copy(d.neckTop);
  root.add(head);
  const R = d.helmetR;
  const c = d.helmetC.clone().sub(d.neckTop);  // the helmet's centre in the pivot's space
  const shell = new Bucket();
  shell.add(new THREE.SphereGeometry(R, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.8), look.helmet, M(c.x, c.y, c.z, 0, 1, 0.97, 1.05));
  shell.add(new THREE.TorusGeometry(R * 0.6, R * 0.09, 8, 28), '#1c1d22', M(c.x, c.y - R * 0.78, c.z, 0, 1, 1, 1, Math.PI / 2));   // the soft rim
  // two racing stripes from the back, over the top, to just above the visor
  for (const sx of [-1, 1]) {
    shell.add(new THREE.TorusGeometry(R * 1.008, R * 0.055, 6, 40, Math.PI * 0.74), look.stripe, M(c.x + sx * R * 0.17, c.y, c.z, Math.PI / 2, 1 - 0.06, 1, 1.04));
  }
  // a little spoiler at the back
  shell.add(rbox(R * 0.9, R * 0.1, R * 0.36, R * 0.05), look.stripe, M(c.x, c.y + R * 0.6, c.z - R * 0.78, 0, 1, 1, 1, 0.75));
  for (const sx of [-1, 1]) shell.add(rbox(R * 0.08, R * 0.2, R * 0.2, R * 0.03), look.stripe, M(c.x + sx * R * 0.3, c.y + R * 0.52, c.z - R * 0.72, 0, 1, 1, 1, 0.75));
  // the emblem on both sides
  for (const sx of [-1, 1]) {
    shell.add(emblemGeometry(look.emblem, R * 0.62, 0.22), look.emblemColor, M(c.x + sx * R * 0.985, c.y + R * 0.08, c.z - R * 0.08, sx * Math.PI / 2, 1, 1, 0.6));
  }
  // a bright glint on the visor (reads as glass on any screen)
  const glint = new THREE.TorusGeometry(R * 1.03, R * 0.03, 6, 16, 0.55);
  glint.rotateZ(-0.275).rotateY(-Math.PI / 2).rotateZ(1.1).rotateX(-0.32).rotateY(0.42).scale(1, 0.97, 1.05).translate(c.x, c.y, c.z);
  shell.add(glint, '#ffffff');
  const shellMesh = shell.mesh('helmet', m.paint)!;
  head.add(shellMesh);
  // the tinted visor: a curved band across the front
  const visor = new Bucket();
  visor.add(new THREE.SphereGeometry(R * 1.018, 32, 10, Math.PI / 2 - 1.12, 2.24, 1.02, 0.72), look.visor, M(c.x, c.y, c.z, 0, 1, 0.97, 1.05));
  const visorMesh = visor.mesh('visor', m.visor)!;
  head.add(visorMesh);

  // ---- the arms: each built along +z from its shoulder pivot, reaching for its grip on the wheel
  const armLen = 0.56 + 0.2 * d.s;
  const arm = (side: 1 | -1, name: string): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(side * d.shoulderW, d.shoulderC.y - 0.04, d.shoulderC.z);
    const b = new Bucket();
    const r = 0.065 + 0.02 * d.s;
    const elbow = V(0, -0.07, armLen * 0.5);
    const wrist = V(0, -0.01, armLen - 0.09);
    limb(b, V(0, 0, 0), elbow, r, look.suit);
    limb(b, elbow, wrist, r * 0.92, look.suit);
    b.add(cyl(r * 1.25, r * 1.15, 0.07, 14), look.suitTrim, M(wrist.x, wrist.y, wrist.z - 0.02, 0, 1, 1, 1, Math.PI / 2));   // cuff
    b.add(ball(0.085 + 0.015 * d.s, 14, 10), look.gloves, M(0, 0, armLen, 0, 1, 0.85, 1.15));                                // mitt
    b.add(ball(0.04, 10, 8), look.gloves, M(-side * 0.06, 0.04, armLen - 0.04));                                          // thumb
    const mesh = b.mesh(`${name}-mesh`, m.matte)!;
    pivot.add(mesh);
    pivot.userData.armLen = armLen;
    return pivot;
  };
  root.add(arm(1, SHOULDER_L), arm(-1, SHOULDER_R));
  root.userData.armLen = armLen;
  return root;
}

// ---- the slot for real models -------------------------------------------------------------------------

export type LoadModel = (url: string) => Promise<THREE.Object3D>;
export interface LoadOptions {
  /** Loads a GLB (default: a copy from the family's shared cache, src/family/characters.ts). */
  load?: LoadModel;
  /** Where the files are (default /assets/drivers). */
  base?: string;
  mats?: KartMaterials;
  top?: boolean;
}

/**
 * A skinned family character, seated and rigged: one skinned draw, the bones posed for driving, the
 * helmet on the head. Null when the file has no skeleton that can be seated.
 */
export function figureDriver(scene: THREE.Object3D, id: DriverId, top = false, mats?: KartMaterials): THREE.Group | null {
  const made = assembleCharacter(scene, top);
  if (!made) return null;
  const f = rigFigure(made.armature, made.mesh, id);
  if (!f) return null;
  const holder = new THREE.Group();
  holder.name = `driver-${id}`;
  holder.userData.standIn = false;
  holder.userData.figure = f;
  seatFigure(f, holder);
  if (f.bones.head) {
    const helmet = buildHelmet(f, LOOKS[id], top, mats);
    if (helmet) f.bones.head.add(helmet);
  }
  return holder;
}

/**
 * Seats a dropped-in model: uniform scale to the person's seated height, centred across the seat, its
 * bottom on the seat pan, its back against the seat back. The model is expected in its driving pose,
 * facing +z, y up (glTF's own convention).
 */
export function seatModel(model: THREE.Object3D, id: DriverId): THREE.Group {
  const holder = new THREE.Group();
  holder.name = `driver-${id}`;
  holder.userData.standIn = false;
  model.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(model);
  if (bb.isEmpty()) { holder.add(model); return holder; }
  const size = bb.getSize(new THREE.Vector3());
  const k = SEATED_HEIGHT[id] / Math.max(1e-3, size.y);
  model.scale.multiplyScalar(k);
  model.position.set(
    model.position.x * k - ((bb.min.x + bb.max.x) / 2) * k,
    model.position.y * k - bb.min.y * k + KART.seat.y + 0.06,
    model.position.z * k - bb.min.z * k + KART.seat.back + 0.06,
  );
  model.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { mesh.castShadow = true; } });
  holder.add(model);
  return holder;
}

/** The driver for a racer: the real model if its file is there, else the stand-in. Never rejects. */
export async function loadDriver(id: DriverId, opts: LoadOptions = {}): Promise<THREE.Object3D> {
  const url = `${opts.base ?? '/assets/drivers'}/${FITS[id].file ?? id}.glb`;
  try {
    const model = await (opts.load ?? copyCharacter)(url);
    if (!model) throw new Error('empty model');
    let fig: THREE.Group | null = null;
    try { fig = figureDriver(model, id, opts.top ?? false, opts.mats); } catch { fig = null; }
    return fig ?? seatModel(model, id);
  } catch {
    return buildStandIn(id, opts.mats, opts.top ?? false);
  }
}

/** Finds the named pivots of a driver (stand-in or model) and remembers their rest poses. */
export function rigOf(root: THREE.Object3D): DriverRig {
  const cached = root.userData.rig as DriverRig | undefined;
  if (cached) return cached;
  const find = (n: string): THREE.Object3D | null => root.getObjectByName(n) ?? null;
  const head = find(HEAD_NODE), shoulderL = find(SHOULDER_L), shoulderR = find(SHOULDER_R);
  const rig: DriverRig = {
    root, head, shoulderL, shoulderR, standIn: root.userData.standIn === true, gripL: null, gripR: null,
    restHead: head ? head.quaternion.clone() : new THREE.Quaternion(),
    restL: shoulderL ? shoulderL.quaternion.clone() : new THREE.Quaternion(),
    restR: shoulderR ? shoulderR.quaternion.clone() : new THREE.Quaternion(),
    armLen: Number(root.userData.armLen) || 0.7,
    figure: (root.userData.figure as Figure | undefined) ?? null,
    toy: (root.userData.toy as Toy | undefined) ?? null,
  };
  root.userData.rig = rig;
  return rig;
}

// scratch (posing allocates nothing)
const tmpV = new THREE.Vector3();
const tmpW = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpS = new THREE.Vector3();
const tmpU = new THREE.Vector3();

/**
 * Poses a driver: the head turns into the bend, the hands follow the wheel, and at the finish both
 * arms go up and wave. The stand-in's arms reach for the grips; a model's shoulders turn from rest.
 */
export function poseDriver(rig: DriverRig, p: Pose): void {
  if (rig.toy) { poseToy(rig.toy, p); return; }
  if (rig.figure) { poseFigure(rig.figure, p, rig.gripL, rig.gripR); return; }
  const cheer = Math.min(1, Math.max(0, p.cheer));
  const wave = Math.min(1, Math.max(0, p.wave ?? 0)) * (1 - cheer);
  if (rig.head) {
    tmpE.set(-0.25 * cheer + Math.sin(p.t * 9) * 0.06 * cheer, p.look * (1 - cheer), Math.sin(p.t * 7) * 0.12 * cheer, 'YXZ');
    rig.head.quaternion.copy(rig.restHead).multiply(tmpQ.setFromEuler(tmpE));
  }
  const arms: Array<[THREE.Object3D | null, THREE.Object3D | null, THREE.Quaternion, number]> = [
    [rig.shoulderL, rig.gripL, rig.restL, 1], [rig.shoulderR, rig.gripR, rig.restR, -1],
  ];
  for (const [sh, grip, rest, side] of arms) {
    if (!sh) continue;
    if (rig.standIn) {
      sh.updateMatrixWorld();
      // where the hand goes: on its grip, or up in the air waving
      if (grip) grip.getWorldPosition(tmpV); else sh.getWorldPosition(tmpV).add(tmpW.set(0, -0.2, 0.6));
      const lifted = Math.max(cheer, side === 1 ? wave : 0);
      if (lifted > 0) {
        sh.getWorldPosition(tmpW);
        const sway = Math.sin(p.t * 10 + side) * 0.18;
        const up = sh.parent ? sh.parent.getWorldQuaternion(tmpQ) : tmpQ.identity();
        const lift = tmpW.add(tmpU.set(side * (0.22 + sway), 0.72, 0.12).applyQuaternion(up));
        tmpV.lerp(lift, lifted);
      }
      sh.lookAt(tmpV);
      sh.getWorldPosition(tmpW);
      const len = tmpW.distanceTo(tmpV);
      const wsc = sh.parent ? sh.parent.getWorldScale(tmpS).x : 1;
      sh.scale.set(1, 1, Math.min(1.25, Math.max(0.7, len / (rig.armLen * (wsc || 1)))));
    } else {
      tmpE.set(-2.4 * cheer, 0, side * p.steer * 0.22 * (1 - cheer), 'YXZ');
      sh.quaternion.copy(rest).multiply(tmpQ.setFromEuler(tmpE));
    }
  }
}
