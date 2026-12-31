import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../drag/textures';
import {
  BLOCK, BOOK_COLORS, M, ROOM, SUN_DIR, TILE, WINDOW, ball, blockInstances, box, buildWindow, cyl, kitMeshes,
  newKit, pencil, plasticMaterial, withMaps, type Kit,
} from '../stunt/scenery';
import {
  DECK_PIECE, RAIL_YELLOW, TRIM_MAGENTA, ballTexture, cardboardMaps, chequerTexture, stripeTexture,
} from '../stunt/textures';
import { MAT_TILE, MURAL_W, boardMaps, boostMaterial, kartDeckMaps, matTexture, morningViewTexture, muralTexture } from './art';
import { PUFF } from './particles';
import type { Look, Place } from './place';
import { CREAM, buildArch, buildBoards, buildPads, buildPaint, buildTrackPieces, flagsOver, rbox } from './road';
import { Life, OVAL, PINWHEELS, POLE_H, STANDS, STEP_Y, type FlagString } from './life';
import { GRID } from './sim';
import {
  BRIDGE_S, DECK_Y, HALF_WIDTH, LENGTH, PADS, RAIL_H, SLALOM_S, TUNNEL_S, ballAt, bridgeRise, curvatureAt,
  halfWidthAt, headingAt, inSection, islandAt, leftAt, offsetPoint, pointAt, surfaceY,
} from './track';

/**
 * The playroom round the kart circuit: a bright nursery with a painted mural of hills and sky, a foam play
 * mat over honey boards, shelves of toys along the walls, and the loop of orange toy track with blue sides
 * and feet across it. The road carries what a child needs to read it: a pale line down each edge, striped
 * kerbs inside the bends, a striped rail and chevron boards outside them, lit boost pads. A big table over
 * the front straight, a toy chest inside the hairpin, a bridge of picture books, a cardboard tunnel, pencils
 * on the slalom, a giant ball splitting the road. The kit of materials is the toy track's (../stunt/scenery);
 * static things are merged per material, what moves is in life.ts. A couple of dozen draw calls in all.
 */

/** A book of boxes with a single bevel. */
function book(kit: Kit, x: number, y: number, z: number, yaw: number, w: number, d: number, t: number, cover: string): void {
  kit.paint.add(rbox(w, t, d, 0.15), cover, M(x, y + t / 2, z, yaw), TILE.paint);
  kit.paper.add(box(w - 0.5, t * 0.76, d - 0.3), '#f6efdf', M(x + Math.cos(yaw) * 0.3, y + t / 2, z - Math.sin(yaw) * 0.3, yaw, 1.01, 1, 1), TILE.paper);
}

/** A bright morning indoors. */
const DAY: Look = {
  background: '#cfeaf5', fog: { near: 220, far: 640 },
  hemi: { sky: '#cfe9ff', ground: '#ffd9b4', lite: 1.15, top: 0.75 },
  sun: { color: '#fff0d6', lite: 2.7, top: 3.0, dir: SUN_DIR, target: { x: 0, z: -60 } },
  env: { x: 10, y: 8, z: -60, intensity: 1 },
  lamp: { color: '#ffd59a', power: 260, reach: 70 },
};
/** The giant ball in the split. */
export const BALL_R = 4.4;
/** The table over the front straight. */
export const TABLE = { x0: 12, x1: 80, z0: 5, z1: 43, top: 26 } as const;
/** The toy chest inside the hairpin. */
export const CHEST = { x: 79, z: -127, w: 13, d: 10, h: 10, yaw: 0.15 } as const;

