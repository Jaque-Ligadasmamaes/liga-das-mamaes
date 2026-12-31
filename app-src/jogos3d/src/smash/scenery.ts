import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../drag/textures';
import {
  BOOK_COLORS, M, ROOM, TILE, blockInstances, book, box, buildBed, buildFittings, buildRoomShell, buildToyBox, buildWindow, cyl, ball,
  kitMeshes, newKit, pencil, plasticMaterial, rbox, type Kit,
} from '../stunt/scenery';
import { DECK_PIECE, RAIL_YELLOW, TRIM_MAGENTA, deckMaps, stripeTexture } from '../stunt/textures';
import { RAIL_H } from '../stunt/track';
import { ARENA, BLOCK, LANE, RAMP, START_Z, deckY } from './layout';

/**
 * The playroom round the destruction arena, from the same family as the toy track's bedroom (the
 * same oak floor, braided rug, walls, window light, bed, wardrobe and toy box, shared code): a long
 * run-up of orange toy track with blue sides, a blue launch ramp with an orange deck, and a fenced
 * target zone on the rug. Static things are merged per material; the whole room is a couple of dozen
 * draw calls.
 */

export interface Arena {
  group: THREE.Group;
  /** Where the desk-lamp-like warm light sits on the top tier (over the toy box corner). */
  lampAt: THREE.Vector3;
}

const DECK_D = 0.5;
const LANES = 3; // three track lanes side by side make the run-up

/** The lane and the ramp's deck: one strip following deckY, three printed lanes across. */
function buildDeck(anisotropy: number): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const x0 = LANE.x - LANE.half, x1 = LANE.x + LANE.half;
  let row = 0;
  for (let z = LANE.z0; z <= RAMP.lipZ + 1e-6; z += z >= RAMP.z0 ? 0.5 : 4) {
    const y = deckY(z);
    pos.push(x0, y, z, x1, y, z);
    uv.push(LANES, z / DECK_PIECE, 0, z / DECK_PIECE);
    if (row > 0) { const a = (row - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    row++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.getAttribute('normal').getY(0) < 0) { // wind it upwards, whatever the order above
    const ix = g.getIndex()!.array as Uint16Array | Uint32Array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]!; ix[i + 1] = ix[i + 2]!; ix[i + 2] = t; }
    g.computeVertexNormals();
  }
  const maps = deckMaps(anisotropy);
  const mat = new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap ?? null, roughnessMap: maps.roughnessMap ?? null, roughness: 1, metalness: 0 });
  if (maps.normalMap) mat.normalScale.set(0.6, 0.6);
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'deck';
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/** Rails, the lane's body, the ramp's blue wedge and its supports, the start gate's feet. */
function buildLaneBody(kit: Kit): void {
  const x0 = LANE.x - LANE.half, x1 = LANE.x + LANE.half, w = x1 - x0;
  // the flat run: an orange body under the deck, rails along both edges, two thin dividers between the lanes
  const flatLen = RAMP.z0 - LANE.z0, fz = (LANE.z0 + RAMP.z0) / 2;
  kit.plastic.add(box(w + 0.8, LANE.deckY - 0.02, flatLen), '#c94e08', M(LANE.x, (LANE.deckY - 0.02) / 2, fz));
  for (const s of [-1, 1]) kit.plastic.add(rbox(0.5, RAIL_H + 0.4, flatLen, 0.12), RAIL_YELLOW, M(LANE.x + s * (LANE.half + 0.15), LANE.deckY + (RAIL_H - 0.4) / 2 + 0.2, fz));
  for (const s of [-1, 1]) kit.shadows.quad(LANE.x + s * (LANE.half + 1.2), fz, 2.6, flatLen, 0, 0.45);
  // the ramp: rails and a blue body following the curve, in short straight pieces
  const n = 24, dz = (RAMP.lipZ - RAMP.z0) / n;
  for (let i = 0; i < n; i++) {
    const za = RAMP.z0 + i * dz, zb = za + dz, ya = deckY(za), yb = deckY(zb);
    const len = Math.hypot(dz, yb - ya), pitch = Math.atan2(yb - ya, dz), zm = (za + zb) / 2, ym = (ya + yb) / 2;
    for (const s of [-1, 1]) kit.plastic.add(box(0.5, RAIL_H + 0.4, len + 0.04), RAIL_YELLOW, M(LANE.x + s * (LANE.half + 0.15), ym + (RAIL_H - 0.4) / 2 + 0.2, zm, 0, 1, 1, 1, -pitch));
    kit.plastic.add(box(w + 0.8, DECK_D, len + 0.04), '#c94e08', M(LANE.x, ym - DECK_D / 2 - 0.02, zm, 0, 1, 1, 1, -pitch));
  }
  // the wedge under the ramp: blue side panels, a blue back at the lip
  const shape = new THREE.Shape();
  shape.moveTo(RAMP.z0, 0);
  for (let z = RAMP.z0; z <= RAMP.lipZ + 1e-6; z += 1) shape.lineTo(z, deckY(z) - DECK_D - 0.02);
  shape.lineTo(RAMP.lipZ, 0);
  shape.closePath();
  const wedge = new THREE.ExtrudeGeometry(shape, { depth: w + 0.6, bevelEnabled: false, curveSegments: 4 });
  // shape x -> world z, shape y -> world y, extrusion -> world -x (a proper rotation: no mirroring)
  wedge.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(x1 + 0.3, 0, 0));
  kit.plastic.add(wedge, TRIM_MAGENTA);
  // round blue feet under the wedge and an orange lip edge
  for (const s of [-1, 1]) for (const z of [RAMP.z0 + 4, (RAMP.z0 + RAMP.lipZ) / 2, RAMP.lipZ - 1.2]) {
    kit.plastic.add(cyl(1.3, 1.5, 0.4, 18), TRIM_MAGENTA, M(LANE.x + s * (LANE.half - 0.8), 0.2, z));
  }
  kit.plastic.add(rbox(w + 1.2, 0.5, 0.7, 0.2), RAIL_YELLOW, M(LANE.x, deckY(RAMP.lipZ) - 0.2, RAMP.lipZ - 0.2));
  kit.shadows.quad(LANE.x, (RAMP.z0 + RAMP.lipZ) / 2, w + 5, RAMP.lipZ - RAMP.z0 + 3, 0, 0.6);
}

