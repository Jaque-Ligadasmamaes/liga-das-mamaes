import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../drag/textures';
import { BED_Y, FLOOR_Y, RAIL_H, STEP, TRACK_HALF, type Frame, type Track } from './track';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  BLOCK_COLORS, DECK_PIECE, RAIL_YELLOW, TRACK_TEAL, TRIM_MAGENTA, ballTexture, blockMaps, boosterTexture, cardboardMaps, chequerTexture,
  curtainMaps, deckMaps, floorMaps, furMaps, paintMaps, paperMaps, quiltMaps, rugMaps, softShadowTexture, stripeTexture, sunPatchTexture,
  wallMaps, weaveMaps, windowViewTexture, woodMaps, type SurfaceMaps,
} from './textures';

/**
 * The giant bedroom round the toy track, built to read like a macro photograph of a real room: oak
 * floor, braided rug, painted wood, cotton, plush, paper, glossy moulded plastic, cardboard, the sun
 * coming in low through the window. Static things are merged per material (vertex colours times a
 * tiling texture, box-projected), the blocks are one instanced mesh, the contact shadows one mesh:
 * the whole room is a couple of dozen draw calls. Every mesh owns its geometry, material and
 * textures, so disposing the tree frees all. Sizes: 1 unit is about 2 cm (the car is a 1:50 toy).
 */

export const ROOM = { x0: -100, x1: 128, z0: -178, z1: 48, h: 140 };
export const BED = { x0: -86, x1: -34, z0: -152, z1: -42 };
export const TABLE = { r: 24, top: 30 };
const RAIL_T = 0.38;         // rail thickness
const DECK_D = 0.5;          // deck depth below its surface
export const BLOCK = 2.4;    // a wooden block's edge

type Paint = string | THREE.Color;

/**
 * Collects geometries painted with a vertex colour, merged into one mesh at the end. With `proj`
 * (units per texture tile) the UVs are box-projected from world space per triangle, so a tiling
 * material (wood grain, weave, paper) keeps its scale on every piece whatever its size.
 */
class Bucket {
  readonly geos: THREE.BufferGeometry[] = [];
  add(geo: THREE.BufferGeometry, color: Paint | null, m?: THREE.Matrix4, proj = 0): void {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    if (m) g.applyMatrix4(m);
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (proj !== 0) boxProject(g, Math.abs(proj), proj < 0);
    if (color !== null) {
      const c = new THREE.Color(color);
      const n = g.getAttribute('position').count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
    }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    g = g as THREE.BufferGeometry;
    this.geos.push(g);
  }
  mesh(name: string, mat: THREE.Material): THREE.Mesh | null {
    if (this.geos.length === 0) { mat.dispose(); return null; }
    const merged = mergeGeometries(this.geos, false);
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

/**
 * Box projection of a non-indexed geometry's UVs: each triangle takes the two world axes across its
 * face normal's main axis, divided by `tile`. Grain runs along x on tops, along the horizontal on sides.
 */
export function boxProject(g: THREE.BufferGeometry, tile: number, swap = false): void {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i + 2 < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    c.sub(b); b.sub(a); b.cross(c);
    const ax = Math.abs(b.x), ay = Math.abs(b.y), az = Math.abs(b.z);
    for (let k = 0; k < 3; k++) {
      const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k);
      let u: number, v: number;
      if (ay >= ax && ay >= az) { u = x; v = z; } else if (ax >= az) { u = z; v = y; } else { u = x; v = y; }
      if (swap) uv.setXY(i + k, v / tile, u / tile); else uv.setXY(i + k, u / tile, v / tile);
    }
  }
  uv.needsUpdate = true;
}

export const M = (x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
export const box = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d);
export const rbox = (w: number, h: number, d: number, r = 0.3): THREE.BufferGeometry => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
export const cyl = (rt: number, rb: number, h: number, seg = 16): THREE.BufferGeometry => new THREE.CylinderGeometry(rt, rb, h, seg);
export const ball = (r: number, w = 16, h = 12): THREE.BufferGeometry => new THREE.SphereGeometry(r, w, h);

/**
 * A matrix on the track frame at its position: x to the left, y up, z forward. (The frame's `right`
 * makes a left-handed basis with up and forward: used as x it would mirror every mesh inside out.)
 */
function frameMatrix(f: Frame, lift = 0): THREE.Matrix4 {
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(-f.right.x, -f.right.y, -f.right.z), new THREE.Vector3(f.up.x, f.up.y, f.up.z), new THREE.Vector3(f.fwd.x, f.fwd.y, f.fwd.z));
  m.setPosition(f.pos.x + f.up.x * lift, f.pos.y + f.up.y * lift, f.pos.z + f.up.z * lift);
  return m;
}

/** True where the track is drawn (the gaps are open air). */
const drawn = (track: Track, s: number): boolean => track.kindAt(s) !== 'gap';
/** Over the bed's mattress (the track lies on the quilt there). */
const overBed = (x: number, z: number): boolean => x > BED.x0 && x < BED.x1 && z > BED.z0 && z < BED.z1;

/** The round rug: centre, radius and pile height (thin, so the floor track rests on it). */
export const RUG = { x: -4, z: -30, r: 64, h: 0.08 };
export const onRug = (x: number, z: number): boolean => Math.hypot(x - RUG.x, z - RUG.z) < RUG.r;

/**
 * Where the late-afternoon sun comes from: the direction its light travels (down, into the room from
 * the window on the back wall, a little from the left). About 38 degrees high, so shadows are long.
 */
export const SUN_DIR = new THREE.Vector3(0.28, -1, 1.25).normalize();
/** The window on the back wall: centre x, centre y, width, height. */
export const WINDOW = { x: 52, y: 78, w: 64, h: 54 };

/** Where a point lit through the window lands on the floor, following the sun (y = 0). */
export function sunOnFloor(x: number, y: number, z: number): { x: number; z: number } {
  const t = y / -SUN_DIR.y;
  return { x: x + SUN_DIR.x * t, z: z + SUN_DIR.z * t };
}

// ---- materials ------------------------------------------------------------------------------------

/** The buckets static geometry goes into, one merged mesh (one draw call) each. */
export interface Kit {
  paint: Bucket; wood: Bucket; fabric: Bucket; plush: Bucket; paper: Bucket; plastic: Bucket; matte: Bucket;
  shadows: Decals; top: boolean;
}
/** Box-projection tile sizes (units per texture repeat). */
export const TILE = { paint: 24, wood: 18, fabric: 5, plush: 3, paper: 1.2 };

export function withMaps<T extends THREE.MeshStandardMaterial>(m: T, maps: SurfaceMaps, normal = 1): T {
  m.map = maps.map;
  if (maps.normalMap) { m.normalMap = maps.normalMap; m.normalScale.set(normal, normal); }
  if (maps.roughnessMap) m.roughnessMap = maps.roughnessMap;
  return m;
}

/** Glossy injection-moulded plastic: a clear coat on the top tier, plain gloss on lite. */
export function plasticMaterial(top: boolean, extra: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshStandardMaterial {
  return top
    ? new THREE.MeshPhysicalMaterial({ roughness: 0.32, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.12, ...extra })
    : new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0, ...(extra as THREE.MeshStandardMaterialParameters) });
}

export function fabricMaterial(top: boolean, maps: SurfaceMaps, normal: number, roughness = 0.95): THREE.MeshStandardMaterial {
  const m = top
    ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness, sheen: 0.7, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffffff') })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness });
  return withMaps(m, maps, normal);
}

// ---- contact shadows ------------------------------------------------------------------------------

/**
 * Soft dark footprints where things meet the floor (an ambient-occlusion feel, and on lite the only
 * shadows): rounded quads and ribbons, all one mesh, alpha per vertex.
 */