/** The big wooden table over the front straight, with things on top (seen from far) and a chair. */
function buildTable(kit: Kit): void {
  const { x0, x1, z0, z1, top } = TABLE;
  const oak = '#d6ab72', W = (g: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.wood.add(g, c, m, TILE.wood);
  W(rbox(x1 - x0, 2.2, z1 - z0, 0.6), oak, M((x0 + x1) / 2, top - 1.1, (z0 + z1) / 2));
  W(rbox(x1 - x0 - 6, 3, z1 - z0 - 6, 0.3), '#c49860', M((x0 + x1) / 2, top - 3.4, (z0 + z1) / 2));
  for (const [x, z] of [[x0 + 3, z0 + 3], [x1 - 3, z0 + 3], [x0 + 3, z1 - 3], [x1 - 3, z1 - 3]] as const) {
    kit.wood.add(cyl(1.4, 1.1, top - 2.2, 16), oak, M(x, (top - 2.2) / 2, z), -TILE.wood);
    kit.shadows.quad(x, z, 5, 5, 0, 0.55);
  }
  kit.shadows.quad((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + 6, z1 - z0 + 6, 0, 0.32);
  // on top: a pot of pencils, a mug, a stack of paper
  kit.paint.add(cyl(2.6, 2.4, 6, 24), '#2f7fe0', M(x0 + 12, top + 3, z0 + 9), TILE.paint);
  ['#f5c63a', '#e8473c', '#3cb465'].forEach((c, i) => kit.paint.add(cyl(0.45, 0.45, 10, 6), c, M(x0 + 12 + (i - 1) * 0.8, top + 7, z0 + 9, 0, 1, 1, 1, (i - 1) * 0.2, 0.1), TILE.paint));
  kit.paint.add(cyl(2.2, 2.2, 5, 24), '#f4f1ea', M(x1 - 14, top + 2.5, z1 - 10), TILE.paint);
  kit.paper.add(box(14, 1.2, 10), '#f6efdf', M(x0 + 30, top + 0.6, z0 + 26, 0.2), TILE.paper);
  // a chair pushed under the far side
  const cx = (x0 + x1) / 2 + 14, cz = z0 - 9, seat = 16;
  W(rbox(16, 1.6, 15, 0.4), '#e9e3d6', M(cx, seat, cz));
  for (const [dx, dz] of [[-6.5, -6], [6.5, -6], [-6.5, 6], [6.5, 6]] as const) {
    kit.wood.add(cyl(0.8, 0.7, seat, 12), '#e9e3d6', M(cx + dx, seat / 2, cz + dz), -TILE.wood);
    kit.shadows.quad(cx + dx, cz + dz, 3, 3, 0, 0.45);
  }
  W(rbox(16, 18, 1.4, 0.4), '#e9e3d6', M(cx, seat + 9, cz - 7.2, 0, 1, 1, 1, -0.08));
  kit.shadows.quad(cx, cz, 20, 19, 0, 0.3);
}

/** The toy chest inside the hairpin: painted wood, lid open, blocks peeking out. */
function buildChest(kit: Kit, blocks: THREE.Matrix4[], blockUv: number[]): void {
  const { x, z, w, d, h, yaw } = CHEST;
  kit.paint.add(rbox(w, h, d, 0.5), '#2bb3a3', M(x, h / 2, z, yaw), TILE.paint);
  kit.paint.add(rbox(w + 0.8, 1.4, d + 0.8, 0.4), '#ffd23a', M(x, h - 0.7, z, yaw), TILE.paint);
  kit.paint.add(rbox(w + 0.8, 1.4, d + 0.8, 0.4), '#ffd23a', M(x, 0.9, z, yaw), TILE.paint);
  for (const s of [-1, 1]) kit.paint.add(rbox(0.6, 2.4, 3, 0.25), '#ffd23a', M(x + Math.cos(yaw) * s * (w / 2 + 0.3), h * 0.6, z - Math.sin(yaw) * s * (w / 2 + 0.3), yaw), TILE.paint);
  // the lid, open and leaning back
  const back = -d / 2 - 1.6;
  kit.paint.add(rbox(w + 0.6, 1.1, d, 0.4), '#2bb3a3', M(x + Math.sin(yaw) * back, h + d / 2 - 1.5, z + Math.cos(yaw) * back, yaw, 1, 1, 1, -1.35), TILE.paint);
  for (const [dx, dy, dz] of [[-3, 0.5, 1], [2, 1, -1.5], [4, 0.2, 2], [-1, 1.5, -2], [0.5, 2.2, 0.5]] as const) {
    blocks.push(M(x + dx, h - 1 + dy, z + dz, dx * 0.3, 1, 1, 1, dz * 0.15, dy * 0.3));
    blockUv.push(Math.abs(dx * 3 + dz) % 8);
  }
  kit.shadows.quad(x, z, w + 6, d + 6, yaw, 0.65);
}

/** Stacks of picture books under the hump bridge, across the road, the deck resting on them. */
function buildBookBridge(kit: Kit): void {
  const rnd = mulberry32(404);
  for (let s = BRIDGE_S.from + 1.6; s < BRIDGE_S.to - 1; s += 3.3) {
    const top = surfaceY(s, 0) - 0.92;
    if (top < 0.6) continue;
    const p = pointAt(s), yaw = headingAt(s);
    let y = 0, i = 0;
    while (y < top - 0.2 && i < 10) {
      const t = Math.min(1.1 + rnd() * 0.7, top - y);
      book(kit, p.x + (rnd() - 0.5) * 0.6, y, p.z + (rnd() - 0.5) * 0.4, yaw + Math.PI / 2 + (rnd() - 0.5) * 0.12,
        2 * HALF_WIDTH + 2.6 + rnd() * 1.2, 3.2, t, BOOK_COLORS[(i * 3 + Math.floor(s)) % BOOK_COLORS.length]!);
      y += t; i++;
    }
    kit.shadows.quad(p.x, p.z, 2 * HALF_WIDTH + 6, 5, yaw + Math.PI / 2, 0.55);
  }
}

/** The cardboard box over the road, open at both ends, its top flaps standing open. */
function buildTunnel(kit: Kit): THREE.Mesh {
  const a = pointAt(TUNNEL_S.from - 1), b = pointAt(TUNNEL_S.to + 1);
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2, yaw = Math.atan2(b.x - a.x, b.z - a.z);
  const W = 2 * HALF_WIDTH + 3.5, Hh = 9, T = 0.5;
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Matrix4): void => { g.applyMatrix4(m); parts.push(g.index ? g.toNonIndexed() : g); };
  const base = M(cx, Hh / 2, cz, yaw);
  add(box(T, Hh, len), base.clone().multiply(M(W / 2, 0, 0)));
  add(box(T, Hh, len), base.clone().multiply(M(-W / 2, 0, 0)));
  add(box(W + T, T, len), M(cx, Hh, cz, yaw));
  add(box(W * 0.45, T, len), M(cx, Hh, cz, yaw).multiply(M(W / 2 + 2.0, 2.1, 0, 0, 1, 1, 1, 0, -1.0)));
  add(box(W * 0.45, T, len), M(cx, Hh, cz, yaw).multiply(M(-W / 2 - 2.0, 2.1, 0, 0, 1, 1, 1, 0, 1.0)));
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  const mesh = new THREE.Mesh(g, withMaps(new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }), cardboardMaps(), 0.8));
  mesh.name = 'cardboardTunnel';
  mesh.matrixAutoUpdate = false;
  for (const side of [-1, 1]) kit.shadows.ribbon([0, 1].map((k) => ({
    x: cx + Math.cos(yaw) * side * W / 2 + Math.sin(yaw) * (k - 0.5) * (len + 2), y: 0.04,
    z: cz - Math.sin(yaw) * side * W / 2 + Math.cos(yaw) * (k - 0.5) * (len + 2), rx: Math.cos(yaw), rz: -Math.sin(yaw),
  })), 2.4, 0.6);
  return mesh;
}

