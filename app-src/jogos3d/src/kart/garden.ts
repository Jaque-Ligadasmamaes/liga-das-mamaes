import * as THREE from 'three';
import { fbm, hash, mulberry32, paintedTexture } from '../drag/textures';
import { TILE, box, kitMeshes, newKit, type Kit } from '../stunt/scenery';
import { surfaceMaps } from '../stunt/textures';
import { buildBunting, type FlagString } from './life';
import { PUFF } from './particles';
import type { Look, Place } from './place';
import { Crowd, Flora, GLOSS, M, Movers, SOFT, ball, cyl, grass, ground, horizon, offRoad, roadside, tube, type Seat, type Tuft } from './props';
import { buildArch, buildBoards, buildPads, buildPaint, buildTrackPieces, flagsOver, rbox } from './road';
import { LENGTH, cuts, headingAt, inSection, islandAt, islandMid, leftAt, offsetPoint, place, pointAt, riseAt, surfaceY } from './track';
import { CUT_LANE } from './tracks';

/**
 * The back garden on a fresh morning, seen from a toy kart: grass and flowers taller than the drivers, a
 * picnic on a checked blanket with everybody watching from it, a green hose looped into a tunnel over the
 * road, a toppled flowerpot as the shortcut, a molehill with its mole, a vegetable patch, the apple tree.
 * The set piece is the sprinkler: its jets sweep round over the road under a rainbow.
 */
const LOOK: Look = {
  background: '#8fd0f2', fog: { near: 170, far: 620, color: '#cdeedd' },
  hemi: { sky: '#d9f1ff', ground: '#b8d987', lite: 1.35, top: 0.95 },
  sun: { color: '#fff1cf', lite: 2.7, top: 3.1, dir: new THREE.Vector3(0.62, -1, -0.5).normalize(), target: { x: 0, z: -60 } },
  env: { x: 20, y: 9, z: -20, intensity: 0.8 },
  lamp: { color: '#fff0c8', power: 0.01, reach: 10 },
};
const BLANKET = { x: 38, z: -5, w: 58, d: 42, yaw: 0.06 };
const CAN = { x: -52, z: -125 }, TREE = { x: 14, z: -120 }, SPRINKLER = { x: 50, z: -136 };

function lawnTexture(size: number): THREE.Texture {
  return surfaceMaps(size, size, (x, y, u, v, o) => {
    const a = fbm(u, v, 6, 6, 4, 11), b = fbm(u, v, 60, 60, 2, 12), stripe = Math.sin(u * Math.PI * 4) > 0 ? 0.05 : 0, k = a * 0.5 + b * 0.5;
    o.r = 0.30 + k * 0.24 + stripe; o.g = 0.60 + k * 0.24 + stripe; o.b = 0.20 + k * 0.10;
    if (hash(x >> 1, y >> 1, 13) > 0.985) { o.r += 0.16; o.g += 0.14; }
  }, { after: (g, w, h) => {
    // short blades and clover, painted over
    const r = mulberry32(14);
    for (let i = 0; i < w * 5; i++) { const x = r() * w, y = r() * h, l = 3 + r() * 6; g.strokeStyle = r() > 0.5 ? 'rgba(190,235,110,0.28)' : 'rgba(30,110,50,0.26)'; g.lineWidth = 1 + r(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 5, y - l); g.stroke(); }
    for (let i = 0; i < 70; i++) { const x = r() * w, y = r() * h, s = 2.5 + r() * 2.5; g.fillStyle = 'rgba(45,140,70,0.55)'; for (let p = 0; p < 3; p++) { const a = (p / 3) * 6.28; g.beginPath(); g.arc(x + Math.cos(a) * s, y + Math.sin(a) * s, s, 0, 7); g.fill(); } }
  } }).map;
}

function gardenHorizon(g: CanvasRenderingContext2D, w: number, h: number): void {
  const k = w / 2048, sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#3f9fe4'); sky.addColorStop(0.45, '#8fd0f2'); sky.addColorStop(0.75, '#d8f1ee'); sky.addColorStop(1, '#fdf3cf');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const r = mulberry32(21);
  for (let i = 0; i < 11; i++) {
    const x = ((i + r() * 0.7) / 11) * w, y = h * (0.16 + r() * 0.34), s = (16 + r() * 26) * k;
    for (const d of [-w, 0, w]) for (const [f, dy] of [['#d3ecf6', 0.18], ['#ffffff', 0]] as const) { g.fillStyle = f; g.beginPath(); for (const [px, py, q] of [[-1.5, 0.1, 0.6], [-0.7, -0.4, 0.86], [0.25, -0.62, 1], [1.05, -0.2, 0.78], [1.7, 0.14, 0.5]] as const) { g.moveTo(x + d + (px + q) * s, y + (py + dy) * s); g.arc(x + d + px * s, y + (py + dy) * s, q * s, 0, 7); } g.fill(); }
  }
  // far trees, layer on layer, and the house among them
  for (const [base, c, l, n, q] of [[0.80, '#8fc9a0', '#b3deae', 34, 54], [0.88, '#5fb075', '#8fd08a', 26, 66], [0.97, '#3f965a', '#6fbf68', 22, 72]] as const) {
    if (base === 0.88) {
      const x = w * 0.3, y = h * 0.9, u = 46 * k;
      g.fillStyle = '#fff2dc'; g.fillRect(x, y - 4.2 * u, 6 * u, 5 * u);
      g.fillStyle = '#e8604c'; g.beginPath(); g.moveTo(x - u * 0.6, y - 4.1 * u); g.lineTo(x + 3 * u, y - 7 * u); g.lineTo(x + 6.6 * u, y - 4.1 * u); g.fill();
      for (const [a, b] of [[1, 3], [3.8, 3]] as const) { g.fillStyle = '#ffffff'; g.fillRect(x + a * u, y - b * u, 1.3 * u, 1.5 * u); g.fillStyle = '#78c3ea'; g.fillRect(x + (a + 0.14) * u, y - (b - 0.14) * u, 1.02 * u, 1.22 * u); }
    }
    for (let i = 0; i < n; i++) { const x = ((i + r() * 0.8) / n) * w, R = (q + r() * 30) * k, y = h * base + r() * 14 * k; for (const d of [-w, 0, w]) { g.fillStyle = c; g.beginPath(); g.arc(x + d, y, R, 0, 7); g.fill(); g.fillStyle = l; g.beginPath(); g.arc(x + d - R * 0.28, y - R * 0.34, R * 0.5, 0, 7); g.fill(); } }
  }
  g.fillStyle = '#3f965a'; g.fillRect(0, h * 0.97, w, h * 0.03);
}