export class Decals {
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  /** A soft quad w x d centred at (x, z), turned by `yaw`. Lifted over the rug where it lies on it. */
  quad(x: number, z: number, w: number, d: number, yaw: number, alpha: number, y?: number): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), base = this.pos.length / 3;
    const yy = y ?? (onRug(x, z) ? RUG.h + 0.03 : 0.03);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      const lx = (u - 0.5) * w, lz = (v - 0.5) * d;
      this.pos.push(x + lx * c + lz * s, yy, z - lx * s + lz * c);
      this.uv.push(u, v);
      this.col.push(0, 0, 0, alpha);
    }
    this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  /** A soft strip along a path of points, `half` wide each side (the profile across comes from the texture). */
  ribbon(pts: Array<{ x: number; y: number; z: number; rx: number; rz: number }>, half: number, alpha: number): void {
    let prev = -1;
    for (const p of pts) {
      const base = this.pos.length / 3;
      this.pos.push(p.x - p.rx * half, p.y, p.z - p.rz * half, p.x + p.rx * half, p.y, p.z + p.rz * half);
      this.uv.push(0, 0.5, 1, 0.5);
      this.col.push(0, 0, 0, alpha, 0, 0, 0, alpha);
      if (prev >= 0) this.idx.push(prev, base, prev + 1, prev + 1, base, base + 1);
      prev = base;
    }
  }
  breakRibbon(): void { /* the next ribbon call starts a new strip */ }
  mesh(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      map: softShadowTexture(), vertexColors: true, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    m.name = 'contactShadows';
    m.renderOrder = 1;
    m.matrixAutoUpdate = false;
    return m;
  }
}

// ---- the track --------------------------------------------------------------------------------------

/** The deck surface (textured), and the rails, sides and underside (plastic colours). */
export function buildTrack(track: Track, anisotropy: number, plastic: Bucket, top = false): THREE.Mesh {
  const { P, U, R, count } = track.samples();
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  // side profile, as (lateral, height) segments with a colour each
  const H = TRACK_HALF, T = RAIL_T, D = DECK_D;
  const prof: Array<[number, number, number, number, string]> = [
    [H, 0, H, RAIL_H, RAIL_YELLOW], [H, RAIL_H, H + T, RAIL_H, '#ff8a3a'], [H + T, RAIL_H, H + T, -D, RAIL_YELLOW],
    [H + T, -D, -H - T, -D, '#c94e08'],
    [-H - T, -D, -H - T, RAIL_H, RAIL_YELLOW], [-H - T, RAIL_H, -H, RAIL_H, '#ff8a3a'], [-H, RAIL_H, -H, 0, RAIL_YELLOW],
  ];
  const side: number[][] = prof.map(() => []);
  const stride = 2; // every other sample: plenty smooth, half the triangles
  let run = -1;     // first vertex row of the current drawn run
  for (let i = 0; i < count; i += stride) {
    const s = i * STEP;
    if (!drawn(track, s) && !drawn(track, s - STEP * stride)) { run = -1; continue; }
    const px = P[i * 3]!, py = P[i * 3 + 1]!, pz = P[i * 3 + 2]!;
    const ux = U[i * 3]!, uy = U[i * 3 + 1]!, uz = U[i * 3 + 2]!;
    const rx = R[i * 3]!, ry = R[i * 3 + 1]!, rz = R[i * 3 + 2]!;
    const row = pos.length / 3;
    for (const lat of [-H, H]) pos.push(px + rx * lat, py + ry * lat, pz + rz * lat);
    uv.push(0, s / DECK_PIECE, 1, s / DECK_PIECE);
    prof.forEach(([a0, h0, a1, h1], k) => {
      side[k]!.push(px + rx * a0 + ux * h0, py + ry * a0 + uy * h0, pz + rz * a0 + uz * h0, px + rx * a1 + ux * h1, py + ry * a1 + uy * h1, pz + rz * a1 + uz * h1);
    });
    // wound so the faces look out of the profile (the deck up): right x forward points down here
    if (run >= 0) idx.push(row - 2, row - 1, row, row - 1, row + 1, row);
    run = row;
    if (!drawn(track, s + STEP * stride)) { run = -1; }
  }
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  deckGeo.setIndex(idx);
  deckGeo.computeVertexNormals();
  // the sides share the deck's row structure (same rows, same breaks)
  prof.forEach(([, , , , col], k) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(side[k]!, 3));
    g.setIndex(idx.map(v => v));
    g.computeVertexNormals();
    plastic.add(g, col);
  });
  const deckMat = withMaps(plasticMaterial(top, { roughness: 1 }), deckMaps(anisotropy), 0.6);
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.name = 'trackDeck';
  deck.matrixAutoUpdate = false;

  // blue connectors joining the pieces, at every piece's end: a cradle under the deck hugging the rails
  const clip = (s: number, len = 1.1): void => {
    const f = track.frame(s);
    const m = frameMatrix(f);
    plastic.add(rbox(2 * (H + T) + 0.5, 0.34, len, 0.1), TRIM_MAGENTA, m.clone().multiply(M(0, -D - 0.17, 0)));
    for (const side of [-1, 1]) plastic.add(rbox(0.24, RAIL_H + D + 0.3, len, 0.08), TRIM_MAGENTA, m.clone().multiply(M(side * (H + T + 0.12), (RAIL_H - D) / 2 - 0.03, 0)));
  };
  for (let s = DECK_PIECE; s < track.length - 2; s += DECK_PIECE) if (drawn(track, s) && drawn(track, s - 1) && drawn(track, s + 1)) clip(s);
  for (const j of track.jumps) {
    clip(j.lipS - 0.55); clip(j.landS + 0.55);
    // close the cut ends of the deck with a blue cap
    for (const [s, d] of [[j.lipS, -0.1], [j.landS, 0.1]] as const) {
      plastic.add(rbox(2 * (H + T) + 0.4, D + 0.3, 0.25, 0.08), TRIM_MAGENTA, frameMatrix(track.frame(s + d)).multiply(M(0, -D / 2 - 0.15, 0)));
    }
  }
  return deck;
}

/** Posts from the floor (or the quilt) up to the deck wherever the track is off the ground. */
function buildSupports(track: Track, kit: Kit): void {
  const supportAt = (s: number): void => {
    const f = track.frame(s);
    const under = f.pos.y - DECK_D - 0.05;
    const bed = overBed(f.pos.x, f.pos.z);
    const base = bed ? BED_Y + 0.3 : onRug(f.pos.x, f.pos.z) ? RUG.h : 0;
    const h = under - base;
    if (h < 0.8) return;
    // an orange post on a blue foot, a blue cradle under the deck
    kit.plastic.add(cyl(0.42, 0.5, h, 12), RAIL_YELLOW, M(f.pos.x, base + h / 2, f.pos.z));
    kit.plastic.add(cyl(1.45, 1.65, 0.42, 20), TRIM_MAGENTA, M(f.pos.x, base + 0.21, f.pos.z));
    kit.plastic.add(rbox(2 * TRACK_HALF + 0.6, 0.4, 1.0, 0.12), TRIM_MAGENTA, M(f.pos.x, under - 0.15, f.pos.z, Math.atan2(f.fwd.x, f.fwd.z)));
    if (!bed) kit.shadows.quad(f.pos.x, f.pos.z, 4.6, 4.6, 0, 0.45);
  };
  for (const sec of track.sections) {
    if (sec.kind === 'gap' || sec.kind === 'loop') continue;
    for (let s = sec.s0 + 2; s < sec.s1; s += 6.5) supportAt(s);
  }
  // the loop stands on a wide blue base
  const a = track.frame(track.loop.s0 + 1), c = track.loopCenter;
  const yaw = Math.atan2(a.fwd.x, a.fwd.z);
  kit.plastic.add(rbox(14, 0.5, 18, 0.2), TRIM_MAGENTA, M(c.x, RUG.h + 0.25, c.z, yaw));
  kit.shadows.quad(c.x, c.z, 17, 21, yaw, 0.55);
  // and the track's own footprint wherever it lies on the floor
  const pts: Array<{ x: number; y: number; z: number; rx: number; rz: number }> = [];
  const flush = (): void => { if (pts.length > 1) kit.shadows.ribbon(pts, TRACK_HALF + RAIL_T + 1.6, 0.55); pts.length = 0; };
  for (let s = 0; s < track.length; s += 1.5) {
    const f = track.frame(s);
    if (!drawn(track, s) || f.pos.y > 1.2 || (s > track.loop.s0 && s < track.loop.s1)) { flush(); continue; }
    const rl = Math.hypot(f.right.x, f.right.z) || 1;
    pts.push({ x: f.pos.x, y: onRug(f.pos.x, f.pos.z) ? RUG.h + 0.02 : 0.02, z: f.pos.z, rx: f.right.x / rl, rz: f.right.z / rl });
  }
  flush();
}