/** A giant pencil standing on its end in a pot of blocks: the slalom's poles. */
function standingPencil(kit: Kit, blocks: THREE.Matrix4[], blockUv: number[], x: number, z: number, color: string, tilt: number): void {
  const L = 22;
  kit.paint.add(cyl(0.9, 0.9, L, 6), color, M(x, L / 2 + 2, z, 0, 1, 1, 1, tilt, tilt * 0.5), TILE.paint);
  kit.wood.add(cyl(0.05, 0.9, 3, 6), '#f1d2a2', M(x + Math.sin(tilt * 0.5) * 0, L + 3.5, z + Math.sin(tilt) * L * 0.5, 0, 1, 1, 1, tilt, tilt * 0.5), 4);
  kit.matte.add(cyl(0.02, 0.3, 0.9, 6), '#3a3a42', M(x, L + 5.3, z + Math.sin(tilt) * L * 0.55, 0, 1, 1, 1, tilt, tilt * 0.5));
  kit.plastic.add(cyl(0.95, 0.95, 1.1, 12), '#c9ccd2', M(x, 1.6, z));
  kit.matte.add(cyl(0.9, 0.9, 1.4, 12), '#f19bb0', M(x, 0.7, z));
  for (const [dx, dz, k] of [[-1.5, -1.5, 0], [1.5, -1.5, 1], [-1.5, 1.5, 2], [1.5, 1.5, 3]] as const) {
    blocks.push(M(x + dx * 1.05, BLOCK / 2, z + dz * 1.05, 0.2 * k));
    blockUv.push((k * 2 + Math.round(x)) % 8);
  }
  kit.shadows.quad(x, z, 8, 8, 0, 0.6);
}

/** Slalom poles at each bend's inside apex, block towers at the outside. */
function buildSlalom(kit: Kit, blocks: THREE.Matrix4[], blockUv: number[]): void {
  const cols = ['#f5c63a', '#e8473c', '#3cb465', '#2f7fe0', '#9a5bd6'];
  let last = -99, n = 0;
  for (let s = SLALOM_S.from - 10; s < SLALOM_S.to + 6; s += 1) {
    const k = curvatureAt(s), kp = curvatureAt(s - 1), kn = curvatureAt(s + 1);
    if (Math.abs(k) < 0.03 || Math.abs(k) < Math.abs(kp) || Math.abs(k) < Math.abs(kn) || s - last < 10) continue;
    last = s;
    const inside = Math.sign(k);
    const p = offsetPoint(s, inside * (halfWidthAt(s) + 3.2));
    standingPencil(kit, blocks, blockUv, p.x, p.z, cols[n % cols.length]!, 0);
    // a tower of blocks across the road, on the outside
    const q = offsetPoint(s + 2, -inside * (halfWidthAt(s) + 3.4));
    for (let j = 0; j < 3 + (n % 2); j++) { blocks.push(M(q.x, BLOCK / 2 + j * BLOCK, q.z, j * 0.4 + n)); blockUv.push((j * 3 + n) % 8); }
    kit.shadows.quad(q.x, q.z, BLOCK * 2.4, BLOCK * 2.4, 0, 0.55);
    n++;
  }
}

/** The giant ball splitting the road (its own textured mesh), its rails come from the track. */
function buildBall(kit: Kit): THREE.Mesh {
  const c = ballAt();
  const b = new THREE.Mesh(ball(BALL_R, 30, 18), plasticMaterial(kit.top, { map: ballTexture(), roughness: 0.36 }));
  b.position.set(c.x, BALL_R - 0.1, c.z);
  b.rotation.set(0.5, 0.9, 0.2);
  b.name = 'giantBall';
  b.updateMatrix();
  b.matrixAutoUpdate = false;
  kit.shadows.quad(c.x, c.z, BALL_R * 1.6, BALL_R * 1.6, 0, 0.85);
  kit.shadows.quad(c.x, c.z, BALL_R * 3.2, BALL_R * 3.2, 0, 0.35);
  return b;
}

// ---- the room --------------------------------------------------------------------------------------

/** The play mat covers the floor inside this (whole tiles); boards show round it. */
const MAT = { x0: -88, x1: 120, z0: -170, z1: 38 } as const;
const BOARDS_Y = -0.3;

