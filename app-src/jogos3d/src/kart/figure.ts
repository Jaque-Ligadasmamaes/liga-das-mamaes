// A family member's skinned 3D character, seated in a kart and driven by its bones.
//
// The characters come standing (feet on y=0, facing +z, metres) with a 17-bone skeleton and different
// rest poses (arms open, waving, a thumbs-up). prepareFigure() turns one into a kart driver once, at
// load: the mesh's parts become one skinned draw (one material: the texture where there is one, flat
// colours elsewhere), the back of the front-projected texture is repainted towards the hair and clothes
// colours, and the bones are found by name. poseFigure() then sits it every frame: hips on the seat,
// thighs forward, the feet at the pedals, the back reclined, the head up, and both arms solved with
// two-bone IK onto the steering wheel's grips, each elbow bending round its own hinge (so the waving
// arms and the father's bent thumbs-up arm all end up holding the wheel). Leaning into bends, bumps,
// the cheer at the finish and the flailing on a hit are layered on top. Posing allocates nothing.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KART } from './kartModel';
import type { DriverId } from './look';
import { FITS, canSeat, matchBones, solveTwoBone, thinAxis, type BoneMap, type Fit } from './skeleton';

export interface FigurePose {
  /** Steering -1 (right) .. 1 (left). */
  steer: number;
  /** Where the head looks (radians, positive to the left). */
  look: number;
  /** 0..1 both arms up, bouncing (the finish). */
  cheer: number;
  /** Time (s). */
  t: number;
  /** Sideways g into the bend, -1..1 (positive: the bend goes left, the body leans left into it). */
  lean?: number;
  /** A jolt up (kart units, positive up), from bumps and landings. */
  bump?: number;
  /** 0..1 arms flailing (spun out by a hit). */
  flail?: number;
  /** 0..1 a glance back over the shoulder (a rival close behind). */
  glance?: number;
  /** 0..1 the left arm up, waving; the other stays on the wheel. */
  wave?: number;
}

export interface Limb {
  root: THREE.Bone; mid: THREE.Bone; end: THREE.Bone | null;
  l1: number; l2: number; l3: number;
  /** The joint's hinge axis in the root bone's frame (the elbow's or the knee's bend). */
  hinge: THREE.Vector3;
  /** The flat of the end bone (a hand's palm normal, up to its sign), in the end bone's frame. */
  palm: THREE.Vector3 | null;
  /** The middle of the hand's mesh, in the end bone's frame (a fist is not where the bone points). */
  handC: THREE.Vector3 | null;
  side: 1 | -1;
}

export interface Figure {
  id: DriverId;
  fit: Fit;
  /** The armature's root (holds the bones and the mesh; scaled to kart units). */
  armature: THREE.Object3D;
  mesh: THREE.SkinnedMesh;
  bones: BoneMap<THREE.Bone>;
  armL: Limb | null; armR: Limb | null; legL: Limb; legR: Limb;
  /** Rest pose (local) of every bone, and in armature space. */
  restQ: Map<THREE.Bone, THREE.Quaternion>;
  restP: Map<THREE.Bone, THREE.Vector3>;
  restAQ: Map<THREE.Bone, THREE.Quaternion>;
  restAP: Map<THREE.Bone, THREE.Vector3>;
  /** The hip joint at rest (armature space, metres). */
  hipRest: THREE.Vector3;
}

const Y = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);

// ---- load-time: one draw, the back repainted ---------------------------------------------------------

const FLAT_UV = -4;

/**
 * The parts of a character (one primitive per material) become one skinned mesh with one material: the
 * textured part keeps its texture, the flat-coloured parts (skin, hair, shoes...) carry their colour per
 * vertex and a UV flag that skips the texture.
 */