/** Booster pads on the deck: printed chevron stickers, drawn bright (a shared material the scene can pulse). */
export function buildBoosters(track: Track): THREE.Mesh {
  const geos: THREE.BufferGeometry[] = [];
  for (const b of track.boosters) {
    const g = new THREE.PlaneGeometry(2 * TRACK_HALF - 0.6, 6).rotateX(-Math.PI / 2).rotateY(Math.PI);
    g.applyMatrix4(frameMatrix(track.frame(b - 1), 0.04));
    geos.push(g);
  }
  const mesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ map: boosterTexture(), polygonOffset: true, polygonOffsetFactor: -2 }));
  for (const g of geos) g.dispose();
  mesh.name = 'boosters';
  mesh.matrixAutoUpdate = false;
  return mesh;
}

// ---- the room ---------------------------------------------------------------------------------------

export function buildRoomShell(anisotropy: number, kit: Kit): THREE.Object3D[] {
  const { x0, x1, z0, z1, h } = ROOM;
  const floorMaps0 = floorMaps(anisotropy, kit.top ? 1024 : 512);
  for (const t of [floorMaps0.map, floorMaps0.normalMap, floorMaps0.roughnessMap]) t?.repeat.set((x1 - x0) / 60, (z1 - z0) / 60);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2),
    withMaps(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), floorMaps0, 0.7));
  floor.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
  floor.name = 'floor';
  // walls: one mesh, the wallpaper repeating every 70 units
  const wallGeos: THREE.BufferGeometry[] = [];
  const wall = (w: number, cx: number, cz: number, ry: number): void => {
    const g = new THREE.PlaneGeometry(w, h);
    const uvs = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) * (w / 70), uvs.getY(i) * (h / 70));
    g.applyMatrix4(M(cx, h / 2, cz, ry));
    wallGeos.push(g);
  };
  wall(x1 - x0, (x0 + x1) / 2, z0, 0);
  wall(x1 - x0, (x0 + x1) / 2, z1, Math.PI);
  wall(z1 - z0, x0, (z0 + z1) / 2, Math.PI / 2);
  wall(z1 - z0, x1, (z0 + z1) / 2, -Math.PI / 2);
  const walls = new THREE.Mesh(mergeGeometries(wallGeos), withMaps(new THREE.MeshStandardMaterial({ roughness: 0.88 }), wallMaps(), 0.5));
  for (const g of wallGeos) g.dispose();
  walls.name = 'walls';
  // skirting boards with a rounded bead on top, a soft dark line where the floor meets them; a ceiling
  const skirt = '#f7f3ec';
  for (const [w, cx, cz, ry, nx, nz] of [
    [x1 - x0, (x0 + x1) / 2, z0 + 0.6, 0, 0, 1], [x1 - x0, (x0 + x1) / 2, z1 - 0.6, 0, 0, -1],
    [z1 - z0, x0 + 0.6, (z0 + z1) / 2, Math.PI / 2, 1, 0], [z1 - z0, x1 - 0.6, (z0 + z1) / 2, Math.PI / 2, -1, 0],
  ] as const) {
    kit.paint.add(box(w, 5.4, 1.2), skirt, M(cx, 2.7, cz, ry), TILE.paint);
    kit.paint.add(cyl(0.55, 0.55, w, 10), skirt, M(cx + nx * 0.15, 5.4, cz + nz * 0.15, ry, 1, 1, 1, 0, Math.PI / 2), TILE.paint);
    kit.shadows.quad(cx + nx * 2.2, cz + nz * 2.2, w, 4.4, ry, 0.35);
  }
  // the rug: a braided disc, its edge rolling down to the floor
  const prof = [new THREE.Vector2(RUG.r, 0.005), new THREE.Vector2(RUG.r - 0.3, RUG.h * 0.75), new THREE.Vector2(RUG.r - 0.8, RUG.h), new THREE.Vector2(0, RUG.h)];
  const rugGeo = new THREE.LatheGeometry(prof, 96);
  const rp = rugGeo.getAttribute('position') as THREE.BufferAttribute, ruv = rugGeo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < rp.count; i++) ruv.setXY(i, 0.5 + rp.getX(i) / (2 * RUG.r), 0.5 - rp.getZ(i) / (2 * RUG.r));
  const rug = new THREE.Mesh(rugGeo, withMaps(new THREE.MeshStandardMaterial({ roughness: 1 }), rugMaps(kit.top ? 1024 : 512), 0.6));
  rug.position.set(RUG.x, 0, RUG.z);
  rug.name = 'rug';
  for (let a = 0; a < 24; a++) { // the rug's edge darkens the floor a touch
    const ang = (a / 24) * Math.PI * 2;
    kit.shadows.quad(RUG.x + Math.cos(ang) * (RUG.r + 0.4), RUG.z + Math.sin(ang) * (RUG.r + 0.4), 18, 3, Math.PI / 2 - ang, 0.3, 0.02);
  }
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#fbf7f0', roughness: 0.9 }));
  ceiling.position.set((x0 + x1) / 2, h, (z0 + z1) / 2);
  ceiling.name = 'ceiling';
  for (const o of [floor, walls, rug, ceiling]) { o.updateMatrix(); o.matrixAutoUpdate = false; }
  return [floor, walls, rug, ceiling];
}