/** Boards, mat, mural, skirting, ceiling. */
function buildShell(kit: Kit, anisotropy: number): THREE.Mesh[] {
  const { x0, x1, z0, z1, h } = ROOM, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const maps = boardMaps(anisotropy);
  for (const t of [maps.map, maps.normalMap]) t?.repeat.set(w / 40, d / 40);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), withMaps(new THREE.MeshStandardMaterial({ roughness: 0.6 }), maps, 0.6));
  floor.position.set(cx, BOARDS_Y, cz);
  floor.name = 'floor';
  const mw = MAT.x1 - MAT.x0, md = MAT.z1 - MAT.z0;
  const foam = matTexture(kit.top ? 2048 : 1024, anisotropy);
  foam.repeat.set(mw / (4 * MAT_TILE), md / (4 * MAT_TILE));
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(mw, md).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: foam, roughness: 0.92 }));
  mat.position.set((MAT.x0 + MAT.x1) / 2, 0, (MAT.z0 + MAT.z1) / 2);
  mat.name = 'rug';
  // the mat's edge, and the line of shade beside it
  for (const [ex, ez, l, yaw] of [[MAT.x0, (MAT.z0 + MAT.z1) / 2, md, 0], [MAT.x1, (MAT.z0 + MAT.z1) / 2, md, 0], [(MAT.x0 + MAT.x1) / 2, MAT.z0, mw, Math.PI / 2], [(MAT.x0 + MAT.x1) / 2, MAT.z1, mw, Math.PI / 2]] as const) {
    kit.matte.add(box(0.1, 0.32, l), '#3f9fbd', M(ex, -0.16, ez, yaw));
    kit.shadows.quad(ex, ez, 2.2, l + 2, yaw, 0.4, BOARDS_Y + 0.03);
  }
  // the mural, joined up right round the room
  const geos: THREE.BufferGeometry[] = [];
  let run = 0;
  const wall = (len: number, x: number, z: number, ry: number): void => {
    const g = new THREE.PlaneGeometry(len, h), uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (run + uv.getX(i) * len) / MURAL_W);
    run += len;
    geos.push(g.applyMatrix4(M(x, h / 2, z, ry)));
  };
  wall(w, cx, z0, 0); wall(d, x1, cz, -Math.PI / 2); wall(w, cx, z1, Math.PI); wall(d, x0, cz, Math.PI / 2);
  const mural = muralTexture(kit.top ? 2048 : 1024);
  // half of its light is its own: the walls the sun does not reach stay as cheerful as the one it does
  const walls = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ map: mural, emissiveMap: mural, emissive: '#ffffff', emissiveIntensity: 0.58, color: '#959595' }));
  for (const g of geos) g.dispose();
  walls.name = 'walls';
  for (const [len, x, z, ry] of [[w, cx, z0 + 0.6, 0], [w, cx, z1 - 0.6, 0], [d, x0 + 0.6, cz, Math.PI / 2], [d, x1 - 0.6, cz, Math.PI / 2]] as const) {
    kit.paint.add(box(len, 4.2, 1.2), '#ffffff', M(x, 1.8, z, ry), TILE.paint);
    kit.paint.add(box(len, 0.7, 1.7), '#ffcf4a', M(x, 4.2, z, ry), TILE.paint);
    kit.shadows.quad(x, z, len, 7, ry, 0.45, BOARDS_Y + 0.03);
  }
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#eef7ff', roughness: 0.9 }));
  ceiling.position.set(cx, h, cz);
  ceiling.name = 'ceiling';
  for (const o of [floor, mat, walls, ceiling]) { o.updateMatrix(); o.matrixAutoUpdate = false; }
  return [floor, walls, mat, ceiling];
}