export function mergeCharacter(parts: THREE.SkinnedMesh[], top: boolean): THREE.SkinnedMesh | null {
  if (parts.length === 0) return null;
  const first = parts[0]!;
  let map: THREE.Texture | null = null;
  const maps: THREE.Texture[] = [], mapOf: number[] = [], srcOf: THREE.MeshStandardMaterial[] = [];
  let rough = 0;
  const geos: THREE.BufferGeometry[] = [];
  const flat: THREE.Color[] = [];
  for (const p of parts) {
    if (p.skeleton !== first.skeleton) continue;
    const mat = (Array.isArray(p.material) ? p.material[0] : p.material) as THREE.MeshStandardMaterial;
    const g = p.geometry.index ? p.geometry.clone() : p.geometry.clone();
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    const c = mat.color ?? new THREE.Color(1, 1, 1);
    const textured = !!mat.map;
    if (textured && !map) map = mat.map;
    if (textured && !maps.includes(mat.map!)) { maps.push(mat.map!); srcOf.push(mat); }
    mapOf.push(textured ? maps.indexOf(mat.map!) : 0);
    if (textured) rough = Math.max(rough, mat.roughness ?? 0);
    if (!textured) flat.push(c.clone());
    for (let i = 0; i < n; i++) {
      col[i * 3] = textured ? 1 : c.r; col[i * 3 + 1] = textured ? 1 : c.g; col[i * 3 + 2] = textured ? 1 : c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (!textured) {
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < n; i++) uv.setXY(i, FLAT_UV, FLAT_UV);
    }
    g.setAttribute('backMix', new THREE.BufferAttribute(new Float32Array(n), 1));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight', 'backMix'].includes(k)) g.deleteAttribute(k);
    g.morphAttributes = {};
    geos.push(g);
  }
  // parts with different textures (a body and a face) stay one mesh, drawn once per texture
  const several = maps.length > 1;
  const merged = mergeGeometries(geos, several);
  if (merged && several) merged.groups.forEach((g, i) => { g.materialIndex = mapOf[i] ?? 0; });
  geos.forEach((g) => g.dispose());
  if (!merged) return null;
  const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.72, metalness: 0 });
  if (top) { mat.roughness = 0.66; }
  mat.roughness = Math.max(mat.roughness, Math.min(1, rough));   // a model that comes matte stays matte
  mat.name = 'driver-skin';
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float backMix;\nvarying float vBackMix;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvBackMix = backMix;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBackMix;')
      .replace('#include <map_fragment>', `#ifdef USE_MAP
      vec4 sampledDiffuseColor = vMapUv.x < ${(FLAT_UV / 2).toFixed(1)} ? vec4(1.0) : mix(texture2D( map, vMapUv ), vec4(1.0), vBackMix);
      diffuseColor *= sampledDiffuseColor;
    #endif`);
  };
  mat.customProgramCacheKey = () => 'driver-skin-flat-uv';
  // (hair cards keep their cut-out and both faces)
  const mats = several ? maps.map((m, k) => { const c = mat.clone(); c.map = m; c.alphaTest = srcOf[k]!.alphaTest; c.side = srcOf[k]!.alphaTest > 0 ? THREE.DoubleSide : c.side; c.onBeforeCompile = mat.onBeforeCompile; c.customProgramCacheKey = mat.customProgramCacheKey; return c; }) : null;
  if (mats) mat.dispose();
  const mesh = new THREE.SkinnedMesh(merged, mats ?? mat);
  mesh.name = 'driverBody';
  mesh.bind(first.skeleton, first.bindMatrix);
  mesh.userData.skin = skinColor(flat);
  return mesh;
}

/**
 * A loaded character file made ready: its parts merged into one skinned mesh hanging from the armature
 * (which also holds the bones). Null when there is no usable skeleton. A character that was already
 * assembled (a copy from the shared cache) is taken as it is.
 */
export function assembleCharacter(scene: THREE.Object3D, top: boolean): { armature: THREE.Object3D; mesh: THREE.SkinnedMesh } | null {
  const parts: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) parts.push(o as THREE.SkinnedMesh); });
  if (parts.length === 0) return null;
  const rootBone = parts[0]!.skeleton.bones.find((b) => !(b.parent as THREE.Bone | null)?.isBone);
  const armature = rootBone?.parent;
  if (!armature) return null;
  if (parts.length === 1 && parts[0]!.userData.assembled === true) return { armature, mesh: parts[0]! };
  const mesh = mergeCharacter(parts, top);
  if (!mesh) return null;
  // the merged mesh replaces the parts (their texture lives on in the merged material)
  for (const part of parts) {
    part.parent?.remove(part);
    part.geometry.dispose();
    for (const mm of Array.isArray(part.material) ? part.material : [part.material]) mm.dispose();
  }
  mesh.userData.assembled = true;
  armature.add(mesh);
  return { armature, mesh };
}

// ---- the rig ------------------------------------------------------------------------------------------

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion();
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();

function limb(root: THREE.Bone | undefined, mid: THREE.Bone | undefined, end: THREE.Bone | undefined, side: 1 | -1, fallbackHingeA: THREE.Vector3,
  restAQ: Map<THREE.Bone, THREE.Quaternion>): Limb | null {
  if (!root || !mid) return null;
  const l1 = mid.position.length();
  const l2 = end ? end.position.length() : l1 * 0.9;
  // the hinge from the rest bend when there is one; else the anatomical one
  const midDir = va.copy(Y).applyQuaternion(mid.quaternion);
  const hinge = new THREE.Vector3();
  if (midDir.angleTo(Y) > 0.25) hinge.crossVectors(Y, midDir).normalize();
  else hinge.copy(fallbackHingeA).applyQuaternion(qa.copy(restAQ.get(root)!).invert());
  hinge.addScaledVector(Y, -hinge.dot(Y)).normalize();
  return { root, mid, end: end ?? null, l1, l2, l3: l2 * 0.55, hinge, palm: null, handC: null, side };
}

