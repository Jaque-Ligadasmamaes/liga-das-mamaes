import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { M, ball, box, cyl, plasticMaterial, withMaps, type Kit } from '../stunt/scenery';
import { DECK_PIECE, RAIL_YELLOW, TRIM_MAGENTA, chequerTexture, stripeTexture } from '../stunt/textures';
import { boostMaterial, kartDeckMaps } from './art';
import { GRID } from './sim';
import {
  DECK_Y, HALF_WIDTH, LENGTH, PADS, RAIL_H, RAMP_DROP, curvatureAt, cuts, edgeAt, hangs, headingAt, inSection, islandAt, islandMid, leftAt,
  offsetPoint, pointAt, ramps, riseAt, surfaceY, type Section,
} from './track';
import { CUT_LANE } from './tracks';
import type { FlagString } from './life';

/**
 * The road itself, the same family look in every place: the orange deck of toy track with blue sides and
 * feet, its rails, what is painted on it (edge lines, kerbs, the grid, gold arrows into a shortcut, stripes
 * up a ramp), lit boost pads, chevron boards outside the bends, the start arch, strings of flags. All of it
 * from the circuit in use (track.ts).
 */

/** A rounded box with a single bevel: a third of the shared ones' triangles, and there are hundreds. */
export const rbox = (w: number, h: number, d: number, r = 0.3): THREE.BufferGeometry => new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
export const CREAM = '#fff3dc';
const RAIL_T = 0.4;
const STEP = 1;

interface Edge { from: (s: number) => number; to: (s: number) => number }

/** A strip of deck between two laterals (functions of s), following the surface (bank and bridge). */
function deckStrip(e: Edge, holes: readonly Section[], pos: number[], uv: number[], idx: number[]): void {
  let prev = -1;
  const n = Math.ceil(LENGTH / STEP);
  for (let i = 0; i <= n; i++) {
    const s = Math.min(i * STEP, LENGTH);
    const a = e.from(s), b = e.to(s);
    if (b - a < 0.05 || holes.some((h) => inSection(h, s))) { prev = -1; continue; }
    const row = pos.length / 3;
    for (const lat of [a, b]) {
      const p = offsetPoint(s, lat);
      pos.push(p.x, surfaceY(s, lat), p.z);
      uv.push((lat + HALF_WIDTH) / (2 * HALF_WIDTH), s / DECK_PIECE);
    }
    if (prev >= 0) idx.push(prev, row, prev + 1, prev + 1, row, row + 1);
    prev = row;
  }
}