/** A low open shelf against a wall, `yaw` facing the room: painted boxes, each with books or a toy in it. */
function shelf(kit: Kit, x: number, z: number, yaw: number, cols: number, rows: number, seed: number): void {
  const C = 11, D = 8, rnd = mulberry32(seed), W = cols * C + 1, H = rows * C + 1;
  const back = ['#ff8a73', '#ffd15c', '#58c7b4', '#6fb4f4', '#b498ec'], at = (dx: number, y: number, dz: number, ry = 0, rz = 0): THREE.Matrix4 => M(x, 0, z, yaw).multiply(M(dx, y, dz, ry, 1, 1, 1, 0, rz));
  const P = (g: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.paint.add(g, c, m, TILE.paint);
  for (let c = 0; c <= cols; c++) P(box(1, H, D), '#dff1fa', at(c * C - W / 2 + 0.5, H / 2, 0));
  for (const e of [-1, 1]) for (let r = 0; r < rows; r++) kit.plastic.add(cyl(2.6, 2.6, 0.2, 16), back[(r * 2 + seed) % 5]!, at(e * (W / 2), (r + 0.5) * C + 0.5, 0, 0, Math.PI / 2));
  for (let r = 0; r <= rows; r++) P(box(W, 1, D), '#ffffff', at(0, r * C + 0.5, 0));
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const cx = (c + 0.5) * C - W / 2 + 0.5, y = r * C + 1, k = Math.floor(rnd() * 5);
    P(box(C - 1, C - 1, 0.4), back[(c * 2 + r * 3 + seed) % 5]!, at(cx, y + C / 2 - 0.5, -D / 2 + 0.4));
    if (k < 2) {
      for (let u = -4.4; u < 3.4;) { const t = 1 + rnd() * 1.1, hh = 6 + rnd() * 3; P(box(t - 0.12, hh, 5.5), BOOK_COLORS[Math.floor(rnd() * 7)]!, at(cx + u + t / 2, y + hh / 2, 0.4)); u += t; }
    } else if (k === 2) {
      kit.plastic.add(ball(3.4, 16, 12), ['#ff5470', '#2f9bff', '#ffb01f'][c % 3]!, at(cx, y + 3.4, 0.4));
      kit.plastic.add(cyl(3.46, 3.46, 0.9, 20), '#ffffff', at(cx, y + 3.4, 0.4, 0, 0.5));
    } else if (k === 3) {
      for (const [bx, by, col] of [[-2, 1.7, '#37c26a'], [1.8, 1.7, '#ff7a3d'], [0, 5.1, '#8f5bea']] as const) kit.plastic.add(rbox(3.3, 3.3, 3.3, 0.35), col, at(cx + bx, y + by, 0.4, bx * 0.1));
    } else { // a sitting bear
      const s = (g: THREE.BufferGeometry, col: string, m: THREE.Matrix4): void => kit.plush.add(g, col, m, TILE.plush);
      s(ball(2.5, 10, 7), '#c98b52', at(cx, y + 2.4, 0)); s(ball(1.9, 10, 7), '#c98b52', at(cx, y + 5.9, 0.4));
      for (const e of [-1, 1]) { s(ball(0.75, 8, 6), '#c98b52', at(cx + e * 1.5, y + 7.4, 0.3)); s(ball(1.1, 8, 6), '#e8bf8a', at(cx + e * 1.8, y + 1.2, 2.2)); kit.matte.add(ball(0.24, 6, 5), '#1d1a22', at(cx + e * 0.7, y + 6.2, 2.1)); }
      s(ball(0.85, 8, 6), '#e8bf8a', at(cx, y + 5.4, 2));
    }
  }
  kit.shadows.quad(x + Math.sin(yaw) * 2, z + Math.cos(yaw) * 2, W + 5, D + 8, yaw, 0.6, 0.03);
}