/**
 * A hand's flat (its thinnest axis) and its middle, from the vertices bound mostly to it, in the hand
 * bone's frame.
 */
function handShape(mesh: THREE.SkinnedMesh, hand: THREE.Bone | null): { palm: THREE.Vector3 | null; centre: THREE.Vector3 | null } {
  const none = { palm: null, centre: null };
  if (!hand) return none;
  const idx = mesh.skeleton.bones.indexOf(hand);
  if (idx < 0) return none;
  const inv = mesh.skeleton.boneInverses[idx]!;
  const g = mesh.geometry, pos = g.getAttribute('position'), sk = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) {
    let w = 0;
    for (let j = 0; j < 4; j++) if (sk.getComponent(i, j) === idx) w += sw.getComponent(i, j);
    if (w < 0.5) continue;
    pts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix).applyMatrix4(inv));
  }
  if (pts.length < 4) return none;
  const centre = new THREE.Vector3();
  for (const p of pts) centre.add(p);
  centre.divideScalar(pts.length);
  return { palm: thinAxis(pts), centre };
}

/**
 * The hands in skin colour: a front-projected texture paints whatever was in front of a hand at rest (a
 * pocket, a hip) onto it, so hand-bound textured vertices take the skin's flat colour instead.
 */
function skinHands(mesh: THREE.SkinnedMesh, hands: Array<THREE.Bone | undefined>, skin: THREE.Color | null): void {
  if (!skin) return;
  const ids = hands.filter((h): h is THREE.Bone => !!h).map((h) => mesh.skeleton.bones.indexOf(h)).filter((i) => i >= 0);
  const g = mesh.geometry, sk = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
  const uv = g.getAttribute('uv') as THREE.BufferAttribute, col = g.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    if (uv.getX(i) < FLAT_UV / 2) continue;      // already a flat colour (a bracelet, a sleeve)
    let w = 0;
    for (let j = 0; j < 4; j++) if (ids.includes(sk.getComponent(i, j))) w += sw.getComponent(i, j);
    if (w < 0.5) continue;
    uv.setXY(i, FLAT_UV, FLAT_UV);
    col.setXYZ(i, skin.r, skin.g, skin.b);
  }
  uv.needsUpdate = true; col.needsUpdate = true;
}

/** The texture's pixels (once, small), or null where there is no canvas (tests). */
function texturePixels(map: THREE.Texture | null, size = 256): { data: Uint8ClampedArray; w: number; h: number } | null {
  const img = map?.image as CanvasImageSource & { width?: number; height?: number } | undefined;
  if (!img || typeof document === 'undefined' || !img.width || !img.height) return null;
  try {
    const c = document.createElement('canvas');
    const w = size, h = Math.max(1, Math.round((size * img.height) / img.width));
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(img, 0, 0, w, h);
    return { data: g.getImageData(0, 0, w, h).data, w, h };
  } catch {
    return null;
  }
}

/**
 * The back of a front-projected texture shows the front again (a baby's white T-shirt down the middle of
 * his denim jacket's back). The torso's back-facing textured vertices take the colour seen at the body's
 * side at that height instead (the jacket, the shirt), blended in as the surface turns away.
 */