/** A white panelled door, a wardrobe, a radiator under the window and a power socket: real-room cues. */
export function buildFittings(kit: Kit): void {
  const { x0, z0, z1 } = ROOM;
  const white = '#f4f0e8';
  // the door on the front wall
  const dx = 46, dw = 42, dh = 100, dz = z1 - 0.8;
  kit.paint.add(box(dw, dh, 1.6), white, M(dx, dh / 2, dz), TILE.paint);
  for (const [px, py] of [[-1, 0.72], [1, 0.72], [-1, 0.28], [1, 0.28]] as const) {
    kit.paint.add(rbox(dw * 0.36, dh * (py > 0.5 ? 0.38 : 0.36), 0.8, 0.3), '#efeae0', M(dx + px * dw * 0.22, dh * py, dz - 0.9), TILE.paint);
  }
  for (const s of [-1, 1]) kit.paint.add(box(3, dh + 3, 1.2), white, M(dx + s * (dw / 2 + 1.5), (dh + 3) / 2, z1 - 1.2), TILE.paint);
  kit.paint.add(box(dw + 6, 3, 1.2), white, M(dx, dh + 1.5, z1 - 1.2), TILE.paint);
  kit.plastic.add(ball(1.5, 16, 12), '#c8a24e', M(dx - dw / 2 + 5, 46, dz - 2.2));
  kit.plastic.add(cyl(1.4, 1.4, 0.6, 16), '#c8a24e', M(dx - dw / 2 + 5, 46, dz - 1.1, 0, 1, 1, 1, Math.PI / 2));
  // a power socket by the floor
  kit.paint.add(rbox(4.2, 4.2, 0.5, 0.3), '#fbfaf6', M(-24, 12, z1 - 0.25), TILE.paint);
  for (const s of [-1, 1]) kit.matte.add(cyl(0.3, 0.3, 0.2, 10), '#2a2a2e', M(-24 + s * 0.9, 12, z1 - 0.5, 0, 1, 1, 1, Math.PI / 2));
  // a wardrobe against the left wall, two doors and two wooden knobs
  const wz = -6, ww = 50, wd = 28, wh = 96;
  kit.paint.add(box(wd, wh, ww), '#eae5da', M(x0 + wd / 2, wh / 2 + 3, wz), TILE.paint);
  kit.paint.add(box(wd - 2, 3, ww - 2), '#d9d2c3', M(x0 + wd / 2, 1.5, wz), TILE.paint);
  kit.matte.add(box(0.3, wh - 4, 0.4), '#8f8674', M(x0 + wd + 0.1, wh / 2 + 3, wz));
  for (const s of [-1, 1]) kit.wood.add(ball(1.4, 14, 10), '#d7b07a', M(x0 + wd + 1.2, wh * 0.55, wz + s * 3), TILE.wood);
  kit.shadows.quad(x0 + wd / 2 + 2, wz, wd + 8, ww + 8, 0, 0.6);
  // a radiator under the window
  const rx = WINDOW.x, rz = z0 + 3.5;
  for (let i = 0; i < 14; i++) kit.paint.add(rbox(2.4, 30, 3.4, 0.9), '#f6f3ee', M(rx - 20 + i * 3.08, 25, rz), TILE.paint);
  kit.paint.add(cyl(0.6, 0.6, 44, 10), '#f6f3ee', M(rx, 11, rz, 0, 1, 1, 1, 0, Math.PI / 2), TILE.paint);
  kit.paint.add(cyl(0.6, 0.6, 44, 10), '#f6f3ee', M(rx, 39, rz, 0, 1, 1, 1, 0, Math.PI / 2), TILE.paint);
  for (const s of [-1, 1]) kit.paint.add(cyl(0.5, 0.5, 10, 8), '#f6f3ee', M(rx + s * 20, 5, rz), TILE.paint);
  kit.shadows.quad(rx, rz + 2, 50, 8, 0, 0.4);
}