/** The door, a wardrobe with yellow doors, the radiator, shelves of toys along the walls. */
function buildFittings(kit: Kit): void {
  const { x0, x1, z0, z1 } = ROOM, P = (g: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.paint.add(g, c, m, TILE.paint);
  const dx = 46, dw = 42, dh = 100, dz = z1 - 0.8;
  P(box(dw, dh, 1.6), '#7fcfd6', M(dx, dh / 2, dz));
  for (const px of [-1, 1]) for (const [py, ph] of [[0.72, 0.38], [0.28, 0.36]] as const) P(rbox(dw * 0.36, dh * ph, 0.9, 0.3), '#a4e0e2', M(dx + px * dw * 0.22, dh * py, dz - 0.9));
  for (const s of [-1, 1]) P(box(3, dh + 3, 1.4), '#ffffff', M(dx + s * (dw / 2 + 1.5), (dh + 3) / 2, z1 - 1.2));
  kit.plastic.add(ball(1.5, 14, 10), '#ffd23a', M(dx - dw / 2 + 5, 46, dz - 2.2));
  // the wardrobe, clear of the last bend
  const wz = -6, ww = 46, wd = 20, wh = 84;
  P(box(wd, wh, ww), '#ffffff', M(x0 + wd / 2, wh / 2, wz));
  for (const s of [-1, 1]) { P(rbox(0.8, wh - 8, ww / 2 - 3, 0.3), '#ffcf5a', M(x0 + wd + 0.2, wh / 2 + 1, wz + s * ww / 4)); kit.plastic.add(ball(1.4, 12, 9), '#2f7fe0', M(x0 + wd + 1.6, wh * 0.45, wz + s * 3)); }
  kit.shadows.quad(x0 + wd / 2 + 2, wz, wd + 8, ww + 8, 0, 0.6, 0.03);
  // the radiator under the window
  const rx = WINDOW.x, rz = z0 + 3.5;
  for (let i = 0; i < 14; i++) P(box(2.3, 30, 3.4), '#ffffff', M(rx - 20 + i * 3.08, 25, rz));
  kit.shadows.quad(rx, rz + 2, 50, 8, 0, 0.4, BOARDS_Y + 0.04);
  shelf(kit, x1 - 5, -84, -Math.PI / 2, 5, 3, 5);
  shelf(kit, x0 + 5, -92, Math.PI / 2, 7, 2, 11);
  shelf(kit, -52, z1 - 5, Math.PI, 5, 2, 23);
  shelf(kit, 98, z1 - 5, Math.PI, 4, 2, 31);
  shelf(kit, -8, z0 + 5, 0, 6, 2, 47);
}

/** A striped play tent, a tower of rings, the train's wooden oval, stands for the crowd, the pinwheels' poles. */
function buildPlaces(kit: Kit, blocks: THREE.Matrix4[], blockUv: number[]): void {
  // the tent: eight cloth panels leaning on poles, two of them open as a door
  const tx = 64, tz = -44, R = 13, H = 27;
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2 + 0.2, a1 = ((i + 1) / 8) * Math.PI * 2 + 0.2, p = (a: number, r: number, y: number): number[] => [tx + Math.cos(a) * r, y, tz + Math.sin(a) * r];
    kit.wood.add(cyl(0.35, 0.35, H + 6, 7), '#e9c38c', new THREE.Matrix4().makeTranslation(tx + Math.cos(a0) * R * 0.44, (H + 2) / 2, tz + Math.sin(a0) * R * 0.44).multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-Math.cos(a0) * R, H, -Math.sin(a0) * R).normalize()))), -TILE.wood);
    const door = i === 2;
    for (let b = 0; b < 5; b++) { // bands up the panel
      const y0 = (b / 5) * H, y1 = ((b + 1) / 5) * H, r0 = R * (1 - (b / 5) * 0.93), r1 = R * (1 - ((b + 1) / 5) * 0.93);
      if (door && b < 3) continue;
      const g = new THREE.BufferGeometry(), A = p(a0, r0, y0), B = p(a1, r0, y0), C = p(a1, r1, y1), D = p(a0, r1, y1);
      g.setAttribute('position', new THREE.Float32BufferAttribute([...A, ...C, ...B, ...A, ...D, ...C, ...A, ...B, ...C, ...A, ...C, ...D], 3));
      kit.fabric.add(g, b % 2 ? '#ffffff' : i % 2 ? '#ff6f91' : '#ff8fa8', undefined, TILE.fabric);
    }
  }
  kit.shadows.quad(tx, tz, R * 2.7, R * 2.7, 0, 0.6);
  // the rings on their post, inside the train's oval
  const rx = OVAL.x - 8, rz = OVAL.z;
  kit.wood.add(cyl(5.4, 5.8, 1.4, 28), '#e9c38c', M(rx, 0.7, rz), TILE.wood);
  ['#8f5bea', '#2f9bff', '#37c26a', '#ffd23a', '#ff8a1f', '#ff4f5e'].forEach((c, i) => kit.plastic.add(new THREE.TorusGeometry(4.4 - i * 0.5, 1.35, 7, 18), c, M(rx, 2.6 + i * 2.35, rz, 0, 1, 1, 1, Math.PI / 2)));
  kit.plastic.add(ball(1.9, 16, 12), '#ff4f5e', M(rx, 17.2, rz));
  kit.shadows.quad(rx, rz, 17, 17, 0, 0.6);
  // a castle of blocks beside it
  const cx = OVAL.x + 10, cz = OVAL.z, B = BLOCK;
  const put = (x: number, y: number, z: number, k: number, yaw = 0): void => { blocks.push(M(x, B / 2 + y * B, z, yaw)); blockUv.push(((k % 8) + 8) % 8); };
  for (const [ix, iz, n] of [[-2, -2, 4], [2, -2, 4], [-2, 2, 4], [2, 2, 4], [0, -2, 2], [0, 2, 1], [-2, 0, 2], [2, 0, 2], [0, 0, 6], [-1, -2, 2], [1, -2, 2], [-1, 2, 2], [1, 2, 2]] as const) for (let k = 0; k < n; k++) put(cx + ix * B, k, cz + iz * B, k * 3 + ix + iz * 2, 0.03 * k);
  for (const [ix, iz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) kit.plastic.add(new THREE.ConeGeometry(1.9, 3, 20), '#ff4f5e', M(cx + ix * B, 4 * B + 1.5, cz + iz * B));
  kit.plastic.add(new THREE.ConeGeometry(1.9, 3.4, 20), '#2f7fe0', M(cx, 6 * B + 1.7, cz));
  kit.shadows.quad(cx, cz, 17, 17, 0, 0.65);
  // the oval: a flat beech track with two grooves
  const N = 72, ring = (r0: number, r1: number, y0: number, y1: number, c: string): void => {
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, nx = Math.cos(a) / OVAL.rx, nz = Math.sin(a) / OVAL.rz, l = Math.hypot(nx, nz), x = OVAL.x + Math.cos(a) * OVAL.rx, z = OVAL.z + Math.sin(a) * OVAL.rz;
      pos.push(x + (nx / l) * r0, y0, z + (nz / l) * r0, x + (nx / l) * r1, y1, z + (nz / l) * r1);
      if (i) { const o = i * 2; idx.push(o - 2, o, o - 1, o - 1, o, o + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    kit.wood.add(g, c, undefined, TILE.wood);
  };
  ring(-2.3, 2.3, 0.55, 0.55, '#f0cd98'); ring(2.3, 2.3, 0.55, 0, '#d9ac6e'); ring(-2.3, -2.3, 0, 0.55, '#d9ac6e');
  for (const r of [-1.45, 1.45]) ring(r - 0.25, r + 0.25, 0.57, 0.57, '#a8743c');
  const pts = Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * Math.PI * 2, l = Math.hypot(Math.cos(a) / OVAL.rx, Math.sin(a) / OVAL.rz); return { x: OVAL.x + Math.cos(a) * OVAL.rx, y: 0.03, z: OVAL.z + Math.sin(a) * OVAL.rz, rx: Math.cos(a) / OVAL.rx / l, rz: Math.sin(a) / OVAL.rz / l }; });
  kit.shadows.ribbon(pts, 3.7, 0.5);
  // the stands: two painted steps
  STANDS.forEach((st, i) => {
    const m = (y: number, z: number): THREE.Matrix4 => M(st.x, 0, st.z, st.yaw).multiply(M(0, y, z));
    const c = ['#2f7fe0', '#ff6f91', '#37b98a', '#8f5bea'][i % 4]!;
    kit.paint.add(rbox(st.w, STEP_Y[0], 6, 0.25), c, m(STEP_Y[0] / 2, 0), TILE.paint);
    kit.paint.add(rbox(st.w, STEP_Y[1], 3, 0.25), c, m(STEP_Y[1] / 2, -1.6), TILE.paint);
    for (const [y, z] of [[STEP_Y[0], 1.35], [STEP_Y[1], -1.6]] as const) kit.paint.add(box(st.w - 0.6, 0.12, 2.4), '#fff3dc', m(y, z), TILE.paint);
    kit.shadows.quad(st.x, st.z, st.w + 5, 11, st.yaw, 0.65);
  });
  for (const w of PINWHEELS) {
    kit.plastic.add(cyl(0.2, 0.24, POLE_H, 8), '#fff3dc', M(w.x, POLE_H / 2, w.z));
    kit.plastic.add(cyl(1.1, 1.4, 0.7, 10), TRIM_MAGENTA, M(w.x, 0.35, w.z));
    kit.shadows.quad(w.x, w.z, 4.6, 4.6, 0, 0.55);
  }
}