export function repaintBack(mesh: THREE.SkinnedMesh, torso: Array<THREE.Bone | undefined>, paint: THREE.Color | null = null): void {
  const mat = mesh.material as THREE.MeshStandardMaterial;
  const px = texturePixels(mat.map);
  const ids = new Set(torso.filter((b): b is THREE.Bone => !!b).map((b) => mesh.skeleton.bones.indexOf(b)));
  const g = mesh.geometry, pos = g.getAttribute('position'), nor = g.getAttribute('normal'), uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const sk = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
  const col = g.getAttribute('color') as THREE.BufferAttribute, mix = g.getAttribute('backMix') as THREE.BufferAttribute;
  const torsoW = (i: number): number => { let w = 0; for (let j = 0; j < 4; j++) if (ids.has(sk.getComponent(i, j))) w += sw.getComponent(i, j); return w; };
  // per 2 cm row: the left- and right-most front-facing textured torso vertices (their uv)
  const BIN = 0.02;
  const rows = new Map<number, { minX: number; maxX: number; uMin: number; vMin: number; uMax: number; vMax: number; cu: number; cv: number }>();
  for (let i = 0; i < pos.count; i++) {
    if (uv.getX(i) < FLAT_UV / 2 || nor.getZ(i) < 0.2 || torsoW(i) < 0.6) continue;
    const y = Math.round(pos.getY(i) / BIN), x = pos.getX(i);
    let r = rows.get(y);
    if (!r) { r = { minX: x, maxX: x, uMin: uv.getX(i), vMin: uv.getY(i), uMax: uv.getX(i), vMax: uv.getY(i), cu: 0, cv: 0 }; rows.set(y, r); }
    if (x < r.minX) { r.minX = x; r.uMin = uv.getX(i); r.vMin = uv.getY(i); }
    if (x > r.maxX) { r.maxX = x; r.uMax = uv.getX(i); r.vMax = uv.getY(i); }
  }
  const sample = (u: number, v: number, out: THREE.Color): THREE.Color => {
    let r = 0, gg = 0, b = 0, n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const x = Math.min(px!.w - 1, Math.max(0, Math.round(u * (px!.w - 1)) + dx));
      const y = Math.min(px!.h - 1, Math.max(0, Math.round(v * (px!.h - 1)) + dy));
      const o = (y * px!.w + x) * 4;
      r += px!.data[o]!; gg += px!.data[o + 1]!; b += px!.data[o + 2]!; n++;
    }
    return out.setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace);
  };
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const flat = uv.getX(i) < FLAT_UV / 2;
    if (flat && !paint) continue;
    if (!flat && !px && !paint) continue;
    const back = -nor.getZ(i);
    if (back < 0.05) continue;
    const w = torsoW(i);
    if (w < 0.5) continue;
    const k = Math.min(1, Math.max(0, (back - 0.05) / 0.35)) * Math.min(1, (w - 0.5) / 0.3);
    if (paint) {
      c.copy(paint);
    } else {
      const y = Math.round(pos.getY(i) / BIN);
      const r = rows.get(y) ?? rows.get(y - 1) ?? rows.get(y + 1);
      if (!r || !px) continue;
      const left = pos.getX(i) < (r.minX + r.maxX) / 2;
      // a little in from the edge: the side of the garment, not the outline
      const u0 = left ? r.uMin : r.uMax, v0 = left ? r.vMin : r.vMax;
      const uc = (r.uMin + r.uMax) / 2, vc = (r.vMin + r.vMax) / 2;
      sample(u0 + (uc - u0) * 0.12, v0 + (vc - v0) * 0.12, c);
    }
    if (flat) {
      col.setXYZ(i, col.getX(i) + (c.r - col.getX(i)) * k, col.getY(i) + (c.g - col.getY(i)) * k, col.getZ(i) + (c.b - col.getZ(i)) * k);
    } else {
      mix.setX(i, k);
      col.setXYZ(i, 1 + (c.r - 1) * k, 1 + (c.g - 1) * k, 1 + (c.b - 1) * k);
    }
  }
  mix.needsUpdate = true; col.needsUpdate = true;
}

/** The skin's flat colour among a character's parts: the one nearest a warm skin tone. */
export function skinColor(colors: THREE.Color[]): THREE.Color | null {
  const ref = new THREE.Color('#e49b74');
  let best: THREE.Color | null = null, bestD = 0.02;
  for (const c of colors) {
    const d = (c.r - ref.r) ** 2 + (c.g - ref.g) ** 2 + (c.b - ref.b) ** 2;
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

/** Finds the bones and remembers the rest pose; null when the skeleton cannot be seated. */
export function rigFigure(armature: THREE.Object3D, mesh: THREE.SkinnedMesh, id: DriverId): Figure | null {
  const bones = matchBones(mesh.skeleton.bones);
  if (!canSeat(bones)) return null;
  const restQ = new Map<THREE.Bone, THREE.Quaternion>(), restP = new Map<THREE.Bone, THREE.Vector3>(), restAQ = new Map<THREE.Bone, THREE.Quaternion>();
  const restAP = new Map<THREE.Bone, THREE.Vector3>();
  armature.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(armature.matrixWorld).invert();
  for (const b of mesh.skeleton.bones) {
    restQ.set(b, b.quaternion.clone());
    restP.set(b, b.position.clone());
    const m = new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld);
    const q = new THREE.Quaternion(), pos = new THREE.Vector3(); m.decompose(pos, q, new THREE.Vector3());
    restAQ.set(b, q);
    restAP.set(b, pos);
  }
  const hipRest = new THREE.Vector3();
  const hips = bones.hips!;
  hips.updateWorldMatrix(true, false);
  hipRest.setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(inv, hips.matrixWorld));
  const armHinge = new THREE.Vector3(-1, 0, 0), kneeHinge = new THREE.Vector3(1, 0, 0);
  const legL = limb(bones.thighL, bones.shinL, bones.footL, 1, kneeHinge, restAQ)!;
  const legR = limb(bones.thighR, bones.shinR, bones.footR, -1, kneeHinge, restAQ)!;
  const keep = FITS[id].restArm;
  const armL = keep === 'L' ? null : limb(bones.upperArmL, bones.forearmL, bones.handL, 1, armHinge, restAQ);
  const armR = keep === 'R' ? null : limb(bones.upperArmR, bones.forearmR, bones.handR, -1, armHinge, restAQ);
  if (!FITS[id].round) {
    skinHands(mesh, [bones.handL, bones.handR], (mesh.userData.skin as THREE.Color | undefined) ?? null);
    const bp = FITS[id].backPaint;
    repaintBack(mesh, [bones.hips, bones.spine, bones.chest, bones.neck], bp ? new THREE.Color(bp) : null);
  }
  for (const a of [armL, armR]) {
    if (!a) continue;
    const h = handShape(mesh, a.end);
    a.palm = h.palm;
    a.handC = h.centre;
  }
  return { id, fit: FITS[id], armature, mesh, bones, armL, armR, legL, legR, restQ, restP, restAQ, restAP, hipRest };
}