export function buildBed(kit: Kit): THREE.Mesh {
  const { x0, x1, z0, z1 } = BED;
  const cx = (x0 + x1) / 2, w = x1 - x0;
  const pine = '#e3c393', trim = '#7fb4d8';
  const W = (g: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.wood.add(g, c, m, TILE.wood);
  W(rbox(w + 2, 8, z1 - z0, 0.5), pine, M(cx, 12, (z0 + z1) / 2));                         // base frame
  for (const [x, z] of [[x0 + 2, z0 + 2], [x1 - 2, z0 + 2], [x0 + 2, z1 - 2], [x1 - 2, z1 - 2]]) kit.wood.add(rbox(4, 8, 4, 0.4), pine, M(x!, 4, z!), -TILE.wood);
  kit.fabric.add(rbox(w, 9, z1 - z0 - 2, 2), '#f7f4ee', M(cx, 20.5, (z0 + z1) / 2 - 1), TILE.fabric); // mattress
  // headboard: a panel with a rounded top and a painted trim; a low footboard
  W(rbox(w + 6, 40, 3, 0.6), pine, M(cx, 20, z0 - 1.5));
  W(cyl(w / 2 + 3, w / 2 + 3, 3, 48).rotateX(Math.PI / 2), pine, M(cx, 40, z0 - 1.5, 0, 1, 0.35, 1));
  kit.paint.add(rbox(w + 7, 2.4, 3.6, 0.5), trim, M(cx, 34, z0 - 1.5), TILE.paint);
  for (const x of [x0 - 2, x1 + 2]) kit.paint.add(cyl(2, 2, 52, 16), trim, M(x, 26, z0 - 1.5), TILE.paint);
  for (const x of [x0 - 2, x1 + 2]) kit.paint.add(ball(2.6, 18, 12), '#f2c14e', M(x, 53, z0 - 1.5), TILE.paint);
  W(rbox(w + 6, 14, 2.6, 0.6), pine, M(cx, 7, z1 + 1.3));
  for (const x of [x0 - 2, x1 + 2]) kit.paint.add(cyl(1.8, 1.8, 18, 16), trim, M(x, 9, z1 + 1.3), TILE.paint);
  // pillows: soft squashed spheres
  kit.fabric.add(ball(1, 28, 18), '#fbf8f2', M(cx - 11, 27.5, z0 + 9, 0.1, 13, 4.2, 7.5), TILE.fabric);
  kit.fabric.add(ball(1, 28, 18), '#f3d98c', M(cx + 11, 27.8, z0 + 10, -0.12, 12.5, 4.5, 7.5), TILE.fabric);
  // a plush teddy bear sitting on the bed, by the pillows
  const tx = x0 + 9, tz = z0 + 30, ty = 25.6, bear = '#b98552', snout = '#ead0a8';
  const P = (g: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.plush.add(g, c, m, TILE.plush);
  P(ball(1, 22, 16), bear, M(tx, ty + 4.2, tz, 0, 4.4, 5, 4));
  P(ball(3.4, 22, 16), bear, M(tx, ty + 10.6, tz));
  for (const s of [-1, 1]) {
    P(ball(1.3, 14, 10), bear, M(tx + s * 2.6, ty + 13.4, tz));
    P(ball(0.7, 12, 8), snout, M(tx + s * 2.6, ty + 13.4, tz + 0.6));
    P(ball(1, 14, 10), bear, M(tx + s * 3.6, ty + 5.4, tz + 1.4, 0, 1.4, 2.6, 1.4, 0.5, s * 0.5));
    P(ball(1, 14, 10), bear, M(tx + s * 2.2, ty + 1.4, tz + 3, 0, 1.6, 1.4, 2.6));
    P(ball(1, 12, 8), snout, M(tx + s * 2.2, ty + 1.4, tz + 5.5, 0, 1.1, 1.0, 0.3));  // paw pads
    kit.plastic.add(ball(0.45, 10, 8), '#1a120c', M(tx + s * 1.2, ty + 11.4, tz + 3.0));
  }
  P(ball(1, 16, 12), snout, M(tx, ty + 9.8, tz + 2.7, 0, 1.6, 1.2, 1.2));
  kit.plastic.add(ball(0.5, 10, 8), '#1a120c', M(tx, ty + 10.3, tz + 3.9));
  kit.fabric.add(ball(1, 14, 10), '#e0577f', M(tx, ty + 7.6, tz + 2.6, 0, 1.8, 0.8, 0.8), TILE.fabric); // bow
  // the quilt: a patchwork top (its own textured mesh) over a plain cotton drape down the sides and the foot
  const qz0 = z0 + 15, qz1 = z1 + 1.5;
  kit.fabric.add(rbox(w + 3, 7, qz1 - qz0, 1.2), '#8fb6d8', M(cx, BED_Y - 3.55, (qz0 + qz1) / 2), TILE.fabric);
  const maps = quiltMaps();
  for (const t of [maps.map, maps.normalMap]) t?.repeat.set(1.6, 3);
  const q = new THREE.Mesh(new THREE.PlaneGeometry(w + 3, qz1 - qz0).rotateX(-Math.PI / 2), fabricMaterial(kit.top, maps, 0.8));
  (q.material as THREE.MeshStandardMaterial).vertexColors = false;
  q.position.set(cx, BED_Y + 0.31, (qz0 + qz1) / 2);
  q.name = 'quilt';
  q.updateMatrix();
  q.matrixAutoUpdate = false;
  // the dark gap under the bed
  kit.shadows.quad(cx, (z0 + z1) / 2, w + 10, z1 - z0 + 10, 0, 0.75);
  return q;
}

/** The round side table whose single leg the banked curve goes round, a lamp and a pencil pot on top. */
function buildTable(track: Track, kit: Kit): THREE.Vector3 {
  const bank = track.sections.find(s => s.kind === 'bank')!;
  const a = track.frame(bank.s0), b = track.frame(bank.s1);
  const cx = (a.pos.x + b.pos.x) / 2, cz = (a.pos.z + b.pos.z) / 2;
  const top = TABLE.top, oak = '#d9b07a';
  const W = (g: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.wood.add(g, c, m, TILE.wood);
  W(cyl(5.5, 6.5, 1.2, 32), oak, M(cx, 0.6, cz));
  kit.wood.add(cyl(2.4, 3, top - 1.5, 24), oak, M(cx, top / 2, cz), -TILE.wood);
  kit.wood.add(cyl(4, 2.4, 3, 24), oak, M(cx, top - 3, cz), -TILE.wood);
  kit.paint.add(cyl(TABLE.r, TABLE.r, 1.6, 64), '#f6f2ea', M(cx, top, cz), TILE.paint);
  W(cyl(TABLE.r + 0.3, TABLE.r + 0.3, 0.7, 64), oak, M(cx, top - 0.6, cz));
  kit.shadows.quad(cx, cz, 17, 17, 0, 0.6);
  kit.shadows.quad(cx, cz, 40, 40, 0, 0.18);
  // desk lamp: base, two arms, a bell shade with a glowing bulb
  const lx = cx - 10, lz = cz - 6, ly = top + 0.8;
  kit.plastic.add(cyl(3.2, 3.6, 1, 28), '#2f7fe0', M(lx, ly + 0.5, lz));
  kit.plastic.add(cyl(0.45, 0.45, 12, 10), '#d9dde2', M(lx + 1.5, ly + 6.5, lz, 0, 1, 1, 1, 0, -0.25));
  kit.plastic.add(ball(0.9, 12, 10), '#2f7fe0', M(lx + 3, ly + 12.4, lz));
  kit.plastic.add(cyl(0.45, 0.45, 10, 10), '#d9dde2', M(lx + 7.2, ly + 14.4, lz, 0, 1, 1, 1, 0, -1.15));
  kit.plastic.add(cyl(1.3, 4.2, 4.6, 28), '#2f7fe0', M(lx + 11.6, ly + 14, lz, 0, 1, 1, 1, 0, -0.5));
  const bulb = new THREE.Vector3(lx + 12.6, ly + 12.2, lz);
  kit.matte.add(ball(1.5, 12, 10), '#fff7d1', M(bulb.x, bulb.y, bulb.z));
  // pencil pot with pencils
  const px = cx + 9, pz = cz + 8;
  kit.paint.add(cyl(2.6, 2.4, 6, 24), '#f08a3c', M(px, top + 3.8, pz), TILE.paint);
  [['#f5c63a', 0.15, 0.2], ['#3cb465', -0.2, 0.1], ['#e8473c', 0.05, -0.22], ['#2f7fe0', -0.1, -0.1]].forEach(([c, rx, rz]) => {
    kit.paint.add(cyl(0.45, 0.45, 9, 6), c as string, M(px, top + 6.5, pz, 0, 1, 1, 1, rx as number, rz as number), TILE.paint);
  });
  return bulb;
}

/** A pencil lying on the floor: a lacquered hex body, a bare wooden cone, a graphite tip, a ferrule and an eraser. */
export function pencil(kit: Kit, x: number, z: number, yaw: number, color: string): void {
  const L = 9, y = onRug(x, z) ? RUG.h + 0.45 : 0.45;
  const m = (dz: number): THREE.Matrix4 => M(x + Math.sin(yaw) * dz, y, z + Math.cos(yaw) * dz, yaw, 1, 1, 1, Math.PI / 2);
  kit.paint.add(cyl(0.45, 0.45, L, 6), color, m(0), TILE.paint);
  kit.wood.add(cyl(0.02, 0.45, 1.6, 6), '#f1d2a2', m(L / 2 + 0.8), 4);
  kit.matte.add(cyl(0.02, 0.14, 0.5, 6), '#3a3a42', m(L / 2 + 1.35));
  kit.plastic.add(cyl(0.47, 0.47, 0.6, 10), '#c9ccd2', m(-L / 2 - 0.3));
  kit.matte.add(cyl(0.45, 0.45, 0.9, 10), '#f19bb0', m(-L / 2 - 1.05));
  kit.shadows.quad(x, z, 2.2, L + 3, yaw, 0.35);
}

/** Books: a laminated cover in a colour, the page block of real paper on three sides. Stacks hold up the ramps. */
export function book(kit: Kit, x: number, y: number, z: number, yaw: number, w: number, d: number, t: number, cover: string): void {
  kit.paint.add(rbox(w, t, d, 0.15), cover, M(x, y + t / 2, z, yaw), TILE.paint);
  kit.paper.add(box(w - 0.5, t * 0.76, d - 0.3), '#f6efdf', M(x + Math.cos(yaw) * 0.3, y + t / 2, z - Math.sin(yaw) * 0.3, yaw, 1.01, 1, 1), TILE.paper);
}

export const BOOK_COLORS = ['#c9443a', '#2f5f99', '#3d8c5c', '#e0a133', '#7457a8', '#e07a92', '#258f88'];

/** Book stacks under each ramp lip and landing deck, and books and blocks heaped in each gap. */
function buildJumps(track: Track, kit: Kit, blocks: THREE.Matrix4[], blockUv: number[]): void {
  const rnd = mulberry32(77);
  const stack = (s: number, topY: number): void => {
    const f = track.frame(s);
    const yaw = Math.atan2(f.fwd.x, f.fwd.z);
    let y = onRug(f.pos.x, f.pos.z) ? RUG.h : 0, i = 0;
    while (y < topY - 0.4 && i < 12) {
      const t = Math.min(1.6, topY - y);
      book(kit, f.pos.x + (rnd() - 0.5) * 0.8, y, f.pos.z + (rnd() - 0.5) * 0.8, yaw + Math.PI / 2 + (rnd() - 0.5) * 0.25, 11, 8, t, BOOK_COLORS[(i + Math.floor(s)) % BOOK_COLORS.length]!);
      y += t; i++;
    }
    kit.shadows.quad(f.pos.x, f.pos.z, 14, 11, yaw + Math.PI / 2, 0.6);
  };
  for (const j of track.jumps) {
    for (const s of [j.lipS - 2.5, j.lipS - 9]) stack(s, track.frame(s).pos.y - DECK_D - 0.05);
    for (const s of [j.landS + 2.5]) stack(s, track.frame(s).pos.y - DECK_D - 0.05);
    // the heap in the gap
    const a = track.frame(j.lipS), b = track.frame(j.landS);
    for (let i = 0; i < 14; i++) {
      const k = 0.15 + rnd() * 0.7;
      const x = a.pos.x + (b.pos.x - a.pos.x) * k + (rnd() - 0.5) * 7, z = a.pos.z + (b.pos.z - a.pos.z) * k + (rnd() - 0.5) * 7;
      const layer = i < 9 ? 0 : 1;
      blocks.push(M(x, BLOCK / 2 + layer * BLOCK, z, rnd() * Math.PI));
      blockUv.push(Math.floor(rnd() * 8));
      if (layer === 0) kit.shadows.quad(x, z, BLOCK * 1.9, BLOCK * 1.9, 0, 0.5);
    }
    for (let i = 0; i < 3; i++) {
      const k = 0.3 + i * 0.2;
      const x = a.pos.x + (b.pos.x - a.pos.x) * k + (rnd() - 0.5) * 4, z = a.pos.z + (b.pos.z - a.pos.z) * k + (rnd() - 0.5) * 4, yaw = rnd() * 3;
      book(kit, x, 0, z, yaw, 10, 7.5, 1.2, BOOK_COLORS[(i * 3) % 7]!);
      kit.shadows.quad(x, z, 12.5, 10, yaw, 0.45);
    }
  }
}

/** The cardboard box tunnel: a box open at both ends over the track, top flaps standing open. */
function buildTunnel(track: Track, kit: Kit): THREE.Mesh {
  const sec = track.sections.find(s => s.kind === 'tunnel')!;
  const a = track.frame(sec.s0 - 1), b = track.frame(sec.s1 + 1);
  const len = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
  const cx = (a.pos.x + b.pos.x) / 2, cz = (a.pos.z + b.pos.z) / 2, yaw = Math.atan2(a.fwd.x, a.fwd.z);
  const W = 13, Hh = 11, T = 0.5;
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Matrix4): void => { g.applyMatrix4(m); parts.push(g.index ? g.toNonIndexed() : g); };
  add(box(T, Hh, len), M(cx, Hh / 2, cz, yaw).multiply(M(W / 2, 0, 0)));
  add(box(T, Hh, len), M(cx, Hh / 2, cz, yaw).multiply(M(-W / 2, 0, 0)));
  add(box(W + T, T, len), M(cx, Hh, cz, yaw));
  // flaps standing up and leaning out
  add(box(W * 0.5, T, len), M(cx, Hh, cz, yaw).multiply(M(W / 2 + 2.2, 2.4, 0, 0, 1, 1, 1, 0, -1.1)));
  add(box(W * 0.5, T, len), M(cx, Hh, cz, yaw).multiply(M(-W / 2 - 2.2, 2.4, 0, 0, 1, 1, 1, 0, 1.1)));
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  const mat = withMaps(new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }), cardboardMaps(), 0.8);
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'cardboardBox';
  mesh.matrixAutoUpdate = false;
  for (const s of [-1, 1]) kit.shadows.ribbon([0, 1].map(k => ({
    x: cx + Math.cos(yaw) * s * W / 2 + Math.sin(yaw) * (k - 0.5) * (len + 2), y: 0.03,
    z: cz - Math.sin(yaw) * s * W / 2 + Math.cos(yaw) * (k - 0.5) * (len + 2), rx: Math.cos(yaw), rz: -Math.sin(yaw),
  })), 2.4, 0.6);
  kit.shadows.quad(cx, cz, W, len, yaw, 0.35);
  return mesh;
}