/** The strings of flags: along the table's sides, over the road, and between poles by the bends. */
function buntingStrings(kit: Kit): FlagString[] {
  const out: FlagString[] = [[15, 17, 8, 77, 17, 8, 3.2], [15, 17, 40, 77, 17, 40, 3.2], [15, 18, 8, 15, 18, 40, 3.4]];
  const over = (s: number, h: number, sag: number): void => flagsOver(kit, s, h, sag, out);
  over(LENGTH - 34, 10.5, 2.4); over(96, 10.5, 2.4); over(206, 11, 2.4); over(330, 11, 2.4); over(424, 10.5, 2.4); over(472, 10.5, 2.4); over(668, 10.5, 2.4); over(712, 10.5, 2.4);
  return out;
}

/** Loose toys beside the road and over the mat: little heaps of blocks, balls, pencils, books. */
function buildProps(kit: Kit, blocks: THREE.Matrix4[], blockUv: number[]): void {
  const rnd = mulberry32(77);
  const clearOf = (x: number, z: number, r: number): boolean => {
    for (let s = 0; s < LENGTH; s += 3) { const p = pointAt(s); if (Math.hypot(p.x - x, p.z - z) < halfWidthAt(s) + r + 1.6) return false; }
    const near = (ax: number, az: number, q: number): boolean => Math.hypot(x - ax, z - az) < q + r;
    const table = x > TABLE.x0 - 2 && x < TABLE.x1 + 2 && z > TABLE.z0 - 18 && z < TABLE.z1 + 2;
    const oval = Math.hypot((x - OVAL.x) / (OVAL.rx + 5 + r), (z - OVAL.z) / (OVAL.rz + 5 + r)) < 1;
    return !table && !oval && !near(CHEST.x, CHEST.z, 10) && !near(64, -44, 14) && !STANDS.some((s) => near(s.x, s.z, 8)) && !PINWHEELS.some((s) => near(s.x, s.z, 2))
      && !(x < ROOM.x0 + 24 && z > -34 && z < 22) && x > ROOM.x0 + 11 + r && x < ROOM.x1 - 12 - r && z > ROOM.z0 + 11 + r && z < ROOM.z1 - 11 - r;
  };
  const balls = ['#ff4f5e', '#2f9bff', '#ffd23a', '#37c26a', '#ff8fbe', '#8f5bea'];
  // something every few lengths on either side of the road
  let n = 0;
  for (let s = 14; s < LENGTH - 6; s += 11) for (const side of [-1, 1]) {
    const p = offsetPoint(s + rnd() * 6, side * (halfWidthAt(s) + 4.2 + rnd() * 5));
    if (bridgeRise(s) > 0.1 || inSection({ from: TUNNEL_S.from - 4, to: TUNNEL_S.to + 4 }, s) || !clearOf(p.x, p.z, 2)) continue;
    const kind = n++ % 3, yaw = rnd() * 3;
    if (kind === 0) { // a heap of blocks
      for (const [dx, y, dz] of [[-1.35, 0, 0], [1.4, 0, 0.3], [0, 1, 0.1]] as const) { blocks.push(M(p.x + dx * Math.cos(yaw), BLOCK / 2 + y * BLOCK, p.z + dz - dx * Math.sin(yaw), yaw + y * 0.5 + dx * 0.1)); blockUv.push(Math.floor(rnd() * 8)); }
      kit.shadows.quad(p.x, p.z, 7.4, 4.8, yaw, 0.6);
    } else if (kind === 1) { // two balls
      const r = 1.5 + rnd() * 0.8, k = Math.floor(rnd() * 6);
      kit.plastic.add(ball(r, 13, 8), balls[k]!, M(p.x, r, p.z)); kit.shadows.quad(p.x, p.z, r * 3, r * 3, 0, 0.7);
      const q = { x: p.x + Math.cos(yaw) * 3.4, z: p.z + Math.sin(yaw) * 3.4 };
      if (clearOf(q.x, q.z, 1)) { kit.plastic.add(ball(1.1, 11, 7), balls[(k + 2) % 6]!, M(q.x, 1.1, q.z)); kit.shadows.quad(q.x, q.z, 3.4, 3.4, 0, 0.7); }
    } else { blocks.push(M(p.x, BLOCK / 2, p.z, yaw)); blockUv.push(Math.floor(rnd() * 8)); kit.shadows.quad(p.x, p.z, BLOCK * 2, BLOCK * 2, yaw, 0.6); }
  }
  // towers in the infield
  for (const [x, z, h] of [[-30, -100, 5], [-24, -96, 3], [36, -112, 6], [-46, -76, 4], [84, -72, 4], [30, -128, 3], [-40, -128, 5]] as const) {
    if (!clearOf(x, z, 2)) continue;
    for (let k = 0; k < h; k++) { blocks.push(M(x, BLOCK / 2 + k * BLOCK, z, k * 0.35)); blockUv.push((k * 3 + 1) % 8); }
    kit.shadows.quad(x, z, BLOCK * 2.4, BLOCK * 2.4, 0, 0.6);
  }
  const cols = ['#ffcf3a', '#ff4f5e', '#37c26a', '#2f7fe0', '#8f5bea', '#ff8a1f'];
  for (let i = 0, k = 0; i < 300 && k < 8; i++) {
    const x = -70 + rnd() * 170, z = -150 + rnd() * 170;
    if (clearOf(x, z, 6)) pencil(kit, x, z, rnd() * Math.PI, cols[k++ % cols.length]!);
  }
  for (const [bx, bz, h] of [[-42, -108, 5], [34, -140, 4], [80, -84, 4], [-12, -76, 3]] as const) {
    if (!clearOf(bx, bz, 8)) continue;
    for (let k = 0, y = 0; k < h; k++) { const t = 1.4 + (k % 2) * 0.5; book(kit, bx + (k % 2) * 0.8, y, bz - k * 0.5, 0.3 + k * 0.21, 15, 11, t, BOOK_COLORS[Math.abs(k * 2 + bx) % BOOK_COLORS.length]!); y += t; }
    kit.shadows.quad(bx, bz, 19, 15, 0.4, 0.6);
  }
}