/** The fence round the target zone: low blue barriers with orange caps on round posts. */
function buildFence(kit: Kit): void {
  const { x0, x1, z0, z1, fenceH } = ARENA;
  const side = (ax: number, az: number, bx: number, bz: number): void => {
    const len = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2;
    kit.plastic.add(rbox(0.7, fenceH, len, 0.2), TRIM_MAGENTA, M(mx, fenceH / 2, mz, yaw));
    kit.plastic.add(rbox(1.0, 0.5, len + 0.4, 0.2), RAIL_YELLOW, M(mx, fenceH + 0.2, mz, yaw));
    const posts = Math.max(1, Math.round(len / 12));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
      kit.plastic.add(cyl(0.75, 0.85, fenceH + 1, 16), RAIL_YELLOW, M(px, (fenceH + 1) / 2, pz));
      kit.plastic.add(cyl(1.4, 1.6, 0.4, 18), TRIM_MAGENTA, M(px, 0.2, pz));
      kit.plastic.add(ball(0.9, 14, 10), '#ffd23a', M(px, fenceH + 1.2, pz));
    }
    kit.shadows.ribbon([
      { x: ax, y: 0.11, z: az, rx: Math.cos(yaw), rz: -Math.sin(yaw) },
      { x: bx, y: 0.11, z: bz, rx: Math.cos(yaw), rz: -Math.sin(yaw) },
    ], 2.2, 0.5);
  };
  // the near side leaves a gap the width of the lane, under the flight off the ramp
  const gx0 = LANE.x - LANE.half - 2, gx1 = LANE.x + LANE.half + 2;
  side(x0, z0, gx0, z0);
  side(gx1, z0, x1, z0);
  side(x1, z0, x1, z1);
  side(x1, z1, x0, z1);
  side(x0, z1, x0, z0);
}

/** The start gate over the lane: striped posts, a striped banner, blue feet. */
function buildGate(kit: Kit): THREE.Mesh[] {
  const mat = plasticMaterial(kit.top, { map: stripeTexture(), roughness: 0.35 });
  const z = START_Z + 3, span = 2 * LANE.half + 3, h = 9;
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const g = cyl(0.7, 0.7, h, 16);
    const uvs = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uvs.count; i++) uvs.setY(i, uvs.getY(i) * h / 3);
    g.applyMatrix4(M(LANE.x + s * span / 2, h / 2, z));
    parts.push(g.toNonIndexed());
    g.dispose();
    kit.plastic.add(cyl(2, 2.2, 0.6, 20), TRIM_MAGENTA, M(LANE.x + s * span / 2, 0.3, z));
    kit.plastic.add(ball(1.2, 14, 10), '#f5c63a', M(LANE.x + s * span / 2, h + 0.6, z));
    kit.shadows.quad(LANE.x + s * span / 2, z, 6, 6, 0, 0.5);
  }
  const posts = new THREE.Mesh(mergeGeometries(parts), mat);
  for (const p of parts) p.dispose();
  posts.name = 'gatePosts';
  const banner = new THREE.Mesh(box(span, 2, 0.4).applyMatrix4(M(LANE.x, h - 1, z)), mat);
  banner.name = 'gateBanner';
  for (const o of [posts, banner]) { o.updateMatrix(); o.matrixAutoUpdate = false; }
  return [posts, banner];
}