// ---- posing --------------------------------------------------------------------------------------------

/** Armature-space orientation and position of each bone, written while posing (no allocation). */
export const poseAQ = new Map<THREE.Bone, THREE.Quaternion>();
export const poseAP = new Map<THREE.Bone, THREE.Vector3>();
function slotQ(b: THREE.Bone): THREE.Quaternion { let q = poseAQ.get(b); if (!q) { q = new THREE.Quaternion(); poseAQ.set(b, q); } return q; }
function slotP(b: THREE.Bone): THREE.Vector3 { let p = poseAP.get(b); if (!p) { p = new THREE.Vector3(); poseAP.set(b, p); } return p; }

const IDQ = new THREE.Quaternion();
const IDP = new THREE.Vector3();

/** Sets a bone from its wanted armature-space orientation (its parent already posed). */
export function place(f: Figure, b: THREE.Bone, wantA: THREE.Quaternion): void {
  const parent = b.parent as THREE.Bone;
  const pq = parent && poseAQ.has(parent) && (parent as THREE.Bone).isBone ? poseAQ.get(parent)! : IDQ;
  const pp = parent && poseAP.has(parent) && (parent as THREE.Bone).isBone ? poseAP.get(parent)! : IDP;
  b.quaternion.copy(qc.copy(pq).invert()).multiply(wantA);
  slotQ(b).copy(wantA);
  if (pq === IDQ) slotP(b).copy(b.position);
  else slotP(b).copy(f.restP.get(b)!).applyQuaternion(pq).add(pp);
}

/** A delta rotation (armature space) applied on top of a bone's rest orientation. */
export function placeDelta(f: Figure, b: THREE.Bone | undefined, delta: THREE.Quaternion): void {
  if (!b) return;
  place(f, b, qb.copy(delta).multiply(f.restAQ.get(b)!));
}

const dHips = new THREE.Quaternion(), dSpine = new THREE.Quaternion(), dChest = new THREE.Quaternion(), dNeck = new THREE.Quaternion(), dHead = new THREE.Quaternion();
const e = new THREE.Euler(0, 0, 0, 'YXZ');
const rot = (out: THREE.Quaternion, x: number, y: number, z: number): THREE.Quaternion => out.setFromEuler(e.set(x, y, z, 'YXZ'));

const tS = new THREE.Vector3(), tT = new THREE.Vector3(), tE = new THREE.Vector3(), tW = new THREE.Vector3(), tPole = new THREE.Vector3();
const tU = new THREE.Vector3(), tF = new THREE.Vector3(), tN = new THREE.Vector3(), tH = new THREE.Vector3();
const qU = new THREE.Quaternion(), qF = new THREE.Quaternion(), qT = new THREE.Quaternion();

/**
 * Poses a two-bone limb so its end reaches `target` (armature space), bending towards `pole`; the end
 * bone (hand, foot) keeps its rest turn against the middle one, then turns `endAim` (if given) to point along.
 */