/** A ribbon along an edge with a cross profile: [lateral offset (outwards), height over the surface] pairs. */
function edgeRibbon(lat: (s: number) => number, out: number, prof: Array<[number, number]>, bottom: (s: number, y: number) => number): THREE.BufferGeometry[] {
  const geos: THREE.BufferGeometry[] = [];
  for (let k = 0; k + 1 < prof.length; k++) {
    const pos: number[] = [], idx: number[] = [];
    let prev = -1;
    const n = Math.ceil(LENGTH / STEP);
    for (let i = 0; i <= n; i++) {
      const s = Math.min(i * STEP, LENGTH);
      const l0 = lat(s);
      if (!Number.isFinite(l0)) { prev = -1; continue; }
      const row = pos.length / 3;
      for (const [o, hgt] of [prof[k]!, prof[k + 1]!]) {
        const l = l0 + out * o;
        const p = offsetPoint(s, l);
        const ySurf = surfaceY(s, l0);
        const y = hgt === -Infinity ? bottom(s, ySurf) : ySurf + hgt;
        pos.push(p.x, y, p.z);
      }
      if (prev >= 0) {
        // wound so the faces look out of the profile
        if (out > 0) idx.push(prev, prev + 1, row, prev + 1, row + 1, row);
        else idx.push(prev, row, prev + 1, prev + 1, row, row + 1);
      }
      prev = row;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    geos.push(g);
  }
  return geos;
}

/** The deck (textured), its rails and blue sides, the blue clips and feet, the footprint shadow. */
export function buildTrackPieces(kit: Kit, anisotropy: number, holes: readonly Section[] = []): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  deckStrip({ from: (s) => -edgeAt(s, -1), to: (s) => islandMid(s) - islandAt(s) }, holes, pos, uv, idx);
  deckStrip({ from: (s) => islandMid(s) + islandAt(s), to: (s) => edgeAt(s, 1) }, holes, pos, uv, idx);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.getAttribute('normal').getY(0) < 0) {
    const ix = g.getIndex()!.array as Uint16Array | Uint32Array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]!; ix[i + 1] = ix[i + 2]!; ix[i + 2] = t; }
    g.computeVertexNormals();
  }
  const deck = new THREE.Mesh(g, withMaps(plasticMaterial(kit.top, { roughness: 1 }), kartDeckMaps(anisotropy), 0.6));
  deck.name = 'kartDeck';
  deck.matrixAutoUpdate = false;

  // the rails: an orange kerb with a lighter rounded cap, the blue side panel under it down to the floor
  const T = RAIL_T, H = RAIL_H;
  const toFloor = (s: number, y: number): number => (hangs(s) ? y - 0.9 : 0);
  const rail = (lat: (s: number) => number, out: 1 | -1): void => {
    const [inner, cap, outer] = edgeRibbon(lat, out, [[0, 0], [0, H], [T, H], [T, -0.05]], toFloor);
    kit.plastic.add(inner!, '#ff7a1e');
    kit.plastic.add(cap!, '#ffa85a');
    kit.plastic.add(outer!, '#ff7a1e');
    const [skirt] = edgeRibbon(lat, out, [[T, -0.05], [T, -Infinity]], toFloor);
    kit.plastic.add(skirt!, TRIM_MAGENTA);
  };
  rail((s) => edgeAt(s, 1), 1);
  rail((s) => -edgeAt(s, -1), -1);
  // round the ball's island: rails on both banks of it
  const isl = (sign: 1 | -1) => (s: number): number => (islandAt(s) > 0.3 ? islandMid(s) + sign * islandAt(s) : NaN);
  rail(isl(1), -1);
  rail(isl(-1), 1);

  // blue clips joining the track pieces, hugging both rails
  for (let s = DECK_PIECE / 2; s < LENGTH; s += DECK_PIECE) {
    const yaw = headingAt(s);
    for (const side of [-1, 1]) {
      const lat = side * (edgeAt(s, side) + T / 2);
      const p = offsetPoint(s, lat);
      const y = surfaceY(s, lat);
      kit.plastic.add(rbox(0.75, H + 0.35, 1.3, 0.12), TRIM_MAGENTA, M(p.x, y + (H + 0.35) / 2 - 0.2, p.z, yaw));
    }
  }
  // the footprint of the track on the floor
  const pts: Array<{ x: number; y: number; z: number; rx: number; rz: number }> = [];
  for (let s = 0; s <= LENGTH; s += 2) {
    const p = pointAt(s), n = leftAt(s);
    if (hangs(s) && riseAt(s) > 0.5) {
      if (pts.length > 1) kit.shadows.ribbon(pts, HALF_WIDTH + 2.6, 0.75);
      pts.length = 0;
      continue;
    }
    pts.push({ x: p.x, y: 0.03, z: p.z, rx: -n.x, rz: -n.z });
  }
  if (pts.length > 1) kit.shadows.ribbon(pts, HALF_WIDTH + 2.6, 0.75);
  return deck;
}