/** Window with a bright late-afternoon view and gathered linen curtains, on the back wall; the sun's patch on the floor. */
export function buildWindow(kit: Kit): THREE.Mesh[] {
  const z = ROOM.z0 + 0.3, { x: cx, y: cy, w: W, h: Hh } = WINDOW;
  const viewMat = new THREE.MeshBasicMaterial({ map: windowViewTexture() });
  viewMat.color.setScalar(2.4); // brighter than the room: the camera is exposed for indoors
  const view = new THREE.Mesh(new THREE.PlaneGeometry(W, Hh), viewMat);
  view.position.set(cx, cy, z);
  view.name = 'windowView';
  const white = '#f7f4ee', P = (g: THREE.BufferGeometry, m: THREE.Matrix4): void => kit.paint.add(g, white, m, TILE.paint);
  P(rbox(W + 6, 3, 3, 0.4), M(cx, cy - Hh / 2 - 1.5, z + 1.5));
  P(rbox(W + 10, 2.4, 6, 0.5), M(cx, cy - Hh / 2 - 3.6, z + 3));     // sill
  P(rbox(W + 6, 3, 3, 0.4), M(cx, cy + Hh / 2 + 1.5, z + 1.5));
  for (const dx of [-W / 2 - 1.5, 0, W / 2 + 1.5]) P(rbox(dx === 0 ? 1.6 : 3, Hh, 3, 0.4), M(cx + dx, cy, z + 1.5));
  P(rbox(W, 1.6, 1.6, 0.3), M(cx, cy, z + 1.2));
  // curtain rod and two gathered curtains
  kit.wood.add(cyl(0.7, 0.7, W + 44, 12), '#b98552', M(cx, cy + Hh / 2 + 9, z + 5, 0, 1, 1, 1, 0, Math.PI / 2), TILE.wood);
  for (const s of [-1, 1]) kit.wood.add(ball(1.6, 12, 10), '#b98552', M(cx + s * (W / 2 + 22), cy + Hh / 2 + 9, z + 5), TILE.wood);
  const fabric = curtainMaps();
  for (const t of [fabric.map, fabric.normalMap]) t?.repeat.set(2, 3);
  const curtainGeo = (): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(18, Hh + 30, 36, 6);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      const gather = 1 - 0.25 * Math.max(0, Math.min(1, (-(y) + 5) / 30)); // tied in a little lower down
      p.setX(i, x * gather);
      p.setZ(i, Math.sin(x * 0.9) * 1.6 + 2);
    }
    g.computeVertexNormals();
    return g;
  };
  const mat = fabricMaterial(kit.top, fabric, 0.6, 0.9);
  mat.vertexColors = false;
  mat.side = THREE.DoubleSide;
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const g = curtainGeo();
    g.applyMatrix4(M(cx + s * (W / 2 + 10), cy + Hh / 2 + 8 - (Hh + 30) / 2, z + 3));
    parts.push(g);
  }
  const c = new THREE.Mesh(mergeGeometries(parts), mat);
  for (const p of parts) p.dispose();
  c.name = 'curtains';
  // the sunlight through the window, laid on the floor: brightens what it falls on (dst * (1 + src))
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => sunOnFloor(cx + sx! * W / 2, cy + sy! * Hh / 2, z));
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(p => [p.x, 0.12, p.z]), 3));
  pg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  pg.setIndex([0, 1, 2, 0, 2, 3]);
  pg.computeVertexNormals();
  if (pg.getAttribute('normal').getY(0) < 0) pg.setIndex([0, 2, 1, 0, 3, 2]);
  const patchMat = new THREE.MeshBasicMaterial({
    map: sunPatchTexture(), color: new THREE.Color(0.75, 0.58, 0.4), transparent: true, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide,
  });
  const patch = new THREE.Mesh(pg, patchMat);
  patch.name = 'sunPatch';
  patch.renderOrder = 2;
  for (const o of [view, c, patch]) { o.updateMatrix(); o.matrixAutoUpdate = false; }
  return [view, c, patch];
}