export function poseLimb(f: Figure, lb: Limb, target: THREE.Vector3, pole: THREE.Vector3, endAim: THREE.Vector3 | null, parentDelta: THREE.Quaternion,
  palmTo: THREE.Vector3 | null = null, palmK = 1): void {
  const root = lb.root;
  // the root joint, from its posed parent
  const parent = root.parent as THREE.Bone;
  const pq = poseAQ.get(parent) ?? IDQ, pp = poseAP.get(parent) ?? IDP;
  tS.copy(f.restP.get(root)!).applyQuaternion(pq).add(pp);
  solveTwoBone(tS, target, lb.l1, lb.l2, pole, tE, tW);
  tU.subVectors(tE, tS).normalize();
  tF.subVectors(tW, tE).normalize();
  // swing the root bone from where its parent carries it onto the new direction...
  qT.copy(parentDelta).multiply(f.restAQ.get(root)!);
  va.copy(Y).applyQuaternion(qT);
  qU.setFromUnitVectors(va, tU).multiply(qT);
  // ...and twist it round that direction so the joint's hinge lies across the bend
  tN.crossVectors(tU, tF);
  if (tN.lengthSq() > 1e-6) {
    tN.normalize();
    tH.copy(lb.hinge).applyQuaternion(qU);
    tH.addScaledVector(tU, -tH.dot(tU));
    if (tH.lengthSq() > 1e-8) {
      tH.normalize();
      const ang = Math.atan2(vb.crossVectors(tH, tN).dot(tU), tH.dot(tN));
      qU.premultiply(qa.setFromAxisAngle(tU, ang));
    }
  }
  place(f, root, qU);
  // the middle bone: its rest turn against the root, then bent round the hinge onto the end
  qF.copy(qU).multiply(f.restQ.get(lb.mid)!);
  va.copy(Y).applyQuaternion(qF);
  qF.premultiply(qa.setFromUnitVectors(va, tF));
  place(f, lb.mid, qF);
  if (lb.end) {
    qT.copy(qF).multiply(f.restQ.get(lb.end)!);
    if (endAim) {
      // the hand's middle (not the bone's axis: a fist sits off it) turns towards the aim
      va.copy(lb.handC && lb.handC.lengthSq() > 1e-8 ? lb.handC : Y).applyQuaternion(qT).normalize();
      qT.premultiply(qa.setFromUnitVectors(va, endAim));
    }
    if (palmTo && lb.palm && palmK > 0) {
      // turn the hand round its own length so its flat faces palmTo (either face: the smaller turn)
      va.copy(lb.handC && lb.handC.lengthSq() > 1e-8 ? lb.handC : Y).applyQuaternion(qT).normalize();
      vb.copy(lb.palm).applyQuaternion(qT).addScaledVector(va, -vb.dot(va));
      tH.copy(palmTo).addScaledVector(va, -palmTo.dot(va));
      if (vb.lengthSq() > 1e-8 && tH.lengthSq() > 1e-8) {
        vb.normalize(); tH.normalize();
        let ang = Math.atan2(vc.crossVectors(vb, tH).dot(va), vb.dot(tH));
        if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
        qT.premultiply(qa.setFromAxisAngle(va, ang * palmK));
      }
    }
    place(f, lb.end, qT);
  }
}

const gripA = new THREE.Vector3();
const footT = new THREE.Vector3();
const handT = new THREE.Vector3();
const wheelC = new THREE.Vector3(), wheelAx = new THREE.Vector3(), toHub = new THREE.Vector3();
const invArm = new THREE.Matrix4();
const aim = new THREE.Vector3();

/** Where the feet go: forward of the hip joint, a little down and out (armature space). */
function footTarget(f: Figure, lb: Limb, hip: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const reach = (lb.l1 + lb.l2) * 0.9;
  out.set(lb.side * 0.16, -0.42, 1).normalize();
  return out.multiplyScalar(reach).add(hip);
}

/**
 * Sits the figure in its kart and poses it for this frame. `gripL`/`gripR` are where the hands hold the
 * wheel (objects on the steering wheel; null: the hands rest forward).
 */