/** The whole playroom and circuit. `top` buys clear coats, fabric sheen and bigger pictures. */
export function buildPlayroom(anisotropy: number, top = false, motion = 1): Place {
  const group = new THREE.Group();
  group.name = 'kartPlayroom';
  const kit = newKit(top);
  const blocks: THREE.Matrix4[] = [], blockUv: number[] = [];
  const shell = buildShell(kit, anisotropy);
  buildFittings(kit);
  const win = buildWindow(kit);
  // the window of the toy track's evening, turned to a fresh morning; its light on the floor gentler
  const view = win.find((o) => o.name === 'windowView')!.material as THREE.MeshBasicMaterial;
  view.map?.dispose();
  view.map = morningViewTexture();
  view.color.setScalar(top ? 1.5 : 1.1);
  (win.find((o) => o.name === 'sunPatch')!.material as THREE.MeshBasicMaterial).color.setRGB(0.42, 0.36, 0.22);
  const deck = buildTrackPieces(kit, anisotropy);
  const paint = buildPaint({ splitArrows: 134 });
  const pads = buildPads(top);
  const arch = buildArch(kit);
  buildBoards(kit, { bounds: ROOM, skip: [{ from: SLALOM_S.from, to: SLALOM_S.to + 4 }, { from: BRIDGE_S.from - 4, to: BRIDGE_S.to + 4 }] });
  buildTable(kit);
  buildChest(kit, blocks, blockUv);
  buildBookBridge(kit);
  const tunnel = buildTunnel(kit);
  buildSlalom(kit, blocks, blockUv);
  const giant = buildBall(kit);
  buildPlaces(kit, blocks, blockUv);
  buildProps(kit, blocks, blockUv);
  const life = new Life(top, buntingStrings(kit), motion);
  const blockMesh = blockInstances(blocks, blockUv.map((t) => ((Math.round(t) % 8) + 8) % 8));
  if (!top) { // the same blocks with a single bevel
    const g = rbox(BLOCK, BLOCK, BLOCK, 0.16);
    g.setAttribute('tile', blockMesh.geometry.getAttribute('tile'));
    blockMesh.geometry.dispose();
    blockMesh.geometry = g;
  }
  group.add(...shell, kit.shadows.mesh(), ...win, deck, paint, pads, ...arch, tunnel, giant, blockMesh, life.group, ...kitMeshes(kit));
  let steamT = 0;
  return {
    group, padMat: pads.material, look: DAY, lampAt: new THREE.Vector3(TABLE.x0 + 14, TABLE.top + 16, TABLE.z0 + 8),
    update(dt, karts, sparks) {
      // steam from the toy train's funnel
      steamT -= dt;
      if (steamT <= 0) { const f = life.funnel; steamT = 0.3; sparks.emit(PUFF, f.x, f.y, f.z, 0, 3, 0, 1, 1, 1, 0.75, 0.9, 1.5, -1, 1, 1.4); }
      life.update(dt, karts);
    },
    dispose: () => life.dispose(),
  };
}