/** Checked cloth, its fringe, and the picnic on it. */
function buildPicnic(kit: Kit): THREE.Mesh {
  const { x, z, w, d, yaw } = BLANKET, at = (dx: number, y: number, dz: number, ry = 0, rx = 0, rz = 0): THREE.Matrix4 => M(x, 0, z, yaw).multiply(M(dx, y, dz, ry, 1, 1, 1, rx, rz));
  const tex = paintedTexture(256, 256, (g, s) => {
    const n = 4, q = s / n;
    g.fillStyle = '#fffaf0'; g.fillRect(0, 0, s, s);
    g.fillStyle = 'rgba(235,52,62,0.55)';
    for (let i = 0; i < n; i += 2) { g.fillRect(i * q, 0, q, s); g.fillRect(0, i * q, s, q); }
    g.globalAlpha = 0.07; g.fillStyle = '#400'; for (let i = 0; i < s; i += 3) { g.fillRect(i, 0, 1, s); g.fillRect(0, i, s, 1); }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(w / 20, d / 20); tex.anisotropy = 4;
  const g = new THREE.PlaneGeometry(w, d, 20, 14).rotateX(-Math.PI / 2), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, 0.22 + 0.16 * Math.sin(p.getX(i) * 0.35) * Math.sin(p.getZ(i) * 0.42 + 1) + 0.1);
  g.computeVertexNormals();
  const cloth = new THREE.Mesh(g.applyMatrix4(M(x, 0, z, yaw)), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  cloth.name = 'rug'; cloth.matrixAutoUpdate = false;
  kit.shadows.quad(x, z, w + 4, d + 4, yaw, 0.55, 0.05);
  const P = (geo: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.plastic.add(geo, c, m), T = (geo: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.matte.add(geo, c, m);
  // the basket: woven sides, a lid ajar, a hoop of a handle, a cloth peeping out
  kit.fabric.add(cyl(8.6, 7.2, 9, 20), '#d79a55', at(-6, 4.8, -9), TILE.fabric);
  for (const y of [1.2, 5, 9]) kit.wood.add(new THREE.TorusGeometry(y === 1.2 ? 7.4 : y === 5 ? 8 : 8.7, 0.45, 6, 28), '#b9763a', at(-6, y + 0.2, -9, 0, Math.PI / 2), TILE.wood);
  kit.wood.add(new THREE.TorusGeometry(8.4, 0.6, 8, 24, Math.PI), '#b9763a', at(-6, 9, -9, 0.5), TILE.wood);
  kit.fabric.add(ball(7.4, 14, 6), '#ff8fa8', at(-6, 8, -9, 0).multiply(M(0, 0, 0, 0, 1, 0.34, 1)), TILE.fabric);
  for (const [a, c] of [[0.4, '#e8322e'], [2.2, '#f4c430'], [4.1, '#7cc23c']] as const) P(ball(2.3, 14, 10), c, at(-6 + Math.cos(a) * 3.4, 10.4, -9 + Math.sin(a) * 3.2));
  // watermelon: two wedges
  for (const [dx, dz, ry] of [[10, -10, 0.5], [15.5, -4, 1.9]] as const) {
    const wedge = (r: number, t: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, t, 22, 1, false, 0, Math.PI).rotateX(Math.PI / 2);
    P(wedge(6, 3), '#2e9b45', at(dx, 0.6, dz, ry)); P(wedge(5.55, 3.05), '#f3fbe0', at(dx, 0.62, dz, ry)); P(wedge(5.1, 3.12), '#ff4a55', at(dx, 0.66, dz, ry));
    for (let i = 0; i < 7; i++) for (const e of [-1, 1]) { const a = 0.35 + (i / 6) * 2.4, q = i % 2 ? 3.7 : 2.6; T(ball(0.26, 5, 4), '#2a1a20', at(dx, 0.66, dz, ry).multiply(M(Math.cos(a) * q, Math.sin(a) * q, e * 1.57))); }
  }
  // juice, plates with sandwiches, cupcakes
  P(cyl(2.4, 2.6, 8, 18), '#ff9d2e', at(-19, 4.4, -12)); P(cyl(1.1, 2.4, 2, 18), '#ffd9a0', at(-19, 9.4, -12)); P(cyl(1.3, 1.3, 1.4, 14), '#2f7fe0', at(-19, 11, -12));
  P(cyl(0.22, 0.22, 7, 6), '#ff5c93', at(-18.6, 13, -12, 0, 0, -0.2));
  for (const [dx, dz] of [[-21, 6], [4, 9]] as const) {
    P(cyl(5, 3.6, 0.7, 26), '#ffffff', at(dx, 0.75, dz)); P(cyl(4.1, 4.1, 0.2, 26), '#8fd0f0', at(dx, 1.06, dz));
    for (const [k, ry] of [[-1.5, 0.3], [1.6, 2.3]] as const) for (const [y, t, c] of [[1.6, 0.9, '#e9b566'], [2.2, 0.35, '#7cc23c'], [2.5, 0.3, '#ff5a48'], [3.1, 0.9, '#f0c27a']] as const) T(new THREE.CylinderGeometry(2.7, 2.7, t, 3), c, at(dx + k, y, dz + k * 0.4, ry));
  }
  for (const [dx, dz, c] of [[17, 8, '#ff8fbe'], [21.5, 11, '#8fd6ff'], [22, 5, '#fff2b0']] as const) { T(cyl(2, 1.5, 2.2, 14), '#c98850', at(dx, 1.5, dz)); P(ball(2.2, 14, 9), c, at(dx, 2.9, dz).multiply(M(0, 0, 0, 0, 1, 0.75, 1))); P(ball(0.6, 8, 6), '#e8322e', at(dx, 4.8, dz)); }
  for (const [dx, dz, r] of [[-6, -9, 22], [13, -7, 16], [-19, -12, 8], [-21, 6, 12], [4, 9, 12], [20, 8, 12]] as const) { const q = new THREE.Vector3(dx, 0, dz).applyMatrix4(M(x, 0, z, yaw)); kit.shadows.quad(q.x, q.z, r, r, yaw, 0.45, 0.5); }
  return cloth;
}

/** Fence, watering can, hose, pot, molehill, vegetables, toadstools, the tree. */
function buildThings(kit: Kit, flora: Flora): void {
  const P = (g: THREE.BufferGeometry, c: string, m?: THREE.Matrix4): void => kit.plastic.add(g, c, m), T = (g: THREE.BufferGeometry, c: string, m?: THREE.Matrix4): void => kit.matte.add(g, c, m);
  const W = (g: THREE.BufferGeometry, c: string, m?: THREE.Matrix4, v = false): void => kit.wood.add(g, c, m, v ? -TILE.wood : TILE.wood);
  // the fence all round: white pickets on two rails
  const X0 = -112, X1 = 140, Z0 = -188, Z1 = 62, sides = [[X0, Z0, X1, Z0], [X1, Z0, X1, Z1], [X1, Z1, X0, Z1], [X0, Z1, X0, Z0]] as const;
  sides.forEach(([ax, az, bx, bz]) => {
    const L = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(-(bz - az), bx - ax), n = Math.round(L / 13);
    for (const y of [9, 25]) kit.paint.add(box(L, 3, 1.4), '#dfe9ee', M((ax + bx) / 2, y, (az + bz) / 2, yaw), TILE.paint);
    for (let i = 0; i <= n; i++) { const u = i / n, x = ax + (bx - ax) * u, z = az + (bz - az) * u, h = 33 + hash(i, ax | 0, 3) * 2; kit.paint.add(rbox(9, h, 1.6, 0.4), '#ffffff', M(x, h / 2, z, yaw), TILE.paint); kit.paint.add(new THREE.CylinderGeometry(0.1, 6.36, 6, 4).rotateY(Math.PI / 4), '#ffffff', M(x, h + 3, z, yaw, 1, 1, 0.18), TILE.paint); }
    kit.shadows.quad((ax + bx) / 2, (az + bz) / 2, L, 12, yaw, 0.5, 0.05);
  });
  // round green bushes along it
  const br = mulberry32(88);
  sides.forEach(([ax, az, bx, bz]) => { const L = Math.hypot(bx - ax, bz - az), nx = (bz - az) / L, nz = -(bx - ax) / L; for (let u = 0.03; u < 0.98; u += (20 + br() * 16) / L) { const q = 7 + br() * 6, x = ax + (bx - ax) * u - nx * -7, z = az + (bz - az) * u - nz * -7; if (offRoad(x, z) < q + 2) continue; T(new THREE.IcosahedronGeometry(q, 1), ['#4fae4a', '#3f9a48', '#67bf55'][Math.floor(br() * 3)]!, M(x, q * 0.45, z, br() * 6, 1.25, 0.95, 1)); for (let i = 0; i < 4; i++) { const a = br() * 6.3, b = 0.4 + br() * 0.7; T(new THREE.IcosahedronGeometry(0.9, 0), ['#ffffff', '#ff8fb4', '#ffd84a'][i % 3]!, M(x + Math.cos(a) * Math.sin(b) * q * 1.2, q * 0.45 + Math.cos(b) * q * 0.95, z + Math.sin(a) * Math.sin(b) * q)); } } });
  // the watering can in the hairpin
  const c = CAN, cy = -0.5, at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): THREE.Matrix4 => M(c.x, 0, c.z, cy).multiply(M(x, y, z, ry, 1, 1, 1, rx, rz));
  P(cyl(8.4, 9, 15, 30), '#2f86e8', at(0, 7.6, 0)); P(cyl(6, 8.4, 2.4, 30), '#2f86e8', at(0, 16.2, 0)); T(cyl(5.4, 5.4, 0.3, 24), '#123a70', at(0, 17.3, 0));
  for (const y of [1, 14.6]) P(new THREE.TorusGeometry(y > 5 ? 8.5 : 9.1, 0.6, 8, 32), '#ffd23a', at(0, y, 0, 0, Math.PI / 2));
  P(cyl(1.3, 2.3, 19, 14), '#2f86e8', at(13.4, 11, 0, 0, 0, -0.85)); P(cyl(4.2, 1.7, 3.4, 20), '#ffd23a', at(21, 17.6, 0, 0, 0, -0.85));
  P(new THREE.TorusGeometry(7, 1, 9, 26, Math.PI * 1.15), '#ffd23a', at(-8.6, 10, 0, 0, 0, Math.PI * 0.42)); P(new THREE.TorusGeometry(5.6, 0.9, 9, 22, Math.PI), '#ffd23a', at(0, 16.5, 0, Math.PI / 2));
  // a daisy on its side
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28; P(ball(1.5, 8, 6), '#ffffff', at(Math.cos(a) * 2.6, 8 + Math.sin(a) * 2.6, 8.75).multiply(M(0, 0, 0, 0, 1, 1, 0.3))); }
  P(ball(1.6, 10, 8), '#ffd23a', at(0, 8, 8.95).multiply(M(0, 0, 0, 0, 1, 1, 0.45)));
  kit.shadows.quad(c.x, c.z, 25, 25, 0, 0.75, 0.05);
  // the hose: loops over the road, its tail to the sprinkler one way and off to its reel the other
  const hose = place('hose'), pts: Array<[number, number, number]> = [], turns = 6;
  for (let i = 0; i <= turns * 14; i++) { const u = i / (turns * 14), s = hose.from + u * (hose.to - hose.from), a = u * turns * 6.283 - Math.PI / 2, q = offsetPoint(s, Math.cos(a) * 7.7); pts.push([q.x, 1 + Math.sin(a) * 7.9, q.z]); }
  P(tube(pts, 0.95, turns * 26, 8), '#25a845');
  const h0 = offsetPoint(hose.to, -9), tail: Array<[number, number, number]> = [[h0.x - 2, -0.6, h0.z], [h0.x + 5, 0.9, h0.z + 5], [-2, 0.9, -141], [14, 0.9, -146], [30, 0.9, -140], [42, 0.9, -141], [SPRINKLER.x, 0.9, SPRINKLER.z]];
  P(tube(tail, 0.95, 70, 7), '#25a845');
  // the flowerpot lying over the shortcut
  const w = cuts()[0]!, ms = (w.sec.from + w.sec.to) / 2, side = w.cut, m0 = offsetPoint(ms, side * CUT_LANE), yaw = headingAt(ms), LEN = 15;
  const pot = (g: THREE.BufferGeometry, col: string, dz: number): void => kit.matte.add(g, col, M(m0.x, 2.1, m0.z, yaw).multiply(M(-side * 0.35, 0, dz, 0, 1, 1, 1, Math.PI / 2)));
  const shell: THREE.Vector2[] = [[5, -LEN / 2], [6, LEN / 2 - 3.6], [6.9, LEN / 2 - 3.6], [7.1, LEN / 2], [6.3, LEN / 2], [6.1, LEN / 2 - 2], [4.6, -LEN / 2], [5, -LEN / 2]].map(([r, y]) => new THREE.Vector2(r!, y!));
  pot(new THREE.LatheGeometry(shell, 30), '#d9713f', 0);
  for (let i = 0; i < 9; i++) { const q = offsetPoint(ms + (i % 2 ? 1 : -1) * (LEN / 2 / 0.64 + 1 + (i % 3) * 2.4), side * (CUT_LANE + 5.2 + (i % 4))); T(ball(1.1 + (i % 3) * 0.5, 7, 5), i % 2 ? '#7a4a2c' : '#8d5836', M(q.x, 0.3, q.z, i)); }
  kit.shadows.quad(m0.x, m0.z, 15, 19, yaw, 0.7, 0.05);
  // the island and the middle of the bend: earth, thick with flowers
  const cols = ['#ff5a7a', '#ffd23a', '#ffffff', '#b06be8', '#ff8f2e'], r = mulberry32(41);
  for (let s = w.sec.from + 5; s < w.sec.to - 4; s += 2.6) {
    const isl = islandAt(s), p = offsetPoint(s, islandMid(s) + (r() - 0.5) * isl * 0.6);
    T(ball(1, 8, 5), '#8d5836', M(p.x, 0.1, p.z, r() * 3, isl * 0.85, 1.1, 2.2));
    if (s % 5 < 2.6) flora.tulip(p.x, p.z, 5 + r() * 2, cols[Math.floor(r() * 5)]!); else flora.daisy(p.x, p.z, 4.6 + r() * 1.6, cols[Math.floor(r() * 3)]!, '#ff9a1f', 8);
  }
  const bx = -46, bz = -6;
  T(cyl(17, 18, 1.1, 34), '#8d5836', M(bx, 0.5, bz)); kit.shadows.quad(bx, bz, 41, 41, 0, 0.55, 0.05);
  for (let i = 0; i < 26; i++) { const a = i * 2.4, q = 3.2 * Math.sqrt(i + 0.6); T(ball(1.2 + r(), 6, 4), r() > 0.5 ? '#7a4a2c' : '#9a6440', M(bx + Math.cos(a * 1.3) * q, 1, bz + Math.sin(a * 1.3) * q)); if (q > 6) flora.tulip(bx + Math.cos(a) * q, bz + Math.sin(a) * q, 8 + r() * 4, ['#ff4f6d', '#ff9a2e', '#ffd84a', '#c45cf0'][i % 4]!); }
  for (const [dx, dz, hh] of [[0, 0, 27], [-4.5, 3, 21], [4, 4.5, 23]] as const) flora.daisy(bx + dx, bz + dz, hh, '#ffc61f', '#6b3d1e', 16, hh * 0.24, hh * 0.12);
  // the molehill the road climbs over
  const hill = place('hill'), pos: number[] = [], idx: number[] = [], prof = [-15, -11, -7.4, -5.6, 0, 5.6, 7.4, 11, 15];
  let row = 0;
  for (let s = hill.from - 1; s <= hill.to + 1; s += 1.5, row++) prof.forEach((l, i) => {
    const q = offsetPoint(s, l), u = Math.min(1, Math.max(0, (15 - Math.abs(l)) / 8.6)), n = hash(row, i, 8) * 0.9;
    pos.push(q.x, Math.max(-0.2, (riseAt(s) + 0.1) * u ** 0.8 - 0.35 + (Math.abs(l) > 6 ? n : 0)), q.z);
    if (row > 0 && i > 0) { const o = row * 9 + i; idx.push(o - 10, o - 9, o - 1, o - 9, o, o - 1); }
  });
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setIndex(idx); hg.computeVertexNormals();
  if ((hg.getAttribute('normal').getY(40)) < 0) { hg.setIndex(idx.map((_, i) => idx[i - (i % 3) + [0, 2, 1][i % 3]!]!)); hg.computeVertexNormals(); }
  T(hg, '#855231');
  const mole = moleAt(); T(ball(4.6, 14, 7), '#7a4a2c', M(mole.x, 0, mole.z, 0, 1, 0.75, 1)); T(cyl(2.3, 2.7, 0.5, 14), '#4a2b18', M(mole.x, 3.35, mole.z)); kit.shadows.quad(mole.x, mole.z, 13, 13, 0, 0.6, 0.05);
  // the vegetable patch: rows of earth, carrots, cabbages, a pumpkin, a tin label with a carrot on it
  for (let row2 = 0; row2 < 3; row2++) {
    const x = 74 + row2 * 5.6;
    T(new THREE.CapsuleGeometry(1.9, 30, 3, 8).rotateX(Math.PI / 2), '#7a4a2c', M(x, 0, -12, 0, 1, 0.75, 1));
    for (let i = 0; i < 6; i++) {
      const z = -26 + i * 5.4;
      if (row2 === 1) { P(ball(2, 10, 8), '#a5dc6a', M(x, 2.1, z)); flora.leaves(x, 0.8, z, 4, 7, '#3f9a3f', '#b9ec86', 0.55); } else { P(cyl(1.1, 0.7, 2.4, 10), '#ff8420', M(x, 1.7, z)); flora.leaves(x, 2.7, z, 5, 6, '#2f8a3c', '#7fd24e', 0.14); }
    }
  }
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; P(ball(3, 8, 8), i % 2 ? '#ff8a1c' : '#ff7a10', M(78 + Math.cos(a) * 1.7, 2.9, 11 + Math.sin(a) * 1.7, 0, 0.8, 1, 0.8)); } P(cyl(0.5, 0.8, 2, 7), '#4c8a34', M(78, 6.2, 11, 0, 1, 1, 1, 0, 0.3)); kit.shadows.quad(78, 11, 13, 13, 0, 0.6, 0.05);
  kit.shadows.quad(79.6, -12, 22, 42, 0, 0.5, 0.05);
  // toadstools, stones
  const stool = (x: number, z: number, q: number, col = '#f03e36'): void => {
    T(new THREE.LatheGeometry([[0, 0], [1.5, 0], [1.1, 2], [0.95, 4.6], [0, 4.8]].map(([a, b]) => new THREE.Vector2(a!, b!)), 12), '#fff4e0', M(x, 0, z, 0, q, q, q));
    P(new THREE.SphereGeometry(3.4, 16, 7, 0, 6.3, 0, 1.75), col, M(x, 4 * q, z, 0, q, q * 0.86, q)); T(cyl(3, 0.9, 0.7, 16), '#ffe3cc', M(x, 4.1 * q, z, 0, q, q, q));
    for (const [a, b] of [[0, 0.1], [1, 0.8], [2.3, 0.75], [3.6, 0.85], [5, 0.7], [0.4, 1.35], [1.9, 1.3], [3.1, 1.35], [4.4, 1.3]] as const) T(ball(0.62, 6, 3), '#ffffff', M(x + Math.cos(a) * Math.sin(b) * 3.3 * q, (4 + Math.cos(b) * 3.3 * 0.86) * q, z + Math.sin(a) * Math.sin(b) * 3.3 * q, 0, q, q * 0.8, q));
    kit.shadows.quad(x, z, 9 * q, 9 * q, 0, 0.6, 0.05);
  };
  for (const [x, z, q, col] of [[-15, -72, 2.1, '#f03e36'], [-20, -67, 1.3, '#ff9a2e'], [22, -78, 2.3, '#f03e36'], [27, -70, 1.4, '#ff6fa0'], [34, -110, 1.7, '#f03e36'], [-28, -118, 2, '#ff9a2e'], [-90, -46, 2, '#f03e36'], [108, -70, 2.4, '#f03e36'], [112, -61, 1.4, '#ff9a2e'], [-24, -26, 1.5, '#ff6fa0'], [92, -160, 1.9, '#f03e36'], [-88, -164, 2.2, '#ff6fa0'], [-94, 26, 2.1, '#f03e36']] as const) if (offRoad(x, z) > 3.4 * q) stool(x, z, q, col);
  roadside(23, 2.6, 5, 61, (x, z, _s, _d, q) => { if (offRoad(x, z) < 2) return; for (let i = 0; i < 2; i++) T(ball(0.9 + q() * 1.1, 7, 4), ['#b9b4aa', '#d6d0c4'][i]!, M(x + i * 1.7 - 1.7, 0.4, z + q() * 2, q() * 3, 1.2, 0.7, 1)); });
  // the apple tree, its crown high over everything, a swing hanging from it
  const t = TREE;
  W(new THREE.LatheGeometry([[0, 0], [10, 0], [7, 4], [5.4, 14], [5, 40], [6.4, 58], [0, 58]].map(([a, b]) => new THREE.Vector2(a!, b!)), 14), '#a06a3c', M(t.x, -0.2, t.z), true);
  for (const [a, l] of [[0.6, 1], [2.6, 1.1], [4.4, 0.95]] as const) { P(new THREE.CapsuleGeometry(2, 11 * l, 3, 8).rotateZ(1.25), '#8a5a34', M(t.x + Math.cos(a) * 8.5, 1, t.z + Math.sin(a) * 8.5, -a)); W(cyl(1.6, 3, 30, 9), '#a06a3c', M(t.x + Math.cos(a) * 11, 60, t.z + Math.sin(a) * 11, -a, 1, 1, 1, 0, -0.95), true); }
  const g = ['#4fae4a', '#62c152', '#3f9a48', '#78cf5c'];
  for (let i = 0; i < 15; i++) { const a = i * 2.4, q = 8 * Math.sqrt(i); T(new THREE.IcosahedronGeometry(13 + (i % 3) * 3, 2), g[i % 4]!, M(t.x + Math.cos(a) * q, 74 + (i % 4) * 5 - q * 0.25, t.z + Math.sin(a) * q)); if (i > 2) P(ball(2, 10, 8), '#f0352f', M(t.x + Math.cos(a) * q * 1.1, 62 + (i % 4) * 3 - q * 0.18, t.z + Math.sin(a) * q * 1.1)); }
  for (const [x, z] of [[26, -108], [3, -106], [24, -131]] as const) { P(ball(2.6, 14, 10), '#f0352f', M(x, 2.5, z)); T(cyl(0.2, 0.25, 1.4, 5), '#6b3d1e', M(x, 5.4, z)); kit.shadows.quad(x, z, 8, 8, 0, 0.6, 0.05); }
  kit.shadows.quad(t.x, t.z, 74, 74, 0, 0.5, 0.05); kit.shadows.quad(t.x, t.z, 24, 24, 0, 0.7, 0.06);
  // the sprinkler's stand
  P(cyl(2.4, 3, 1, 18), '#ffd23a', M(SPRINKLER.x, 0.6, SPRINKLER.z)); P(cyl(0.7, 0.9, 4.4, 10), '#2f86e8', M(SPRINKLER.x, 3, SPRINKLER.z));
  for (let i = 0; i < 3; i++) P(cyl(0.35, 0.35, 8, 7), '#2f86e8', M(SPRINKLER.x + Math.cos(i * 2.1) * 2.4, 0.9, SPRINKLER.z + Math.sin(i * 2.1) * 2.4, -i * 2.1, 1, 1, 1, 0, 1.25));
  kit.shadows.quad(SPRINKLER.x, SPRINKLER.z, 14, 14, 0, 0.6, 0.05);
}
function moleAt(): { x: number; z: number } { const h = place('hill'), s = (h.from + h.to) / 2; return offsetPoint(s, 13); }

const DROPS = 330;
/** The jets: drops thrown from three turning nozzles, all worked out in the shader. */
function buildSpray(time: THREE.IUniform<number>): THREE.Points {
  const g = new THREE.BufferGeometry(), a = new Float32Array(DROPS * 3), r = mulberry32(9);
  for (let i = 0; i < DROPS; i++) a.set([i % 3, r(), r()], i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uTime: time, uAt: { value: new THREE.Vector3(SPRINKLER.x, 5.4, SPRINKLER.z) } }, transparent: true, depthWrite: false,
    vertexShader: `uniform float uTime; uniform vec3 uAt; varying float vA;
void main() {
  float life = 1.35, age = fract(uTime / life + position.y) * life, born = uTime - age;
  float a = position.x * 2.0944 - born * ${SPIN.toFixed(2)}, out_ = (17.0 + 3.0 * position.z) * age;
  vec3 p = uAt + vec3(cos(a) * out_, (17.0 + 2.0 * position.z) * age - 0.5 * 27.0 * age * age, sin(a) * out_);
  p.xz += (position.zy - 0.5) * age * 1.6;
  vA = (1.0 - smoothstep(1.0, 1.35, age)) * smoothstep(0.0, 0.08, age);
  vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = min(34.0, (0.42 + 0.5 * position.z + age * 0.35) * 420.0 / max(1.0, -mv.z));
}`,
    fragmentShader: `varying float vA; void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; float d = length(p); if (d > 1.0) discard; float s = smoothstep(0.6, 0.0, length(p - vec2(-0.3, -0.35))); gl_FragColor = vec4(mix(vec3(0.45, 0.78, 0.98), vec3(1.0), s), vA * (0.35 + 0.5 * d * d + s * 0.4));
#include <colorspace_fragment>
}`,
  }));
  m.name = 'sprinkler'; m.frustumCulled = false; m.renderOrder = 4; m.userData.unlit = true;
  return m;
}
const SPIN = 0.9;