export function poseFigure(f: Figure, p: FigurePose, gripL: THREE.Object3D | null, gripR: THREE.Object3D | null): void {
  const fit = f.fit;
  const cheer = Math.min(1, Math.max(0, p.cheer || 0));
  const lean = Math.max(-1, Math.min(1, p.lean ?? 0));
  const flail = Math.min(1, Math.max(0, p.flail ?? 0));
  const glance = Math.min(1, Math.max(0, p.glance ?? 0)) * (1 - cheer);
  const waving = Math.min(1, Math.max(0, p.wave ?? 0)) * (1 - cheer);
  const bump = (p.bump ?? 0) / Math.max(1e-3, fit.scale);
  const bounce = cheer * Math.abs(Math.sin(p.t * 7)) * 0.05;

  // hips: on the seat; a roll into the bend, a jolt on the bumps, a bounce in the cheer
  const hips = f.bones.hips!;
  rot(dHips, 0, 0, -lean * 0.06);
  hips.position.copy(f.restP.get(hips)!);
  hips.position.y += bump + bounce;
  place(f, hips, qb.copy(dHips).multiply(f.restAQ.get(hips)!));
  // the back reclines against the seat and leans into the bend; the head stays up and looks
  const rc = fit.recline * (1 - cheer * 0.6);
  rot(dSpine, -rc * 0.6, glance * 0.15, -lean * 0.1);
  dSpine.premultiply(dHips);
  placeDelta(f, f.bones.spine, dSpine);
  rot(dChest, -rc * 0.4 + cheer * 0.05, glance * 0.25, -lean * 0.1 + Math.sin(p.t * 3.1) * 0.02 * cheer);
  dChest.premultiply(dSpine);
  placeDelta(f, f.bones.chest, dChest);
  rot(dNeck, rc * 0.5, glance * 0.4, lean * 0.04);
  dNeck.premultiply(dChest);
  placeDelta(f, f.bones.neck, dNeck);
  const nod = -0.1 * cheer + Math.sin(p.t * 9) * 0.05 * cheer;
  rot(dHead, rc * 0.5 + nod + flail * Math.sin(p.t * 13) * 0.15, (p.look * (1 - cheer) + glance * 1.1) * 0.8, lean * 0.05 + Math.sin(p.t * 6) * 0.1 * cheer);
  dHead.premultiply(dNeck);
  placeDelta(f, f.bones.head, dHead);
  if (f.bones.head) f.bones.head.scale.setScalar(fit.headScale);

  // legs to the pedals, knees up a little
  for (const lb of [f.legL, f.legR]) {
    const hp = tT.copy(f.restP.get(lb.root)!).applyQuaternion(poseAQ.get(hips)!).add(poseAP.get(hips)!);
    footTarget(f, lb, hp, footT);
    tPole.set(lb.side * 0.25, 1, 0.4);
    poseLimb(f, lb, footT, tPole, null, dHips);
  }

  // arms: onto the grips (two-bone IK), up for the cheer, flailing when hit
  f.armature.updateWorldMatrix(true, false);
  invArm.copy(f.armature.matrixWorld).invert();
  const chestQ = f.bones.chest ? dChest : (f.bones.spine ? dSpine : dHips);
  for (const lb of [f.armL, f.armR]) {
    if (!lb) continue;
    const grip = lb.side === 1 ? gripL : gripR;
    const parent = lb.root.parent as THREE.Bone;
    const pq = poseAQ.get(parent) ?? IDQ, pp = poseAP.get(parent) ?? IDP;
    const sh = vc.copy(f.restP.get(lb.root)!).applyQuaternion(pq).add(pp);
    let palmTo: THREE.Vector3 | null = null;
    if (grip) {
      grip.updateWorldMatrix(true, false);
      gripA.setFromMatrixPosition(grip.matrixWorld).applyMatrix4(invArm);
      // the wheel's centre and its axis, armature space: the palm faces the hub, the fingers wrap forward
      const wheel = grip.parent!;
      wheelC.setFromMatrixPosition(wheel.matrixWorld).applyMatrix4(invArm);
      wheelAx.setFromMatrixColumn(wheel.matrixWorld, 2).transformDirection(invArm);
      toHub.subVectors(wheelC, gripA).normalize();
      palmTo = toHub;
    } else {
      gripA.set(lb.side * 0.12, -0.1, 0.35).multiplyScalar(lb.l1 + lb.l2).add(sh);
    }
    // the wrist a little short of the grip, the hand over the rim
    aim.subVectors(gripA, sh).normalize();
    if (grip) aim.multiplyScalar(0.7).addScaledVector(wheelAx, 0.35).addScaledVector(toHub, 0.35).normalize();
    handT.copy(gripA).addScaledVector(aim, -(lb.handC ? lb.handC.length() : lb.l3 * 0.6));
    // both arms up in the cheer; the left one alone in a wave (or the right one, when the left is at rest)
    const up = Math.max(cheer, lb.side === 1 || !f.armL ? waving : 0);
    if (up > 0 || flail > 0) {
      const reach = lb.l1 + lb.l2;
      const wave = Math.sin(p.t * 10 + lb.side) * (0.12 + 0.12 * waving);
      // (dad's model rests with its upper arms down: raised high they tear his sleeves, so his fists
      // pump at head height with the elbows low, as in src/family/standing.ts)
      if (f.id === 'coroa') va.set(lb.side * 0.3, 0.36 + wave * 0.6, 0.5).multiplyScalar(reach).add(sh);
      else va.set(lb.side * (0.32 + wave), 0.92, 0.12).multiplyScalar(reach).add(sh);
      handT.lerp(va, up);
      if (flail > 0) {
        // flung out to the sides and waved about, never both the same way (not a cheer)
        vb.set(lb.side * (0.75 + 0.2 * Math.sin(p.t * 17 + lb.side)), 0.05 + 0.45 * Math.sin(p.t * 19 + 2.3 * lb.side), 0.25 + 0.2 * Math.sin(p.t * 13 + lb.side)).multiplyScalar(reach).add(sh);
        handT.lerp(vb, flail * (1 - cheer));
      }
      aim.subVectors(handT, sh).normalize();
      if (f.id === 'coroa') aim.lerp(va.set(-lb.side * 0.1, 1, 0.1), up).normalize();
    }
    const palmK = 1 - Math.max(up, flail);
    tPole.set(lb.side * 0.8, -1, -0.35).lerp(f.id === 'coroa' ? va.set(lb.side * 0.4, -1, 0.1) : va.set(lb.side, 0, -0.6), up);
    poseLimb(f, lb, handT, tPole, aim, chestQ, palmTo, palmK);
  }
}