/** Boost pads: lit plates on the deck, following its surface, with room round each for its glow. */
const PAD_MARGIN = 0.9;
export function buildPads(top: boolean): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const geos: THREE.BufferGeometry[] = [];
  for (const p of PADS) {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const rows = 7, L = p.length + 2 * PAD_MARGIN, W = p.half + PAD_MARGIN;
    for (let r = 0; r <= rows; r++) {
      const v = r / rows, s = p.s - PAD_MARGIN + v * L;
      for (const e of [-1, 1]) {
        const lat = p.lateral + e * W, q = offsetPoint(s, lat);
        pos.push(q.x, surfaceY(s, lat) + 0.05, q.z);
        uv.push(0.5 - (e * W) / (2 * p.half), 0.5 + ((v - 0.5) * L) / p.length);
      }
      if (r > 0) { const a = (r - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    geos.push(g);
  }
  const mesh = new THREE.Mesh(mergeGeometries(geos), boostMaterial(top));
  for (const g of geos) g.dispose();
  mesh.name = 'boostPads';
  mesh.renderOrder = 1;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/** A bend sharp enough for a kerb inside it, and for the striped rail and the boards outside. */
const KERB_AT = 0.02, SHARP_AT = 0.036;

/** What is painted on the road and its rails, all one mesh lying a hair over the deck. */
export function buildPaint(opts: { sharp?: number; splitArrows?: number } = {}): THREE.Mesh {
  const SHARP = opts.sharp ?? SHARP_AT;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const cream = new THREE.Color(CREAM), blue = new THREE.Color(TRIM_MAGENTA), white = new THREE.Color('#ffffff'), c = new THREE.Color();
  const point = (s: number, lat: number, up: number, k: THREE.Color): void => { const p = offsetPoint(s, lat); pos.push(p.x, surfaceY(s, lat) + up, p.z); col.push(k.r, k.g, k.b); };
  /** A patch of road between two laterals and two s. */
  const patch = (s0: number, s1: number, a: number, b: number, k: THREE.Color, up = 0.025): void => {
    const o = pos.length / 3;
    point(s0, a, up, k); point(s0, b, up, k); point(s1, a, up, k); point(s1, b, up, k);
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  };
  const kerb = (s: number): number => { const k = curvatureAt(s); return Math.abs(k) > KERB_AT && islandAt(s) === 0 ? Math.sign(k) : 0; };
  // the edge lines (they give way to the kerbs)
  for (let s = 0; s < LENGTH; s += 2) {
    const e = Math.min(LENGTH, s + 2);
    for (const side of [-1, 1]) {
      if (kerb(s) === side || kerb(e) === side) continue;
      const w0 = edgeAt(s, side) - 0.42, w1 = edgeAt(e, side) - 0.42, o = pos.length / 3;
      point(s, side * w0, 0.02, cream); point(s, side * (w0 - 0.2), 0.02, cream); point(e, side * w1, 0.02, cream); point(e, side * (w1 - 0.2), 0.02, cream);
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  }
  // the kerbs inside the bends, white and blue, tapering in at both ends
  const B = 1.6;
  for (let i = 0; i * B < LENGTH - B; i++) {
    const s = i * B, side = kerb(s + B / 2);
    if (side) {
      const w = 0.45 + 0.75 * Math.min(1, (Math.abs(curvatureAt(s + B / 2)) - KERB_AT) / 0.018), hw = edgeAt(s, side);
      patch(s, s + B, side * (hw - 0.02), side * (hw - 0.02 - w), i % 2 ? white : blue, 0.045);
    }
    // the rail outside a sharp bend: the same blocks standing up
    const k = curvatureAt(s + B / 2);
    if (Math.abs(k) > SHARP) {
      const out = -Math.sign(k), kk = Math.floor(i / 2) % 2 ? white : blue, o = pos.length / 3, l0 = out * (edgeAt(s, out) - 0.04), l1 = out * (edgeAt(s + B, out) - 0.04);
      point(s, l0, 0.06, kk); point(s, l0, RAIL_H - 0.04, kk); point(s + B, l1, 0.06, kk); point(s + B, l1, RAIL_H - 0.04, kk);
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  }
  // the grid: a bracket at each place
  for (const g of GRID) {
    patch(g.s + 1.95, g.s + 2.2, g.lat - 1.35, g.lat + 1.35, cream);
    for (const e of [-1, 1]) patch(g.s + 0.6, g.s + 1.95, g.lat + e * 1.35, g.lat + e * 1.12, cream);
  }
  // arrows of light orange before the line, and either side of the island's nose
  c.set('#ffd9a0');
  if (opts.splitArrows !== undefined) for (let k = 0; k < 3; k++) for (const e of [-1, 1]) {
    const s = opts.splitArrows + k * 2.2, o = pos.length / 3;   // two ways round the ball
    point(s, e * 1.2, 0.03, c); point(s, e * 2, 0.03, c); point(s + 2.4, e * 2.7, 0.03, c); point(s + 2.4, e * 3.5, 0.03, c);
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  /** An arrowhead lying on the road at (s, lat), pointing on and `lean` sideways per unit. */
  const chevron = (s: number, lat: number, half: number, len: number, k: THREE.Color, lean = 0, up = 0.035): void => {
    for (const e of [-1, 1]) {
      const o = pos.length / 3;
      point(s + half * 0.8, lat + lean * half * 0.8, up, k); point(s + half * 0.8 + len, lat + lean * (half * 0.8 + len), up, k);
      point(s, lat + e * half, up, k); point(s + len, lat + e * half + lean * len, up, k);
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  };
  // a shortcut: gold arrows leading off the road into its lane, and along it
  const gold = new THREE.Color('#ffe14a');
  for (const w of cuts()) {
    const lane = w.cut * CUT_LANE, from = w.sec.from - 15;
    for (let k = 0; k < 4; k++) { const u = k / 3.2, lat = w.cut * 3.2 + (lane - w.cut * 3.2) * Math.min(1, u) ** 1.2; chevron(from + k * 4.6, lat, 1.35, 1.5, gold, w.cut * 0.42); }
    for (let s = w.sec.from + 8; s < w.sec.to - 3; s += 7.5) chevron(s, lane, 1.25, 1.3, gold);
  }
  // a ramp: bold stripes up its face, a line at the lip
  for (const r of ramps()) {
    const up = r.to - RAMP_DROP;
    for (const [k, c2] of [[0, white], [1, blue], [2, white]] as const) chevron(r.from + 1 + k * 3.1, 0, 3.4, 1.25, c2);
    for (let i = 0; i < 10; i++) patch(up - 0.75, up - 0.05, -4.9 + i * 0.98, -4.9 + (i + 1) * 0.98, i % 2 ? blue : white, 0.05);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  // lit as the deck is: the patches are wound either way, so their normals are set, not worked out
  const nor = new Float32Array(pos.length);
  for (let i = 0; i < nor.length; i += 3) nor[i + 1] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  (m.material as THREE.MeshLambertMaterial).onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );'); };
  m.name = 'trackPaint';
  m.matrixAutoUpdate = false;
  return m;
}

/** Boards outside each sharp bend, chevrons on them pointing the way it goes: three along the bend, facing the drivers. */
export function buildBoards(kit: Kit, opts: { sharp?: number; skip?: readonly Section[]; bounds?: { x0: number; x1: number; z0: number; z1: number } } = {}): void {
  const SHARP = opts.sharp ?? SHARP_AT, B = opts.bounds;
  let last = -99;
  for (let s = 60; s < LENGTH - 20; s++) {
    const k = curvatureAt(s);
    if (Math.abs(k) < SHARP || Math.abs(k) < Math.abs(curvatureAt(s - 1)) || Math.abs(k) < Math.abs(curvatureAt(s + 1))) continue;
    if (s - last < 24 || opts.skip?.some((sec) => inSection(sec, s))) continue;
    last = s;
    const turn = Math.sign(k), out = -turn;
    for (const ds of [-6, 2.5, 11]) {
      const at = s + ds, lat = out * (edgeAt(at, out) + 2.6), p = offsetPoint(at, lat), from = pointAt(at - 20);
      if (riseAt(at) > 0.2 || (B && (p.x < B.x0 + 3 || p.x > B.x1 - 3 || p.z < B.z0 + 3 || p.z > B.z1 - 3))) continue;
      const yaw = Math.atan2(from.x - p.x, from.z - p.z), Y = 3.5, m = (x: number, y: number, z: number, rz = 0, sx = 1): THREE.Matrix4 => M(p.x, Y, p.z, yaw).multiply(M(x, y, z, 0, sx, 1, 1, 0, rz));
      kit.plastic.add(rbox(5.6, 3.3, 0.5, 0.2), CREAM, m(0, 0, 0));
      kit.plastic.add(box(5.1, 2.8, 0.6), TRIM_MAGENTA, m(0, 0, 0));
      // seen from the front the board's +x is on the viewer's right; a left bend points left
      for (const cx of [-1.25, 0.2, 1.65]) for (const e of [-1, 1]) {
        kit.plastic.add(box(1.5, 0.55, 0.12), '#ffd23a', m(-turn * (cx - 0.2), e * 0.46, 0.34, turn * e * 0.86));
      }
      for (const e of [-1, 1]) kit.plastic.add(cyl(0.22, 0.22, 2.2, 8), RAIL_YELLOW, m(e * 1.8, -2.5, 0));
      kit.plastic.add(rbox(5.2, 0.6, 1.8, 0.2), TRIM_MAGENTA, m(0, -3.2, 0));
      kit.shadows.quad(p.x, p.z, 8, 4.4, yaw, 0.6);
    }
  }
}

/** The start arch: two stout striped towers on stepped blue feet, a chequered bow over the road, a gold star, bulbs. */
export function buildArch(kit: Kit): THREE.Mesh[] {
  const s = 0, f = pointAt(s), n = leftAt(s), yaw = headingAt(s);
  const half = HALF_WIDTH + 2.4, h = 9.6, rise = 5.2;
  const parts: THREE.BufferGeometry[] = [];
  const P = (g: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.plastic.add(g, c, m);
  for (const side of [-1, 1]) {
    const g = cyl(1.35, 1.35, h, 22);
    const uvs = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) * 2, uvs.getY(i) * h / 4);
    const x = f.x + n.x * side * half, z = f.z + n.z * side * half;
    g.applyMatrix4(M(x, h / 2, z));
    parts.push(g.toNonIndexed());
    g.dispose();
    P(cyl(2.7, 2.9, 0.9, 28), TRIM_MAGENTA, M(x, 0.45, z));
    P(cyl(2.0, 2.2, 0.9, 28), '#ffd23a', M(x, 1.3, z));
    P(cyl(1.95, 1.6, 0.9, 28), TRIM_MAGENTA, M(x, h + 0.2, z));
    // a finial: a ball on a cone, a pennant over it
    P(new THREE.ConeGeometry(1.75, 2.6, 24), RAIL_YELLOW, M(x + n.x * side * 0.6, h + 1.9, z + n.z * side * 0.6));
    P(ball(0.62, 14, 10), '#ffd23a', M(x + n.x * side * 0.6, h + 3.4, z + n.z * side * 0.6));
    kit.shadows.quad(x, z, 8.5, 8.5, 0, 0.65);
  }
  const posts = new THREE.Mesh(mergeGeometries(parts), plasticMaterial(kit.top, { map: stripeTexture(), roughness: 0.35 }));
  for (const p of parts) p.dispose();
  posts.name = 'archPosts';
  // the bow: a chequered ribbon bent over the road, both faces, edged with blue tubes
  const frame = M(f.x, h - 0.6, f.z, yaw), N = 28, W = 3.1, bow = (a: number, r: number): [number, number] => [Math.cos(a) * (half + r), Math.sin(a) * (rise + r)];
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const z of [0.55, -0.55]) for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI, o = pos.length / 3;
    for (const [r, v] of [[-W / 2, 0], [W / 2, 1]] as const) { const [x, y] = bow(a, r); pos.push(x, y, z); uv.push(i / N, v); }
    if (i > 0) { if (z > 0) idx.push(o - 2, o - 1, o, o - 1, o + 1, o); else idx.push(o - 2, o, o - 1, o - 1, o, o + 1); }
  }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  bg.setIndex(idx);
  bg.applyMatrix4(frame);
  bg.computeVertexNormals();
  const banner = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ map: chequerTexture(20, 3), roughness: 0.6, side: THREE.DoubleSide }));
  banner.name = 'archBanner';
  for (const r of [-W / 2, W / 2]) {
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => { const [x, y] = bow((i / 12) * Math.PI, r); return new THREE.Vector3(x, y, 0); }));
    P(new THREE.TubeGeometry(curve, 26, 0.62, 8), r < 0 ? TRIM_MAGENTA : RAIL_YELLOW, frame);
  }
  // bulbs along the bow's lower edge, and the star on top
  for (let i = 1; i < 12; i++) { const [x, y] = bow((i / 12) * Math.PI, -W / 2); for (const e of [-1, 1]) P(ball(0.34, 6, 4), '#fff2b8', frame.clone().multiply(M(x, y, e * 0.62))); }
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? 1.15 : 2.35; if (i) star.lineTo(Math.cos(a) * q, Math.sin(a) * q); else star.moveTo(0, q); }
  P(new THREE.ExtrudeGeometry(star, { depth: 0.7, bevelEnabled: true, bevelSize: 0.2, bevelThickness: 0.2, bevelSegments: 2 }).translate(0, 0, -0.35), '#ffc81f', frame.clone().multiply(M(0, rise + W / 2 + 1.9, 0)));
  const line = new THREE.Mesh(new THREE.PlaneGeometry(2 * HALF_WIDTH, 2.4).rotateX(-Math.PI / 2).rotateY(yaw), new THREE.MeshStandardMaterial({ map: chequerTexture(12, 3), roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2 }));
  line.position.set(f.x, DECK_Y + 0.02, f.z);
  line.name = 'finishLine';
  const out = [posts, banner, line];
  for (const o of out) { o.updateMatrix(); o.matrixAutoUpdate = false; }
  return out;
}

/** A string of flags over the road between two poles; where it hangs goes into `out`. */
export function flagsOver(kit: Kit, s: number, h: number, sag: number, out: FlagString[]): void {
  const a = offsetPoint(s, edgeAt(s, 1) + 2.2), b = offsetPoint(s, -edgeAt(s, -1) - 2.2);
  for (const p of [a, b]) {
    kit.plastic.add(cyl(0.3, 0.36, h, 8), CREAM, M(p.x, h / 2, p.z));
    kit.plastic.add(cyl(1.2, 1.5, 0.7, 9), TRIM_MAGENTA, M(p.x, 0.35, p.z));
    kit.plastic.add(ball(0.6, 8, 6), '#ffd23a', M(p.x, h + 0.4, p.z));
    kit.shadows.quad(p.x, p.z, 4.6, 4.6, 0, 0.5);
  }
  out.push([a.x, h, a.z, b.x, h, b.z, sag]);
}