/** The toy box by the right wall, blocks peeking out; a shelf of books by the bed. */
export function buildToyBox(kit: Kit, blocks: THREE.Matrix4[], blockUv: number[]): void {
  const x = 104, z = -138, w = 30, d = 20, h = 17;
  kit.paint.add(rbox(w, h, d, 0.6), '#e9823a', M(x, h / 2, z, -0.2), TILE.paint);
  kit.paint.add(rbox(w + 1.2, 2, d + 1.2, 0.5), '#f2c14e', M(x, h - 1, z, -0.2), TILE.paint);
  kit.paint.add(rbox(w + 1.2, 2, d + 1.2, 0.5), '#f2c14e', M(x, 1.4, z, -0.2), TILE.paint);
  // the lid leaning open against the wall
  kit.paint.add(rbox(w + 1, 1.4, d, 0.4), '#e9823a', M(x + Math.sin(-0.2) * -2, h + 8, z - d / 2 - 3, -0.2, 1, 1, 1, -1.25), TILE.paint);
  for (const [dx, dy, dz] of [[-6, 0.4, 2], [3, 0.9, -3], [8, 0.2, 4], [-2, 1.4, -1]] as const) {
    blocks.push(M(x + dx, h - 0.8 + dy, z + dz, dx * 0.3, 1, 1, 1, dz * 0.1, dy * 0.4));
    blockUv.push(Math.abs(dx + dz) % 8);
  }
  kit.shadows.quad(x, z, w + 8, d + 8, -0.2, 0.65);
  // a tall bookshelf against the right wall
  const sx = ROOM.x1 - 6, sz = -78;
  kit.paint.add(box(12, 70, 40), '#f6f2ea', M(sx, 35, sz), TILE.paint);
  kit.paint.add(box(11, 66, 38), '#e6dccb', M(sx - 0.8, 35, sz), TILE.paint);
  kit.shadows.quad(sx - 2, sz, 18, 46, 0, 0.6);
  const rnd = mulberry32(5);
  for (const sy of [2, 24, 46]) {
    kit.paint.add(box(12, 1.6, 40), '#f6f2ea', M(sx, sy + 0.8, sz), TILE.paint);
    let zz = sz - 18;
    while (zz < sz + 16) {
      const t = 1.4 + rnd() * 1.6, hh = 12 + rnd() * 6;
      kit.paint.add(rbox(9, hh, t, 0.2), BOOK_COLORS[Math.floor(rnd() * 7)]!, M(sx - 1, sy + 1.6 + hh / 2, zz + t / 2), TILE.paint);
      zz += t + 0.15;
    }
  }
}

/** Scattered toys on the floor: blocks, pencils, a ball (its own textured mesh). */
function buildFloorToys(track: Track, kit: Kit, blocks: THREE.Matrix4[], blockUv: number[]): THREE.Mesh {
  const rnd = mulberry32(2024);
  const clear = (x: number, z: number, r: number): boolean => {
    const s = track.locate(x, z, 0, track.length);
    const f = track.frame(s);
    return Math.hypot(f.pos.x - x, f.pos.z - z) > r + TRACK_HALF + 2;
  };
  const lift = (x: number, z: number): number => (onRug(x, z) ? RUG.h : 0);
  // a little tower and loose blocks on the rug and the floor
  const tower = [[-22, -64], [-24, -61.5]] as const;
  for (const [x, z] of tower) {
    for (let k = 0; k < 4; k++) { blocks.push(M(x, lift(x, z) + BLOCK / 2 + k * BLOCK, z, k * 0.3)); blockUv.push((k * 3) % 8); }
    kit.shadows.quad(x, z, BLOCK * 2.2, BLOCK * 2.2, 0, 0.55);
  }
  let placed = 0;
  for (let i = 0; i < 200 && placed < 26; i++) {
    const x = ROOM.x0 + 12 + rnd() * (ROOM.x1 - ROOM.x0 - 24), z = ROOM.z0 + 12 + rnd() * (ROOM.z1 - ROOM.z0 - 24);
    if (overBed(x, z) || !clear(x, z, 3) || Math.hypot(x - 104, z + 138) < 22 || (x < ROOM.x0 + 34 && z > -40 && z < 26)) continue;
    const yaw = rnd() * Math.PI;
    blocks.push(M(x, lift(x, z) + BLOCK / 2, z, yaw));
    blockUv.push(Math.floor(rnd() * 8));
    kit.shadows.quad(x, z, BLOCK * 1.9, BLOCK * 1.9, yaw, 0.55);
    placed++;
  }
  const cols = ['#f5c63a', '#e8473c', '#3cb465', '#2f7fe0', '#9a5bd6', '#f08a3c'];
  let pencils = 0;
  for (let i = 0; i < 200 && pencils < 7; i++) {
    const x = -70 + rnd() * 170, z = -150 + rnd() * 180;
    if (overBed(x, z) || !clear(x, z, 6)) continue;
    pencil(kit, x, z, rnd() * Math.PI, cols[pencils % cols.length]!);
    pencils++;
  }
  // the vinyl ball, resting on the rug
  const b = new THREE.Mesh(ball(9, 40, 24), plasticMaterial(kit.top, { map: ballTexture(), roughness: 0.38 }));
  b.position.set(-26, RUG.h + 9, -62);
  b.rotation.set(0.4, 0.6, 0.25);
  b.name = 'ball';
  b.updateMatrix();
  b.matrixAutoUpdate = false;
  kit.shadows.quad(-26, -62, 9, 9, 0, 0.8);
  kit.shadows.quad(-26, -62, 22, 22, 0, 0.3);
  return b;
}

/** Start gate on the bed and the chequered finish arch. */
function buildGates(track: Track, kit: Kit): THREE.Mesh[] {
  const stripeMat = plasticMaterial(kit.top, { map: stripeTexture(), roughness: 0.35 });
  const arch = (s: number, span: number, height: number): THREE.BufferGeometry[] => {
    const f = track.frame(s);
    const out: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const g = cyl(0.7, 0.7, height, 16);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * height / 3);
      const x = f.pos.x + f.right.x * side * span / 2, z = f.pos.z + f.right.z * side * span / 2;
      g.applyMatrix4(M(x, f.pos.y - DECK_D + height / 2, z));
      out.push(g.toNonIndexed());
      kit.plastic.add(cyl(2, 2.2, 0.6, 20), TRIM_MAGENTA, M(x, f.pos.y - DECK_D + 0.3, z));
      kit.plastic.add(ball(1.2, 14, 10), '#f5c63a', M(x, f.pos.y - DECK_D + height + 0.6, z));
      if (f.pos.y < 2) kit.shadows.quad(x, z, 6, 6, 0, 0.5);
    }
    return out;
  };
  const posts = [...arch(7, 9, 9), ...arch(track.finishS, 10, 11)];
  const postMesh = new THREE.Mesh(mergeGeometries(posts), stripeMat);
  for (const p of posts) p.dispose();
  postMesh.name = 'gatePosts';
  // banners: the start one striped, the finish one chequered cloth
  const banner = (s: number, span: number, y: number, h: number): THREE.BufferGeometry => {
    const f = track.frame(s);
    const g = box(span, h, 0.4);
    g.applyMatrix4(M(f.pos.x, f.pos.y - DECK_D + y, f.pos.z, Math.atan2(f.fwd.x, f.fwd.z)));
    return g;
  };
  const startBanner = new THREE.Mesh(banner(7, 9, 8, 2), stripeMat);
  startBanner.name = 'startBanner';
  const finish = new THREE.Mesh(banner(track.finishS, 11.4, 9.6, 3.2), new THREE.MeshStandardMaterial({ map: chequerTexture(10, 2), roughness: 0.85 }));
  finish.name = 'finishBanner';
  // the finish line printed on the deck
  const line = new THREE.Mesh(new THREE.PlaneGeometry(2 * TRACK_HALF, 1.6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: chequerTexture(6, 2), roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }));
  line.applyMatrix4(frameMatrix(track.frame(track.finishS), 0.03));
  line.name = 'finishLine';
  const out = [postMesh, startBanner, finish, line];
  for (const o of out) { o.updateMatrix(); o.matrixAutoUpdate = false; }
  return out;
}