/**
 * Where the steering wheel's centre suits this figure (kart coordinates, in the seat's space): ahead of
 * and below the shoulders, at a comfortable reach (the arms a little bent). Used to tune FITS[id].wheel.
 */
export function idealWheel(f: Figure, holder: THREE.Object3D, reachK = 0.96, slope = 0.85): THREE.Vector3 {
  poseFigure(f, { steer: 0, look: 0, cheer: 0, t: 0 }, null, null);
  const sL = f.armL ? slotP(f.armL.root) : null, sR = f.armR ? slotP(f.armR.root) : null;
  const mid = new THREE.Vector3();
  if (sL && sR) mid.addVectors(sL, sR).multiplyScalar(0.5); else mid.copy(f.hipRest).add(new THREE.Vector3(0, 0.3, 0));
  const reach = f.armL ? f.armL.l1 + f.armL.l2 + f.armL.l3 * 0.4 : 0.4;
  holder.updateMatrixWorld(true);
  // from the shoulders, forward and down: the grips sit a little apart and above the centre
  const toK = new THREE.Matrix4().copy(holder.matrixWorld).invert().multiply(f.armature.matrixWorld);
  const k = f.fit.scale;
  const half = Math.min(0.9 * reach * k, KART.wheel.r * Math.sin(0.95)) ;
  const d = Math.sqrt(Math.max(0, (reachK * reach * k) ** 2 - half * half));
  const dir = new THREE.Vector3(0, -slope, 1).normalize();
  const c = mid.clone().applyMatrix4(toK).addScaledVector(dir, d);
  c.y -= KART.wheel.r * Math.cos(0.95) * 0.8;
  return c;
}

// ---- seating -------------------------------------------------------------------------------------------

/**
 * Seats a figure in kart coordinates: scaled by its fit, the pelvis on the seat pan, centred across, the
 * hips at the fit's place along the kart. Poses it once (hands forward) to measure the pelvis.
 */
export function seatFigure(f: Figure, holder: THREE.Object3D): void {
  const k = f.fit.scale;
  const a = f.armature;
  a.scale.setScalar(k);
  a.position.set(0, 0, 0);
  a.quaternion.identity();
  poseFigure(f, { steer: 0, look: 0, cheer: 0, t: 0 }, null, null);
  a.updateMatrixWorld(true);
  // the lowest point of the pelvis and thighs (skinned), armature space
  const m = f.mesh, sk = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight');
  const bones = m.skeleton.bones;
  const seatBones = new Set<number>([f.bones.hips, f.bones.thighL, f.bones.thighR].map((b) => bones.indexOf(b!)));
  let minY = Infinity;
  const v = new THREE.Vector3();
  const n = m.geometry.getAttribute('position').count;
  for (let i = 0; i < n; i += 2) {
    let w = 0;
    for (let j = 0; j < 4; j++) if (seatBones.has(sk.getComponent(i, j))) w += sw.getComponent(i, j);
    if (w < 0.6) continue;
    m.getVertexPosition(i, v);
    if (v.y < minY) minY = v.y;
  }
  const hip = f.hipRest;
  if (!Number.isFinite(minY)) minY = hip.y - 0.08;
  a.position.set(-hip.x * k, KART.seat.y + 0.06 - minY * k, f.fit.hipZ - hip.z * k);
  holder.add(a);
  a.updateMatrixWorld(true);
  m.computeBoundingSphere();
  if (m.boundingSphere) m.boundingSphere.radius *= 1.4;
}