/** Loose toys round the room, away from the lane and the arena: blocks, pencils, a heap of books. */
function buildProps(kit: Kit, blocks: THREE.Matrix4[], blockUv: number[]): void {
  const rnd = mulberry32(31);
  const clear = (x: number, z: number, r: number): boolean => {
    const inArena = x > ARENA.x0 - r - 3 && x < ARENA.x1 + r + 3 && z > ARENA.z0 - r - 3 && z < ARENA.z1 + r + 3;
    const onLane = Math.abs(x - LANE.x) < LANE.half + r + 4 && z < RAMP.lipZ + 2 && z > LANE.z0 - 6;
    const bed = x > -90 && x < -30 && z > -156 && z < -38;
    const toyBox = Math.hypot(x - 104, z + 138) < 24;
    const wardrobe = x < ROOM.x0 + 34 && z > -40 && z < 26;
    return !inArena && !onLane && !bed && !toyBox && !wardrobe;
  };
  let placed = 0;
  for (let i = 0; i < 300 && placed < 22; i++) {
    const x = ROOM.x0 + 10 + rnd() * (ROOM.x1 - ROOM.x0 - 20), z = ROOM.z0 + 10 + rnd() * (ROOM.z1 - ROOM.z0 - 20);
    if (!clear(x, z, 2)) continue;
    const yaw = rnd() * Math.PI;
    blocks.push(M(x, BLOCK / 2, z, yaw));
    blockUv.push(Math.floor(rnd() * 8));
    kit.shadows.quad(x, z, BLOCK * 1.9, BLOCK * 1.9, yaw, 0.55);
    placed++;
  }
  // two little towers by the lane, for scale
  for (const [x, z] of [[LANE.x + LANE.half + 7, -110], [LANE.x - LANE.half - 9, -96]] as const) {
    for (let k = 0; k < 3; k++) { blocks.push(M(x, BLOCK / 2 + k * BLOCK, z, k * 0.35)); blockUv.push((k * 3 + 1) % 8); }
    kit.shadows.quad(x, z, BLOCK * 2.2, BLOCK * 2.2, 0, 0.55);
  }
  const cols = ['#f5c63a', '#e8473c', '#3cb465', '#2f7fe0', '#9a5bd6'];
  let pencils = 0;
  for (let i = 0; i < 200 && pencils < 6; i++) {
    const x = -70 + rnd() * 180, z = -160 + rnd() * 200;
    if (!clear(x, z, 6)) continue;
    pencil(kit, x, z, rnd() * Math.PI, cols[pencils % cols.length]!);
    pencils++;
  }
  // a heap of picture books near the run-up
  const bx = LANE.x + LANE.half + 16, bz = -128;
  let y = 0;
  for (let k = 0; k < 4; k++) {
    const t = 1.6 + (k % 2) * 0.4;
    book(kit, bx + (k % 2) * 0.8, y, bz - k * 0.5, 0.2 + k * 0.17, 16, 12, t, BOOK_COLORS[(k * 2 + 1) % BOOK_COLORS.length]!);
    y += t;
  }
  kit.shadows.quad(bx, bz, 20, 16, 0.3, 0.55);
}

/** The whole static playroom and arena. `top` buys clear coats, fabric sheen and the big floor texture. */
export function buildArena(anisotropy: number, top = false): Arena {
  const group = new THREE.Group();
  group.name = 'playroom';
  const kit = newKit(top);
  const blocks: THREE.Matrix4[] = [], blockUv: number[] = [];
  const shell = buildRoomShell(anisotropy, kit);
  buildFittings(kit);
  const quilt = buildBed(kit);
  const win = buildWindow(kit);
  buildToyBox(kit, blocks, blockUv);
  const deck = buildDeck(anisotropy);
  buildLaneBody(kit);
  buildFence(kit);
  const gate = buildGate(kit);
  buildProps(kit, blocks, blockUv);
  const blockMesh = blockInstances(blocks, blockUv);
  group.add(...shell, kit.shadows.mesh(), quilt, ...win, deck, ...gate, blockMesh, ...kitMeshes(kit));
  return { group, lampAt: new THREE.Vector3(96, 40, -120) };
}