/** The hoop the second jump flies through, on a pole standing in the gap. */
function buildHoop(track: Track, kit: Kit): void {
  const j = track.jumps.find(k => k.hoop)!;
  const p = j.hoop!, d = j.hoopDir!;
  const yaw = Math.atan2(d.x, d.z);
  const R = 3.4;
  const torus = new THREE.TorusGeometry(R, 0.42, 14, 48);
  // alternate colours round the ring
  const t = torus.toNonIndexed();
  torus.dispose();
  const pos = t.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const a = new THREE.Color(TRIM_MAGENTA), b = new THREE.Color(RAIL_YELLOW);
  for (let i = 0; i < pos.count; i += 3) {
    const ang = Math.atan2(pos.getY(i), pos.getX(i));
    const c = Math.floor(((ang + Math.PI) / (2 * Math.PI)) * 12) % 2 ? a : b;
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
  }
  t.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  t.applyMatrix4(M(p.x, p.y, p.z, yaw));
  kit.plastic.geos.push(t);
  kit.plastic.add(cyl(0.4, 0.5, p.y - R, 12), '#f4f1ea', M(p.x, (p.y - R) / 2, p.z));
  kit.plastic.add(cyl(2.4, 2.8, 0.6, 20), TRIM_MAGENTA, M(p.x, 0.3, p.z));
  kit.shadows.quad(p.x, p.z, 7, 7, 0, 0.5);
}

export interface Room {
  group: THREE.Group;
  /** Booster pad material (its colour is pulsed by the scene). */
  boosterMat: THREE.MeshBasicMaterial;
  /** Where the desk lamp's bulb is (a warm light sits there on the top tier). */
  lampBulb: THREE.Vector3;
}

/** Empty buckets for a room's static geometry. */
export function newKit(top: boolean): Kit {
  return {
    paint: new Bucket(), wood: new Bucket(), fabric: new Bucket(), plush: new Bucket(), paper: new Bucket(),
    plastic: new Bucket(), matte: new Bucket(), shadows: new Decals(), top,
  };
}

/** The buckets merged, one mesh (one draw call) per material; empty buckets give nothing. */
export function kitMeshes(kit: Kit): THREE.Mesh[] {
  const top = kit.top;
  const meshes = [
    kit.paint.mesh('painted', withMaps(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), paintMaps(), 0.25)),
    kit.wood.mesh('wood', withMaps(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), woodMaps(), 0.5)),
    kit.fabric.mesh('fabric', fabricMaterial(top, weaveMaps(), 0.6)),
    kit.plush.mesh('plush', fabricMaterial(top, furMaps(), 1.2, 1)),
    kit.paper.mesh('paper', withMaps(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), paperMaps(), 0.6)),
    kit.plastic.mesh('plastic', plasticMaterial(top, { vertexColors: true })),
    kit.matte.mesh('matte', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 })),
  ];
  return meshes.filter((m): m is THREE.Mesh => m !== null);
}

/** The whole static room and track. `top` buys clear coats and fabric sheen, and the bigger floor texture. */
export function buildRoom(track: Track, anisotropy: number, top = false): Room {
  const group = new THREE.Group();
  group.name = 'bedroom';
  const kit = newKit(top);
  const blocks: THREE.Matrix4[] = [], blockUv: number[] = [];
  const shell = buildRoomShell(anisotropy, kit);
  buildFittings(kit);
  const quilt = buildBed(kit);
  const deck = buildTrack(track, anisotropy, kit.plastic, top);
  buildSupports(track, kit);
  const boosters = buildBoosters(track);
  const lampBulb = buildTable(track, kit);
  buildJumps(track, kit, blocks, blockUv);
  const tunnel = buildTunnel(track, kit);
  const win = buildWindow(kit);
  buildToyBox(kit, blocks, blockUv);
  const ballMesh = buildFloorToys(track, kit, blocks, blockUv);
  const gates = buildGates(track, kit);
  buildHoop(track, kit);
  const blockMesh = blockInstances(blocks, blockUv);
  group.add(...shell, kit.shadows.mesh(), quilt, deck, boosters, tunnel, ...win, ballMesh, ...gates, blockMesh);
  for (const m of kitMeshes(kit)) group.add(m);
  return { group, boosterMat: boosters.material as THREE.MeshBasicMaterial, lampBulb };
}

/** Wooden blocks as one instanced mesh: each picks its face from the atlas (8 tiles), rounded edges. */
export function blockInstances(mats: THREE.Matrix4[], tiles: number[]): THREE.InstancedMesh {
  const geo = rbox(BLOCK, BLOCK, BLOCK, 0.16);
  const tile = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, tiles.length)), 1);
  tiles.forEach((t, i) => tile.setX(i, t % 8));
  geo.setAttribute('tile', tile);
  const mat = withMaps(new THREE.MeshStandardMaterial({ roughness: 1 }), blockMaps(), 0.8);
  const remap = (v: string): string => `${v} = vec2((mod(tile, 4.0) + uv.x) / 4.0, (1.0 - floor(tile / 4.0) + uv.y) / 2.0);`;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float tile;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_MAP
${remap('vMapUv')}
#endif
#ifdef USE_NORMALMAP
${remap('vNormalMapUv')}
#endif
#ifdef USE_ROUGHNESSMAP
${remap('vRoughnessMapUv')}
#endif`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, mats.length));
  mats.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.count = mats.length;
  mesh.name = 'blocks';
  mesh.computeBoundingSphere();
  return mesh;
}

/** One loose block (an obstacle on the track): same look as the room's blocks. */
export function blockMesh(tileIndex: number): THREE.Mesh {
  const geo = rbox(BLOCK, BLOCK, BLOCK, 0.16);
  const maps = blockMaps();
  for (const t of [maps.map, maps.normalMap, maps.roughnessMap]) {
    if (!t) continue;
    t.repeat.set(0.25, 0.5);
    t.offset.set((tileIndex % 4) * 0.25, Math.floor(tileIndex / 4) % 2 === 0 ? 0.5 : 0);
  }
  const m = new THREE.Mesh(geo, withMaps(new THREE.MeshStandardMaterial({ roughness: 1 }), maps, 0.8));
  m.name = 'obstacleBlock';
  return m;
}

/** A glossy rubber duck, one mesh with vertex colours. About 2.6 tall, facing +z. */
export function duckMesh(top = false): THREE.Mesh {
  const b = new Bucket();
  const yellow = '#ffcf1f';
  b.add(ball(1, 24, 16), yellow, M(0, 1.05, 0, 0, 1.35, 1.0, 1.7));
  b.add(ball(1, 14, 10), yellow, M(0, 1.6, -1.6, 0, 0.6, 0.7, 0.6, -0.6));        // tail
  b.add(ball(0.85, 20, 14), yellow, M(0, 2.35, 0.9));
  b.add(ball(1, 14, 10), '#ff7a12', M(0, 2.2, 1.75, 0, 0.5, 0.22, 0.6));          // beak
  for (const s of [-1, 1]) {
    b.add(ball(0.17, 10, 8), '#14141a', M(s * 0.45, 2.6, 1.55));
    b.add(ball(1, 14, 10), '#ffbf00', M(s * 1.15, 1.25, -0.1, 0, 0.3, 0.55, 0.9)); // wings
  }
  return b.mesh('duck', plasticMaterial(top, { vertexColors: true, roughness: 0.4 }))!;
}

/** A gold star coin, about 1.9 across, standing up facing +z. */
export function starGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 === 0 ? 0.95 : 0.42;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 2 });
  g.translate(0, 0, -0.11);
  g.computeVertexNormals();
  return g;
}

export { Bucket, frameMatrix, TRACK_TEAL, BLOCK_COLORS };