/** Two bands of colour standing over the road in the spray. */
function buildRainbow(): THREE.Mesh {
  const s = place('spray'), mid = (s.from + s.to) / 2, p = pointAt(mid), g = new THREE.RingGeometry(17, 24, 48, 1, 0, Math.PI);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying float vR; varying float vY; void main() { vR = (length(position.xy) - 17.0) / 7.0; vY = position.y / 24.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying float vR; varying float vY; void main() { float h = (1.0 - vR) * 0.8; vec3 c = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
gl_FragColor = vec4(mix(vec3(1.0), c, 0.72), 0.62 * smoothstep(0.0, 0.14, vR) * smoothstep(1.0, 0.86, vR) * smoothstep(0.02, 0.3, vY)); }`,
  }));
  m.position.set(p.x, 0.4, p.z); m.rotation.y = headingAt(mid);
  m.name = 'rainbow'; m.userData.unlit = true; m.renderOrder = 2; m.updateMatrix(); m.matrixAutoUpdate = false;
  return m;
}

const BUGS = 7, FLIES = 6, BEES = 3;
export function buildGarden(anisotropy: number, top: boolean, motion: number): Place {
  const group = new THREE.Group(), kit = newKit(top), time = { value: 0 }, flora = new Flora(7), r = mulberry32(3);
  group.name = 'kartGarden';
  const lawn = lawnTexture(top ? 1024 : 512); lawn.anisotropy = anisotropy;
  const cloth = buildPicnic(kit);
  buildThings(kit, flora);
  // flowers and tall grass along the road and thick in the corners; low by the start so the grid is seen
  const blanket = (x: number, z: number, q: number): boolean => Math.abs(x - BLANKET.x) < BLANKET.w / 2 + q && Math.abs(z - BLANKET.z) < BLANKET.d / 2 + q;
  const taken = (x: number, z: number, q: number): boolean => blanket(x, z, q) || (x > 69 && x < 90 && z > -32 && z < 18) || Math.hypot(x + 46, z + 6) < 19 + q || Math.hypot(x - CAN.x, z - CAN.z) < 11 + q
    || Math.hypot(x - TREE.x, z - TREE.z) < 11 + q || Math.hypot(x - SPRINKLER.x, z - SPRINKLER.z) < 5 + q || Math.hypot(x - moleAt().x, z - moleAt().z) < 6 + q || x < -108 || x > 136 || z < -184 || z > 58;
  const petals = ['#ffffff', '#ffffff', '#ff7fa8', '#ffd84a', '#c58af5', '#ff8a4a', '#8fc8ff'];
  roadside(top ? 7 : 8.5, 2.2, 8, 17, (x, z, s, _side, q) => {
    if (taken(x, z, 1.5) || offRoad(x, z) < 1.7 || inSection({ from: LENGTH - 30, to: LENGTH + 12 }, s)) return;
    const h = 5 + q() * 5;
    if (q() > 0.4) flora.daisy(x, z, h, petals[Math.floor(q() * 7)]!, '#ffb01f', 9); else flora.tulip(x, z, h, petals[2 + Math.floor(q() * 5)]!);
  });
  const tufts: Tuft[] = [];
  const tuft = (x: number, z: number, size: number, clear: number): void => { if (!taken(x, z, 0.6 + size * 0.5) && offRoad(x, z) > clear) tufts.push({ x, z, size }); };
  roadside(top ? 1.5 : 2, 1.6, 9, 23, (x, z, _s, _d, q) => tuft(x, z, 0.55 + q() * 0.75, 1.5));
  for (let i = 0; i < (top ? 1500 : 850); i++) { const x = -106 + r() * 240, z = -182 + r() * 238, n = fbm((x + 200) / 500, (z + 300) / 500, 9, 9, 2, 77); if (n > 0.47) tuft(x, z, 0.8 + (n - 0.47) * 7 + r() * 0.6, 3.6); }
  const deck = buildTrackPieces(kit, anisotropy), pads = buildPads(top), strings: FlagString[] = [];
  buildBoards(kit, { sharp: 0.028, skip: [{ from: cuts()[0]!.sec.from - 20, to: cuts()[0]!.sec.to + 20 }] });
  for (const s of [LENGTH - 30, 34, 196, 330, 520, 590, 668, 752]) if (riseAt(s) < 0.1) flagsOver(kit, s, 10.5, 2.4, strings);

  // what moves
  const seats: Seat[] = [];
  const at = M(BLANKET.x, 0, BLANKET.z, BLANKET.yaw), v = new THREE.Vector3();
  for (let i = 0; i < 8; i++) { v.set(-24 + i * 6.8, 0.3, 18.6 - (i % 2) * 2.6).applyMatrix4(at); seats.push({ x: v.x, y: v.y, z: v.z, yaw: 0 }); }
  for (const [s, side] of [[212, 1], [312, -1], [500, 1], [640, -1]] as const) for (const d of [-1.9, 1.9]) { // on a log by the road
    const p = offsetPoint(s + d, side * (10.4)), n = leftAt(s); if (d < 0) { const c = offsetPoint(s, side * 10.4); kit.wood.add(cyl(1.5, 1.5, 9.5, 12).rotateX(Math.PI / 2), '#a9713f', M(c.x, 1.3, c.z, headingAt(s)), TILE.wood); kit.shadows.quad(c.x, c.z, 5, 13, headingAt(s), 0.6, 0.05); }
    seats.push({ x: p.x, y: 2.7, z: p.z, yaw: Math.atan2(-side * n.x, -side * n.z) });
  }
  const P_BUG = seats.length, P_FLY = P_BUG + BUGS, P_BEE = P_FLY + FLIES * 2, P_MOLE = P_BEE + BEES, P_HEAD = P_MOLE + 1, P_SNAIL = P_HEAD + 1;
  const mv = new Movers(P_SNAIL + 1), crowd = new Crowd(mv, 0, seats);
  for (let i = 0; i < BUGS; i++) { // ladybirds
    const p = P_BUG + i, col = ['#f0322c', '#ff8a1c', '#f0322c'][i % 3]!;
    mv.add(new THREE.SphereGeometry(1.5, 16, 8, 0, 6.3, 0, Math.PI / 2), col, GLOSS, p, M(0, 0.45, 0, 0, 1, 0.92, 1.18)); mv.add(new THREE.SphereGeometry(1.42, 14, 6), '#241c22', GLOSS, p, M(0, 0.5, 0, 0, 1, 0.3, 1.18));
    mv.add(box(0.1, 0.1, 3.3), '#241c22', GLOSS, p, M(0, 1.82, 0)); mv.add(ball(0.85, 12, 8), '#241c22', GLOSS, p, M(0, 0.85, 1.75));
    for (const e of [-1, 1]) { for (const [z, y, x] of [[0.7, 1.3, 0.75], [-0.35, 1.45, 0.8], [-1.1, 0.95, 0.75]] as const) mv.add(ball(0.32, 7, 5), '#241c22', GLOSS, p, M(e * x, y, z, 0, 1, 0.7, 1)); mv.add(ball(0.3, 8, 6), '#ffffff', GLOSS, p, M(e * 0.36, 1.25, 2.3)); mv.add(ball(0.15, 6, 5), '#111111', GLOSS, p, M(e * 0.36, 1.28, 2.56)); mv.add(cyl(0.05, 0.05, 0.9, 4), '#241c22', GLOSS, p, M(e * 0.35, 1.8, 2, 0, 1, 1, 1, 0.4, -e * 0.4)); mv.add(ball(0.13, 6, 4), '#241c22', GLOSS, p, M(e * 0.55, 2.2, 2.2)); }
  }
  const wings = ['#ff8fbe', '#6fc4ff', '#ffd23a', '#ff8a3c', '#b58af5', '#8fe07a'];
  for (let i = 0; i < FLIES; i++) for (const e of [0, 1]) { // butterflies: a wing each, the body on the first
    const p = P_FLY + i * 2 + e, sg = e ? 1 : -1, c = wings[i]!;
    for (const [x, z, a, b] of [[1.15, 0.75, 1.15, 0.95], [0.9, -0.75, 0.85, 0.8]] as const) { mv.add(ball(1, 10, 6), c, GLOSS, p, M(sg * x, 0, z, 0, a, 0.07, b)); mv.add(ball(0.42, 8, 5), '#ffffff', GLOSS, p, M(sg * x * 1.1, 0.04, z, 0, a, 0.12, b)); }
    if (!e) { mv.add(new THREE.CapsuleGeometry(0.16, 1.7, 3, 7).rotateX(Math.PI / 2), '#3a2b36', SOFT, p); for (const q of [-1, 1]) mv.add(cyl(0.03, 0.03, 0.9, 4), '#3a2b36', SOFT, p, M(q * 0.2, 0.3, 1.3, 0, 1, 1, 1, 0.9, -q * 0.3)); }
  }
  for (let i = 0; i < BEES; i++) { const p = P_BEE + i; for (const [z, c] of [[-0.75, '#ffc91f'], [-0.3, '#2b2226'], [0.15, '#ffc91f'], [0.6, '#2b2226'], [1, '#ffc91f']] as const) mv.add(ball(0.8, 12, 8), c, SOFT, p, M(0, 0, z * 0.9, 0, 1 - Math.abs(z) * 0.32, 1 - Math.abs(z) * 0.32, 0.42)); for (const e of [-1, 1]) { mv.add(ball(0.6, 8, 6), '#eaf6ff', GLOSS, p, M(e * 0.6, 0.85, 0, 0, 1, 0.1, 0.6, 0, e * 0.5)); mv.add(ball(0.13, 6, 4), '#111111', GLOSS, p, M(e * 0.28, 0.15, 1.25)); } }
  { // the mole in a red scarf, and the sprinkler's head, and a snail
    const p = P_MOLE; mv.add(new THREE.CapsuleGeometry(1.8, 2.6, 5, 14), '#5d4a52', SOFT, p); mv.add(ball(0.62, 10, 8), '#ff8fa0', GLOSS, p, M(0, 1.7, 2.05)); mv.add(ball(1.1, 10, 8), '#8d767c', SOFT, p, M(0, 1.4, 1.25)); mv.add(new THREE.TorusGeometry(1.75, 0.42, 7, 18), '#f0322c', SOFT, p, M(0, 0.35, 0, 0, 1, 1, 1, Math.PI / 2));
    for (const e of [-1, 1]) { mv.add(ball(0.24, 7, 5), '#111111', GLOSS, p, M(e * 0.75, 2.25, 1.5)); mv.add(ball(0.75, 9, 7), '#ffc0b4', SOFT, p, M(e * 1.8, 0.2, 1.1, 0, 1, 0.8, 0.5)); }
    mv.add(cyl(1.9, 1.9, 0.5, 18), '#ffd23a', GLOSS, p, M(0, 3, 0)); mv.add(new THREE.SphereGeometry(1.55, 16, 8, 0, 6.3, 0, 1.57), '#ffd23a', GLOSS, p, M(0, 3.1, 0));
    for (let i = 0; i < 3; i++) { const a = i * 2.0944; mv.add(cyl(0.3, 0.38, 3.2, 8), '#ffd23a', GLOSS, P_HEAD, M(Math.cos(a) * 1.5, 0.3, Math.sin(a) * 1.5, -a, 1, 1, 1, 0, -1.2)); } mv.add(ball(0.9, 12, 8), '#ff4b4b', GLOSS, P_HEAD);
    const q = P_SNAIL; mv.add(new THREE.CapsuleGeometry(0.8, 5, 4, 10).rotateX(Math.PI / 2), '#f0c98a', SOFT, q, M(0, 0.7, 0)); mv.add(cyl(0.6, 0.8, 2.4, 9), '#f0c98a', SOFT, q, M(0, 1.8, 2.8)); mv.add(ball(0.85, 10, 8), '#f0c98a', SOFT, q, M(0, 3, 3));
    for (const [k, rr, c] of [[0, 2.5, '#ff7a9c'], [1, 1.75, '#ffb3c4'], [2, 1, '#ff7a9c']] as const) mv.add(ball(rr, 16, 10), c, GLOSS, q, M(0, 3, -0.6, 0, 0.62 + k * 0.17, 1, 1)); for (const e of [-1, 1]) { mv.add(cyl(0.1, 0.12, 1.5, 5), '#f0c98a', SOFT, q, M(e * 0.4, 4, 3.2, 0, 1, 1, 1, 0.2, -e * 0.25)); mv.add(ball(0.32, 8, 6), '#222222', GLOSS, q, M(e * 0.6, 4.8, 3.3)); }
  }
  const mole = moleAt(), bugAt = [40, 118, 235, 372, 486, 610, 730], spray = buildSpray(time);
  const flyAt = [[-20, -20], [70, -76], [-46, -4], [30, -60], [84, -120], [10, 10]] as const;
  let mist = 0;
  const plants = grass(tufts, time, { root: '#2c7d34', tip: '#b8e862', tints: ['#ffffff', '#e6ffd0', '#d2f0b8', '#fff6c8'] }, top ? 9 : 7);
  group.add(ground(lawn, 90), horizon(gardenHorizon, top ? 2048 : 1024, 300, 170, -6), cloth, deck, buildPaint({ sharp: 0.03 }), pads, ...buildArch(kit), buildBunting(strings, time), flora.mesh(time), ...plants, mv.mesh(top, 'gardenLife'), buildRainbow(), spray, kit.shadows.mesh(), ...kitMeshes(kit));
  const update: Place['update'] = (dt, karts, sparks) => {
    const t = (time.value += dt), mo = 0.35 + 0.65 * motion;
    crowd.update(t, dt, karts, mo);
    bugAt.forEach((s0, i) => { // up and down a stretch beside the road
      const side = i % 2 ? 1 : -1, d = Math.sin(t * 0.35 + i * 2) * 9, s = s0 + d, lat = side * 7.4 + Math.sin(t * 0.8 + i) * 0.5, p = offsetPoint(s, lat), fwd = Math.cos(t * 0.35 + i * 2) >= 0;
      mv.place(P_BUG + i, p.x, 0.02 + Math.abs(Math.sin(t * 9 + i)) * 0.1, p.z, 0, headingAt(s) + (fwd ? 0 : Math.PI) + Math.sin(t * 7 + i) * 0.06, 0, 1.25);
    });
    flyAt.forEach(([x, z], i) => {
      const a = t * (0.35 + i * 0.04) + i * 2, px = x + Math.cos(a) * (14 + i * 2), pz = z + Math.sin(a * 1.3) * 12, y = 8 + Math.sin(a * 3.1) * 2.6, yaw = Math.atan2(-Math.sin(a) * (14 + i * 2), Math.cos(a * 1.3) * 15.6), f = Math.sin(t * 13 + i) * 0.95 * mo + 0.25;
      mv.place(P_FLY + i * 2, px, y, pz, 0, yaw, -f, 1.35); mv.place(P_FLY + i * 2 + 1, px, y, pz, 0, yaw, f, 1.35);
    });
    for (let i = 0; i < BEES; i++) { const a = t * 0.9 + i * 2.1, x = -46 + Math.cos(a) * (9 + i * 3), z = -6 + Math.sin(a * 1.2) * (9 + i * 2); mv.place(P_BEE + i, x, 17 + i * 4 + Math.sin(t * 5 + i) * 0.7, z, 0, Math.atan2(-Math.sin(a), Math.cos(a * 1.2)), 0, 1.2); }
    // the mole looks out as the karts come, turning to them
    let near = 1e9, nx = 0, nz = 0;
    for (const k of karts) { const d = (k.x - mole.x) ** 2 + (k.z - mole.z) ** 2; if (d < near) { near = d; nx = k.x - mole.x; nz = k.z - mole.z; } }
    const up = Math.max(near < 45 * 45 ? 1 : 0.35, 0.35) + Math.sin(t * 3) * 0.06; peek += (up - peek) * Math.min(1, dt * 5);
    mv.place(P_MOLE, mole.x, 1.2 + peek * 3.6, mole.z, 0, Math.atan2(nx, nz), Math.sin(t * 5) * 0.08 * mo);
    mv.place(P_HEAD, SPRINKLER.x, 5.2, SPRINKLER.z, 0, t * SPIN, 0);
    const sn = offsetPoint(452 + ((t * 0.5) % 40), -8.2); mv.place(P_SNAIL, sn.x, 0, sn.z, 0, headingAt(452), 0, 1, 1, 1 + Math.sin(t * 2) * 0.06);
    // where a jet comes down on the road: a splash
    mist -= dt;
    if (mist <= 0) { mist = 0.09; for (let i = 0; i < 3; i++) { const a = i * 2.0944 - (t - 1.35) * SPIN, x = SPRINKLER.x + Math.cos(a) * 24, z = SPRINKLER.z + Math.sin(a) * 24, q = offRoad(x, z); if (q < 0) sparks.emit(PUFF, x, surfaceY(place('spray').from, 0) + 0.2, z, 0, 2.2, 0, 0.86, 0.96, 1, 0.5, 0.9, 0.5, 6, 1, 2.4); } }
  };
  let peek = 0.3;
  update(0, [], { emit: () => undefined } as never);
  return { group, padMat: pads.material, look: LOOK, lampAt: new THREE.Vector3(0, 30, 0), update, dispose: () => mv.dispose() };
}
