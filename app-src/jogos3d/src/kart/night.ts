import * as THREE from 'three';
import { fbm, hash, mulberry32, paintedTexture } from '../drag/textures';
import { Bucket, TILE, box, kitMeshes, newKit, type Kit } from '../stunt/scenery';
import { surfaceMaps } from '../stunt/textures';
import { buildBunting, starGeo, type FlagString } from './life';
import { STAR } from './particles';
import type { Look, Place } from './place';
import { Crowd, GLOSS, M, Movers, SOFT, ball, bulb, cyl, glows, ground, horizon, offRoad, roadside, tube, type Seat } from './props';
import { CREAM, buildArch, buildBoards, buildPads, buildPaint, buildTrackPieces, flagsOver, rbox } from './road';
import { LENGTH, cuts, edgeAt, headingAt, leftAt, offsetPoint, place, pointAt, riseAt, surfaceY } from './track';
import { CUT_LANE } from './tracks';

/**
 * The playroom at bedtime, under a fort of blankets and cushions: the road is a figure of eight over a bridge
 * of pillows, lit by strings of little lamps, star stickers that glow and a sleepy moon the first bend goes
 * round (the short way through a tent of blanket). Two torches sweep their beams slowly over the floor, a big
 * bear snores inside the far loop, and the set piece is the music box: lid open, its dancers going round
 * while notes float up out of it. Dark at the edges, never on the road.
 */
const LOOK: Look = {
  background: '#232a66', fog: { near: 130, far: 480, color: '#2c3478' },
  hemi: { sky: '#aebcff', ground: '#6b57b0', lite: 1.75, top: 1.25 },
  sun: { color: '#ffe6c4', lite: 1.75, top: 2.0, dir: new THREE.Vector3(-0.55, -1, -0.35).normalize(), target: { x: 0, z: -60 } },
  env: { x: -14, y: 12, z: 10, intensity: 0.8 },
  lamp: { color: '#ffd890', power: 420, reach: 90 },
};
const MOON = { x: 56, y: 17, z: -10, r: 12 }, BOX = { x: -12, z: -16, r: 15, h: 9 }, BEAR = { x: 0, z: -118 };
const WARM = '#ffc861', FAIRY = ['#ffd873', '#ff8fb8', '#7fd8ff', '#b4f28a', '#ffb066'] as const, GLOWSTAR = '#d4ff9c';
type Light = [number, number, number, string, number, number];

function rugMap(size: number): THREE.Texture {
  return surfaceMaps(size, size, (x, y, u, v, o) => {
    const a = fbm(u, v, 6, 6, 3, 41), n = hash(x, y, 42) * 0.05 + ((x + y) % 4 < 2 ? 0.02 : 0);
    o.r = 0.22 + a * 0.07 + n; o.g = 0.23 + a * 0.08 + n; o.b = 0.52 + a * 0.12 + n;
  }, { after: (g, w, h) => {
    const r = mulberry32(43), k = w / 1024;
    for (let i = 0; i < 26; i++) { // woven stars, dots and little moons
      const x = r() * w, y = r() * h, s = (14 + r() * 20) * k, c = ['rgba(160,170,255,0.5)', 'rgba(255,214,130,0.42)', 'rgba(210,150,255,0.42)'][i % 3]!, a = r() * 6;
      for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { g.fillStyle = c; g.beginPath(); if (i % 3 < 2) for (let p = 0; p < 10; p++) { const q = a + (p / 10) * 6.283, R = p % 2 ? s * 0.5 : s; g.lineTo(x + dx + Math.cos(q) * R, y + dy + Math.sin(q) * R); } else g.arc(x + dx, y + dy, s * 0.35, 0, 7); g.fill(); }
    }
  } }).map;
}

/** The blankets hung all round: patchwork in folds, stitched, with stars that glow. */
function blanketWall(g: CanvasRenderingContext2D, w: number, h: number): void {
  const k = w / 2048, r = mulberry32(51), cols = ['#39409a', '#4a3c9c', '#2f4c9e', '#5a3f98', '#35579e', '#443591'], n = 16, rows = 4, pw = w / n, ph = h / rows;
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const x = i * pw, y = j * ph; g.fillStyle = cols[(i * 2 + j * 3 + ((i * j) % 2)) % 6]!; g.fillRect(x, y, pw + 1, ph + 1);
    if ((i + j) % 3 === 0) { g.fillStyle = 'rgba(255,255,255,0.10)'; for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { g.beginPath(); g.arc(x + ((a + 0.5) / 5) * pw, y + ((b + 0.5) / 5) * ph, 5 * k, 0, 7); g.fill(); } }
    else if ((i + j) % 3 === 1) { g.fillStyle = 'rgba(255,255,255,0.08)'; for (let a = 0; a < 6; a += 2) g.fillRect(x + (a / 6) * pw, y, pw / 6, ph); }
    g.strokeStyle = 'rgba(220,215,255,0.35)'; g.lineWidth = 2.4 * k; g.setLineDash([9 * k, 8 * k]); g.strokeRect(x + 5 * k, y + 5 * k, pw - 10 * k, ph - 10 * k);
  }
  g.setLineDash([]);
  for (let i = 0; i < 32; i++) { const x = (i / 32) * w, q = g.createLinearGradient(x, 0, x + w / 32, 0); q.addColorStop(0, 'rgba(12,10,50,0.42)'); q.addColorStop(0.45, 'rgba(180,170,255,0.13)'); q.addColorStop(1, 'rgba(12,10,50,0.42)'); g.fillStyle = q; g.fillRect(x, 0, w / 32 + 1, h); }
  const up = g.createLinearGradient(0, 0, 0, h); up.addColorStop(0, 'rgba(16,14,60,0.5)'); up.addColorStop(0.5, 'rgba(16,14,60,0)'); up.addColorStop(0.8, 'rgba(255,170,110,0.10)'); up.addColorStop(1, 'rgba(255,180,110,0.42)'); g.fillStyle = up; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 44; i++) stars(g, r() * w, h * (0.05 + r() * 0.72), (9 + r() * 15) * k, r() * 6);
}
function stars(g: CanvasRenderingContext2D, x: number, y: number, s: number, a: number): void {
  const q = g.createRadialGradient(x, y, 0, x, y, s * 2.4); q.addColorStop(0, 'rgba(200,255,150,0.5)'); q.addColorStop(1, 'rgba(200,255,150,0)'); g.fillStyle = q; g.fillRect(x - s * 3, y - s * 3, s * 6, s * 6);
  g.fillStyle = '#e6ffb4'; g.beginPath(); for (let p = 0; p < 10; p++) { const t = a + (p / 10) * 6.283, R = p % 2 ? s * 0.5 : s; g.lineTo(x + Math.cos(t) * R, y + Math.sin(t) * R); } g.fill();
}
/** The roof: a sheet held up in the middle, sagging towards the walls, darker, full of stars. */
function buildRoof(): THREE.Mesh {
  const g = new THREE.CircleGeometry(178, 48, 0, 6.2832).rotateX(Math.PI / 2), p = g.getAttribute('position') as THREE.BufferAttribute;
  p.setY(0, 150); for (let i = 1; i < p.count; i++) p.setY(i, 96 + (i % 6 === 1 ? 10 : 0));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide, map: paintedTexture(1024, 1024, (c, w, h) => {
    const q = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); q.addColorStop(0, '#3b3f98'); q.addColorStop(1, '#262a70'); c.fillStyle = q; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) { c.save(); c.translate(w / 2, h / 2); c.rotate((i / 16) * 6.283); c.fillStyle = i % 2 ? 'rgba(20,16,70,0.35)' : 'rgba(140,130,240,0.12)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(w * 0.7, -w * 0.13); c.lineTo(w * 0.7, w * 0.13); c.fill(); c.restore(); }
    const r = mulberry32(52); for (let i = 0; i < 90; i++) stars(c, r() * w, r() * h, 5 + r() * 9, r() * 6);
  }) }));
  m.position.set(14, 0, -65); m.name = 'roof'; m.userData.unlit = true; m.updateMatrix(); m.matrixAutoUpdate = false;
  return m;
}
function moonFace(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.fillStyle = '#ffeeb0'; g.fillRect(0, 0, w, h);
  const r = mulberry32(61);
  for (let i = 0; i < 22; i++) { const x = r() * w, y = h * (0.12 + r() * 0.76), s = (10 + r() * 24) * (w / 1024); if (Math.abs(x - w * 0.5) < w * 0.16 && Math.abs(y - h * 0.5) < h * 0.2) continue; g.fillStyle = '#f4d88c'; g.beginPath(); g.ellipse(x, y, s, s, 0, 0, 7); g.fill(); g.fillStyle = '#ffe49e'; g.beginPath(); g.ellipse(x + s * 0.14, y + s * 0.14, s * 0.8, s * 0.8, 0, 0, 7); g.fill(); }
  const u = w / 1024, cx = w / 2, cy = h * 0.5; g.lineCap = 'round'; g.strokeStyle = '#8a5a3a'; g.lineWidth = 11 * u;
  for (const e of [-1, 1]) { g.beginPath(); g.arc(cx + e * 62 * u, cy - 26 * u, 28 * u, 0.25, Math.PI - 0.25); g.stroke(); for (const a of [0.7, 1.57, 2.44]) { g.lineWidth = 6 * u; g.beginPath(); g.moveTo(cx + e * 62 * u + Math.cos(a) * 28 * u, cy - 26 * u + Math.sin(a) * 28 * u); g.lineTo(cx + e * 62 * u + Math.cos(a) * 41 * u, cy - 26 * u + Math.sin(a) * 41 * u); g.stroke(); } g.lineWidth = 11 * u; g.fillStyle = 'rgba(255,130,130,0.55)'; g.beginPath(); g.ellipse(cx + e * 100 * u, cy + 40 * u, 27 * u, 19 * u, 0, 0, 7); g.fill(); }
  g.beginPath(); g.arc(cx, cy + 28 * u, 36 * u, 0.3, Math.PI - 0.3); g.stroke();
}

/** Light on the floor (additive, one draw): x, z, radius, colour, strength. */
function buildPools(list: ReadonlyArray<readonly [number, number, number, string, number]>): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color();
  for (const [x, z, r, color, k] of list) { const o = pos.length / 3; c.set(color).multiplyScalar(k * 0.75); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { pos.push(x + a * r, 0.05, z + b * r); uv.push(a, b); col.push(c.r, c.g, c.b); } idx.push(o, o + 2, o + 1, o, o + 3, o + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: 'attribute vec3 color; varying vec2 vP; varying vec3 vC; void main() { vP = uv; vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vP; varying vec3 vC; void main() { float a = max(0.0, 1.0 - dot(vP, vP)); gl_FragColor = vec4(vC * a * a, 1.0); }',
  }));
  m.name = 'lightPools'; m.userData.unlit = true; m.renderOrder = 1; m.matrixAutoUpdate = false;
  return m;
}
/** A torch's beam: a cone fading out along its length, and the light it throws on the floor. */
function buildBeam(color: string): THREE.Mesh {
  const L = 62, R = 13, pos: number[] = [], a: number[] = [], idx: number[] = [], n = 20;
  for (let i = 0; i <= n; i++) { const t = (i / n) * 6.283, x = Math.cos(t), y = Math.sin(t); pos.push(x * 1.5, y * 1.5, 0, x * R, Math.max(-6.5, y * R), L); a.push(0.26, 0); if (i < n) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } }
  const o = pos.length / 3; pos.push(0, -6.3, L * 0.62); a.push(0.5);
  for (let i = 0; i <= n; i++) { const t = (i / n) * 6.283; pos.push(Math.cos(t) * 12, -6.3, L * 0.62 + Math.sin(t) * 24); a.push(0); if (i < n) idx.push(o, o + 1 + i, o + 2 + i); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aA', new THREE.Float32BufferAttribute(a, 1)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color(color) } }, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: 'attribute float aA; varying float vA; void main() { vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uC; varying float vA; void main() { gl_FragColor = vec4(uC * vA, 1.0); }' }));
  m.name = 'torchBeam'; m.userData.unlit = true; m.renderOrder = 2;
  return m;
}

/** Cushions and pillows for walls, the bridge's piles, the bear, books, the music box, the tent. */
function buildFort(kit: Kit, lit: Bucket, lights: Light[], pools: Array<[number, number, number, string, number]>): void {
  const F = (g: THREE.BufferGeometry, c: string, m?: THREE.Matrix4): void => kit.fabric.add(g, c, m, TILE.fabric), P = (g: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.plastic.add(g, c, m), U = (g: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.plush.add(g, c, m, TILE.plush);
  const lamp = (x: number, y: number, z: number, c: string, size: number, k = 0.8): void => { lights.push([x, y, z, c, size, k]); };
  const cc = ['#e8708f', '#5880ea', '#e8b25a', '#4fb394', '#9878e6', '#e68d62'], r = mulberry32(81);
  const cushion = (x: number, y: number, z: number, yaw: number, w: number, h: number, d: number, c: string, rx = 0): void => {
    const g = new THREE.SphereGeometry(0.5, 18, 12), p = g.getAttribute('position') as THREE.BufferAttribute; // a pillow: a ball squared off, corners pulled out
    for (let i = 0; i < p.count; i++) { const q = (v: number): number => Math.sign(v) * Math.abs(v * 2) ** 0.42 * 0.5, a = q(p.getX(i)), b = q(p.getY(i)), e = p.getZ(i); p.setXYZ(i, a * w, b * h, e * d * (1 - 0.55 * (a * b * 4) ** 2)); }
    g.computeVertexNormals(); F(g, c, M(x, y, z, yaw, 1, 1, 1, rx));
  };
  // the walls: two rows of cushions, toys leaning on them
  const n = 34;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283, x = 8 + Math.cos(a) * 120, z = -64 + Math.sin(a) * 126, yaw = Math.atan2(-Math.cos(a), -Math.sin(a));
    if (offRoad(x, z) < 5) continue;
    cushion(x, 9, z, yaw, 25, 21, 8, cc[(i * 2 + (i >> 2)) % 6]!, -0.12); if (i % 2) cushion(x + Math.cos(a) * 9, 25, z + Math.sin(a) * 9, yaw + 0.1, 30, 20, 9, cc[(i + 3) % 6]!, -0.08);
    kit.shadows.quad(x, z, 28, 14, yaw, 0.55, 0.06);
    if (i % 4 === 1) { lit.add(ball(1.6, 12, 9), WARM, M(x - Math.cos(a) * 7, 2, z - Math.sin(a) * 7)); lamp(x - Math.cos(a) * 7, 2.4, z - Math.sin(a) * 7, WARM, 17, 0.6); pools.push([x - Math.cos(a) * 8, z - Math.sin(a) * 8, 20, '#ff9a4a', 0.3]); }
  }
  // big soft toys looking over the wall
  const toy = (x: number, z: number, q: number, c: string, d: string, ears: 0 | 1 | 2): void => {
    const yaw = Math.atan2(8 - x, -64 - z), f = (dx: number, y: number, dz: number, sx = 1, sy = sx, sz = sx, rz = 0): THREE.Matrix4 => M(x, 0, z, yaw, q, q, q).multiply(M(dx, y, dz, 0, sx, sy, sz, 0, rz));
    U(ball(7, 18, 12), c, f(0, 6.5, 0, 1, 1.05, 0.9)); U(ball(4.6, 14, 9), d, f(0, 6, 3.2, 1, 1.1, 0.7)); U(ball(5.8, 18, 12), c, f(0, 17, 0.6, 1.06, 0.95, 0.95)); U(ball(2.5, 12, 8), d, f(0, 15.7, 5.5, 1.1, 0.8, 0.7));
    P(ball(0.8, 9, 7), '#3a2a2a', f(0, 16.6, 7.1, 1.2, 0.8, 0.7)); for (const e of [-1, 1]) { P(ball(0.75, 9, 7), '#20203a', f(e * 2.4, 18.3, 5.5)); U(ball(2.5, 10, 8), c, f(e * 6.8, 9.5, 1.5, 0.85, 1.7, 0.85, e * 0.7)); U(ball(2.9, 10, 8), c, f(e * 4.2, 1.8, 5, 1, 0.9, 1.3)); if (ears === 1) { U(ball(1.8, 10, 8), c, f(e * 2.4, 25.5, 0, 0.8, 2.9, 0.6, -e * 0.16)); U(ball(1.2, 8, 6), d, f(e * 2.4, 25.4, 0.7, 0.75, 2.8, 0.5, -e * 0.16)); } else if (ears === 0) { U(ball(2.2, 10, 8), c, f(e * 4.4, 21.6, 0, 1, 1, 0.6)); U(ball(1.4, 8, 6), d, f(e * 4.4, 21.6, 0.9, 1, 1, 0.5)); } else U(ball(4, 12, 8), c, f(e * 7.4, 17.6, -0.6, 0.95, 1.1, 0.28, e * 0.2)); }
    if (ears === 2) for (let i = 0; i < 4; i++) U(ball(1.5 - i * 0.14, 9, 7), c, f(0, 15 - i * 1.7, 6.6 + Math.sin(i * 0.8) * 1.4)); kit.shadows.quad(x, z, 24 * q, 20 * q, yaw, 0.6, 0.06);
  };
  for (const [x, z, q, c, d, e] of [[104, 34, 1.5, '#ff9db8', '#ffe3ea', 1], [-84, 42, 1.5, '#8fb2ff', '#dfe8ff', 2], [-104, -72, 1.6, '#d9a26a', '#ffe6c4', 0], [112, -78, 1.6, '#a9a0ff', '#e8e4ff', 1], [96, -168, 1.5, '#e0b070', '#fff0d2', 0], [-96, -168, 1.4, '#ff9db8', '#ffe3ea', 2]] as const) if (offRoad(x, z) > 10) toy(x, z, q, c, d, e);
  // under the bridge: the deck's underside, and piles of pillows holding it up (never on the road below)
  const br = place('bridge'), un = place('under');
  const below = (x: number, z: number): number => { let b = Infinity; for (let s = un.from - 30; s < un.to + 30; s += 2) { const p = pointAt(s); b = Math.min(b, Math.hypot(p.x - x, p.z - z)); } return b; };
  for (let s = br.from; s < br.to; s += 3) { const a = surfaceY(s - 1.8, 0), b = surfaceY(s + 1.8, 0); if (Math.min(a, b) > 2) { const p = pointAt(s); F(box(11.6, 0.4, 3.9), '#7a5fd0', M(p.x, (a + b) / 2 - 0.75, p.z, headingAt(s)).multiply(M(0, 0, 0, 0, 1, 1, 1, -Math.atan2(b - a, 3.6)))); } }
  for (let s = br.from + 4, i = 0; s < br.to - 3; s += 8.4, i++) {
    const h = riseAt(s) - 0.6, p = pointAt(s); if (h < 1.6 || below(p.x, p.z) < 15.5) continue;
    const k = Math.max(1, Math.round(h / 2.8)); for (let j = 0; j < k; j++) cushion(p.x, (j + 0.5) * (h / k), p.z, headingAt(s) + (r() - 0.5) * 0.14, 14.6 - j * 0.6, h / k + 0.7, 8.6, cc[(i + j * 2) % 6]!); kit.shadows.quad(p.x, p.z, 18, 13, headingAt(s), 0.6, 0.05);
  }
  for (let s = br.from + 6, i = 0; s < br.to - 4; s += 5.5, i++) for (const e of [-1, 1] as const) { const p = offsetPoint(s, e * (edgeAt(s, e) + 0.5)), c = FAIRY[i % 5]!, y = surfaceY(s, 0) + 1.5; lit.add(bulb(0.42), c, M(p.x, y, p.z)); lamp(p.x, y, p.z, c, 4.6, 0.6); }
  // books for the ramp's cheeks and piles of them here and there
  const book = (x: number, y: number, z: number, yaw: number, w: number, d: number, t: number, c: string): void => { P(rbox(w, t * 0.16, d, 0.15), c, M(x, y + t * 0.08, z, yaw)); P(rbox(w, t * 0.16, d, 0.15), c, M(x, y + t * 0.92, z, yaw)); P(box(w * 0.05, t * 0.9, d), c, M(x, y + t / 2, z, yaw).multiply(M(-w * 0.475, 0, 0))); kit.paper.add(box(w * 0.92, t * 0.7, d * 0.94), '#fff3da', M(x, y + t / 2, z, yaw), TILE.paper); };
  const ramp = place('ramp'), bc = ['#ff6f7f', '#4f8dff', '#ffc13f', '#45c48f', '#a27bff'];
  for (const e of [-1, 1]) for (let i = 0; i < 4; i++) { const p = offsetPoint(ramp.from + ((i + 0.5) / 4) * (ramp.to - ramp.from), e * 8); for (let j = 0; j <= i; j++) book(p.x, j * 0.85, p.z, headingAt(ramp.from) + (j % 2 ? 0.08 : -0.05), 4.6, 3.5, 0.85, bc[(i + j * 2) % 5]!); }
  for (const [x, z, k, q] of [[24, -22, 4, 1.4], [-56, -8, 5, 1.2], [36, -116, 5, 1.5], [-46, -122, 4, 1.4], [92, -62, 5, 1.7], [-84, -66, 4, 1.6], [6, 46, 4, 1.4], [-20, -92, 0, 1]] as const) if (k && offRoad(x, z) > 7 * q) { for (let j = 0; j < k; j++) book(x, j * 1.7 * q, z, r() * 0.7 + x, 11 * q, 8 * q, 1.7 * q, bc[(j + k + (x & 3)) % 5]!); kit.shadows.quad(x, z, 15 * q, 13 * q, x, 0.6, 0.06); }
  // the tent over the short way: a striped blanket over a string, fairy lights along its mouth
  const w = cuts()[0]!, mid = (w.sec.from + w.sec.to) / 2, seg = 6, prof = 9;
  for (let i = 0; i < seg; i++) {
    const s0 = mid - 11.5 + (i / seg) * 23, s1 = mid - 11.5 + ((i + 1) / seg) * 23, pts: number[] = [];
    const at = (s: number, u: number, o: number): [number, number, number] => { const p = offsetPoint(s, w.cut * (CUT_LANE - 0.2 + u * (5.3 + o))); return [p.x, (11 + o) * (1 - Math.abs(u) ** 2.3) + 0.05, p.z]; };
    for (let j = 0; j < prof; j++) for (const [o, f] of [[0, 0], [0.35, 1]] as const) { const u0 = (j / prof) * 2 - 1, u1 = ((j + 1) / prof) * 2 - 1, a = at(s0, u0, o), b = at(s1, u0, o), c = at(s1, u1, o), d = at(s0, u1, o); if ((f === 1) === (w.cut > 0)) pts.push(...a, ...b, ...c, ...a, ...c, ...d); else pts.push(...a, ...c, ...b, ...a, ...d, ...c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); F(g, i % 2 ? '#fff0dc' : '#ff7f9f');
    if (i === 0 || i === seg - 1) for (let j = 0; j <= 10; j++) { const p = at(i ? s1 : s0, (j / 10) * 1.9 - 0.95, 0.5), c = FAIRY[j % 5]!; lit.add(bulb(0.45), c, M(...p)); lamp(...p, c, 3.4, 0.32); }
  }
  pools.push([offsetPoint(mid, w.cut * CUT_LANE).x, offsetPoint(mid, w.cut * CUT_LANE).z, 13, '#ff9a6a', 0.22]);
  // the moon's cloud
  for (const [a, b, c, q] of [[-7, 2.4, 3, 5], [0, 3, 6, 6], [7, 2.4, 3, 5], [5, 2.4, -5, 5], [-5, 2.4, -5, 5], [0, 4.4, 0, 6]] as const) U(ball(q, 14, 9), '#e9ecff', M(MOON.x + a, b, MOON.z + c, 0, 1, 0.8, 1)); kit.shadows.quad(MOON.x, MOON.z, 32, 32, 0, 0.5, 0.06);
  lamp(MOON.x, MOON.y, MOON.z, '#ffdf90', 58, 0.42); pools.push([MOON.x, MOON.z, 50, '#ffc870', 0.5]);
  // the music box: a drum with gold bands and stars, its lid open behind it
  const { x: mx, z: mz, r: R, h: H } = BOX;
  P(cyl(R, R * 1.03, H, 40), '#e8587f', M(mx, H / 2, mz)); for (const [y, q] of [[0.6, 1.07], [H - 0.5, 1.05]] as const) P(new THREE.TorusGeometry(R * q, 0.75, 7, 44).rotateX(Math.PI / 2), '#ffcf4a', M(mx, y, mz)); P(cyl(R * 0.97, R * 0.97, 0.5, 40), '#4a3a9a', M(mx, H + 0.05, mz));
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; P(starGeo(1.7, 0.4), i % 2 ? '#ffe28a' : '#ffffff', M(mx + Math.sin(a) * R * 1.02, H / 2, mz + Math.cos(a) * R * 1.02, a)); const b = a + 0.26; lit.add(bulb(0.5), FAIRY[i % 5]!, M(mx + Math.sin(b) * R * 1.05, H + 0.6, mz + Math.cos(b) * R * 1.05)); lamp(mx + Math.sin(b) * R * 1.05, H + 0.6, mz + Math.cos(b) * R * 1.05, FAIRY[i % 5]!, 5.5, 0.6); }
  const lid = M(mx, H, mz - R, 0, 1, 1, 1, -0.22); P(cyl(R, R, 1.6, 40).rotateX(Math.PI / 2).translate(0, R, 0), '#e8587f', lid); P(new THREE.TorusGeometry(R, 0.75, 7, 44).translate(0, R, 0.5), '#ffcf4a', lid); P(cyl(R * 0.86, R * 0.86, 0.3, 40).rotateX(Math.PI / 2).translate(0, R, 0.85), '#8fb8ff', lid);
  for (const [a, b, q] of [[-5, 17, 2.4], [5.5, 20, 1.8], [2, 9, 2.8], [-6, 8, 1.6], [0, 24, 1.8]] as const) lit.add(starGeo(q, 0.3), '#fff2b0', lid.clone().multiply(M(a, b, 1.1)));
  kit.shadows.quad(mx, mz, 40, 40, 0, 0.7, 0.05); pools.push([mx, mz + 6, 38, '#ff9ad0', 0.42]); lamp(mx, H + 6, mz + 1, '#ffd0a0', 34, 0.35);
  // odds and ends of bedtime: slippers, a glass of milk and a biscuit
  for (const e of [-1, 1]) { const f = M(52 + e * 3.2, 0, 46, 0.2 + e * 0.12); F(new THREE.CapsuleGeometry(2.4, 5, 4, 12).rotateX(Math.PI / 2), '#7fb0ff', f.clone().multiply(M(0, 1, 0, 0, 1, 0.55, 1))); U(ball(2.5, 12, 8), '#7fb0ff', f.clone().multiply(M(0, 1.9, -2.6, 0, 1, 0.85, 1.1))); U(ball(1.2, 9, 7), '#ffffff', f.clone().multiply(M(0, 4, -3.4))); }
  if (offRoad(-46, 6) > 6) { P(cyl(3.4, 2.8, 8, 20), '#eaf4ff', M(-46, 4, 2)); P(cyl(3.5, 3.5, 0.5, 20), '#ffffff', M(-46, 8, 2)); kit.wood.add(cyl(4, 4, 1.3, 20), '#d99a55', M(-38, 0.7, 6), 6); for (let i = 0; i < 6; i++) P(ball(0.6, 7, 5), '#5a3420', M(-38 + Math.cos(i * 1.9) * 2.3, 1.4, 6 + Math.sin(i * 1.9) * 2.3)); kit.shadows.quad(-44, 3, 17, 12, 0, 0.55, 0.05); }
}

const NOTES = 7, HANG = 14, DANCERS = 5;
const TORCHES = [{ x: -40, z: -34, yaw: -2.2, c: '#fff0b8' }, { x: 30, z: -104, yaw: 2.9, c: '#cfe6ff' }] as const;
export function buildNight(anisotropy: number, top: boolean, motion: number): Place {
  const group = new THREE.Group(), kit = newKit(top), time = { value: 0 }, lit = new Bucket(), lights: Light[] = [], pools: Array<[number, number, number, string, number]> = [];
  group.name = 'kartNight';
  const rug = rugMap(top ? 1024 : 512); rug.anisotropy = anisotropy;
  buildFort(kit, lit, lights, pools);
  const deck = buildTrackPieces(kit, anisotropy), pads = buildPads(top), strings: FlagString[] = [];
  buildBoards(kit, { sharp: 0.034, skip: [place('bridge')] });
  for (const s of [LENGTH - 30, 96, 330, 470]) if (riseAt(s) < 0.1) flagsOver(kit, s, 10.5, 2.4, strings);
  // strings of little lamps right across the fort
  const wires: Array<readonly [number, number, number, number, number, number]> = [[-90, 34, 30, 100, 36, 14], [-96, 38, -20, 104, 40, 2], [-96, 40, -52, 106, 42, -40], [-98, 44, -100, 108, 42, -70], [-92, 40, -140, 104, 42, -108], [-86, 34, -172, 98, 36, -150]];
  for (const [x0, y0, z0, x1, y1, z1] of wires) {
    const at = (u: number): [number, number, number] => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - Math.abs(Math.sin(u * Math.PI * 3)) * 9 - 2, z0 + (z1 - z0) * u];
    kit.matte.add(tube(Array.from({ length: 25 }, (_, i) => at(i / 24)), 0.13, 48, 3), '#6f6cc0', new THREE.Matrix4());
    for (let i = 1; i < 26; i++) { const [x, y, z] = at(i / 26), c = FAIRY[i % 5]!; lit.add(ball(0.75, 7, 5), c, M(x, y - 0.8, z, 0, 0.85, 1.2, 0.85)); lights.push([x, y - 0.8, z, c, 8.5, 0.55]); }
  }
  // along the road: jars of light, blocks, star stickers on the rug
  roadside(15, 2.8, 5, 95, (x, z, _s, _d, r) => {
    if (offRoad(x, z) < 2.2) return;
    const k = r(), c = FAIRY[Math.floor(r() * 5)]!;
    if (k < 0.42) { kit.plastic.add(cyl(1.5, 1.6, 0.6, 12), '#ffcf4a', M(x, 0.3, z)); lit.add(ball(1.35, 12, 8), c, M(x, 2, z, 0, 1, 1.15, 1)); kit.plastic.add(cyl(0.9, 1.2, 0.7, 12), '#ffcf4a', M(x, 3.7, z)); lights.push([x, 2.1, z, c, 11, 0.6]); pools.push([x, z, 11, c, 0.34]); }
    else if (k < 0.66) { const b = ['#ff6f7f', '#4f8dff', '#ffc13f', '#45c48f'][Math.floor(r() * 4)]!, y = r() * 3; kit.wood.add(rbox(3, 3, 3, 0.3), b, M(x, 1.5, z, y), TILE.wood); kit.plastic.add(starGeo(1, 0.2), CREAM, M(x, 1.5, z, y).multiply(M(0, 0, 1.5))); kit.plastic.add(starGeo(1, 0.2), CREAM, M(x, 3, z, y, 1, 1, 1, -Math.PI / 2)); if (k > 0.55) kit.wood.add(rbox(2.6, 2.6, 2.6, 0.3), CREAM, M(x + 0.3, 4.3, z, y + 0.5), TILE.wood); kit.shadows.quad(x, z, 6, 6, y, 0.55, 0.05); }
    else { for (let i = 0; i < 3; i++) lit.add(starGeo(1.5 - i * 0.3, 0.12), GLOWSTAR, M(x + (r() - 0.5) * 6, 0.12, z + (r() - 0.5) * 6, r() * 6, 1, 1, 1, -Math.PI / 2)); lights.push([x, 0.8, z, '#a8e070', 9, 0.28]); }
  });
  const seats: Seat[] = [];
  for (const [s, side, n] of [[LENGTH - 24, -1, 3], [20, -1, 3], [150, -1, 2], [300, 1, 2], [445, 1, 3], [540, -1, 2], [745, -1, 2]] as const) for (let i = 0; i < n; i++) { const p = offsetPoint(s + (i - (n - 1) / 2) * 4, side * (edgeAt(s, side) + 4.6)), q = leftAt(s); if (riseAt(s) < 0.1) seats.push({ x: p.x, y: 0.1, z: p.z, yaw: Math.atan2(-side * q.x, -side * q.z) }); }
  const P_BOX = seats.length, P_DANCE = P_BOX + 1, P_NOTE = P_DANCE + DANCERS, P_HANG = P_NOTE + NOTES, P_TORCH = P_HANG + HANG, P_BEAR = P_TORCH + 2, P_HEAD = P_BEAR + 1;
  const mv = new Movers(P_HEAD + 1), watch: Seat[] = [...seats], crowd = new Crowd(mv, 0, watch), dance: Seat[] = Array.from({ length: DANCERS }, () => ({ x: 0, y: 0, z: 0, yaw: 0 }));
  new Crowd(mv, P_DANCE, dance);
  // the box's turning top and its crank
  mv.add(cyl(12, 12.4, 0.9, 36), '#ffe28a', GLOSS, P_BOX, M(0, 0.5, 0)); mv.add(cyl(11.2, 11.2, 0.2, 36), '#ff9dc0', GLOSS, P_BOX, M(0, 1.05, 0)); mv.add(cyl(0.7, 1.4, 11, 14), '#ffcf4a', GLOSS, P_BOX, M(0, 6, 0)); mv.add(starGeo(3.6, 1), '#ffe45c', GLOSS, P_BOX, M(0, 14, 0)); mv.add(starGeo(3.6, 1), '#ffe45c', GLOSS, P_BOX, M(0, 14, 0, Math.PI));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; mv.add(ball(0.9, 9, 7), i % 2 ? '#ffffff' : '#8f5bea', GLOSS, P_BOX, M(Math.cos(a) * 10.4, 1.7, Math.sin(a) * 10.4)); }
  for (let i = 0; i < NOTES; i++) { const c = FAIRY[i % 5]!, p = P_NOTE + i; for (const e of i % 2 ? [-1, 1] : [0]) { mv.add(ball(1, 11, 8), c, GLOSS, p, M(e * 1.3, 0, 0, 0, 1.15, 0.85, 0.7, 0, 0.3)); mv.add(cyl(0.2, 0.2, 3.8, 6), c, GLOSS, p, M(e * 1.3 + 0.9, 1.9, 0)); } if (i % 2) mv.add(box(3, 0.7, 0.4), c, GLOSS, p, M(0.9, 3.7, 0)); else mv.add(box(1.5, 0.6, 0.4), c, GLOSS, p, M(1.5, 3.4, 0, 0, 1, 1, 1, 0, -0.5)); }
  // paper stars, moons and ringed planets hung from the roof
  const hang = Array.from({ length: HANG }, (_, i) => { const p = i % 2 ? offsetPoint((i / HANG) * LENGTH, 0) : offsetPoint((i / HANG) * LENGTH, 13); return { x: p.x, z: p.z, y: 25 + (i % 3) * 4 + riseAt((i / HANG) * LENGTH) }; });
  hang.forEach((_, i) => {
    const p = P_HANG + i; mv.add(cyl(0.07, 0.07, 26, 4), '#a8a4f0', SOFT, p, M(0, 15, 0));
    if (i % 3 === 2) { mv.add(ball(2.6, 16, 11), ['#ff9d6a', '#7fd8ff', '#c59aff', '#ff8fb8'][i % 4]!, GLOSS, p); mv.add(new THREE.TorusGeometry(4, 0.34, 6, 26).rotateX(1.2), '#ffe28a', GLOSS, p); }
    else for (const b of [0, Math.PI]) mv.add(starGeo(2.8, 0.7), i % 3 ? '#fff0b0' : '#ffd05a', GLOSS, p, M(0, 0, 0, b));
    lights.push([hang[i]!.x, hang[i]!.y, hang[i]!.z, i % 3 === 2 ? '#8f9cff' : WARM, 12, 0.3]);
  });
  TORCHES.forEach((t, i) => {
    const p = P_TORCH + i; mv.add(cyl(1.5, 1.5, 9, 16).rotateX(Math.PI / 2), i ? '#4f8dff' : '#ff6f7f', GLOSS, p, M(0, 0, -6)); mv.add(cyl(2.7, 1.5, 3, 18).rotateX(Math.PI / 2), '#ffcf4a', GLOSS, p, M(0, 0, -0.4)); mv.add(cyl(2.3, 2.3, 0.2, 18).rotateX(Math.PI / 2), '#fffbe6', { rough: 0.2, coat: 1 }, p, M(0, 0, 1.1)); mv.add(rbox(1, 0.6, 2, 0.2), '#ffffff', GLOSS, p, M(0, 1.6, -5));
    for (const [dx, q] of [[0, 1]] as const) for (let j = 0; j < 2; j++) kit.wood.add(rbox(5.2 * q, 3, 5.2, 0.35), j ? '#ffc13f' : '#45c48f', M(t.x + dx, 1.5 + j * 3, t.z, j * 0.3), TILE.wood); kit.shadows.quad(t.x, t.z, 9, 9, 0, 0.6, 0.05);
    lights.push([t.x, 8.4, t.z, t.c, 9, 0.6]);
  });
  // the bear asleep on its side of the rug, a blanket over it, its nightcap's bobble
  const fur = '#c98f58', fur2 = '#f3d5a8', FUR = SOFT;
  mv.add(ball(12, 24, 14), '#6f8dff', FUR, P_BEAR, M(-8, 5, 0, 0, 1.65, 0.85, 1.15)); for (let i = 0; i < 9; i++) mv.add(starGeo(1.7, 0.4), '#ffe28a', GLOSS, P_BEAR, (() => { const a = (i / 9) * 6.28, y = 0.62 + (i % 3) * 0.12, q = Math.sqrt(1 - y * y); const n = new THREE.Vector3(Math.cos(a) * q / 1.65, y / 0.85, Math.sin(a) * q / 1.15).normalize(); return new THREE.Matrix4().compose(new THREE.Vector3(-8 + Math.cos(a) * q * 19.9, 5 + y * 10.3, Math.sin(a) * q * 13.9), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n), new THREE.Vector3(1, 1, 1)); })());
  mv.add(ball(8.6, 22, 14), fur, FUR, P_HEAD, M(0, 7, 0, 0, 1, 0.94, 1.02)); mv.add(ball(3.8, 14, 10), fur2, FUR, P_HEAD, M(0, 5, 7.2, 0, 1.15, 0.8, 0.75)); mv.add(ball(1.2, 10, 8), '#4a2f22', GLOSS, P_HEAD, M(0, 6.4, 9.6, 0, 1.25, 0.8, 0.7));
  for (const e of [-1, 1]) { mv.add(ball(2.8, 12, 9), fur, FUR, P_HEAD, M(e * 6.8, 13.2, -0.6, 0, 1, 1, 0.6)); mv.add(ball(1.8, 10, 8), fur2, FUR, P_HEAD, M(e * 6.8, 13.2, 0.4, 0, 1, 1, 0.5)); mv.add(new THREE.TorusGeometry(1.2, 0.26, 6, 12, Math.PI).rotateZ(Math.PI), '#4a2f22', GLOSS, P_HEAD, M(e * 3.2, 9, 7.9, e * 0.38, 1, 1, 1, -0.2)); }
  mv.add(new THREE.ConeGeometry(6.4, 11, 20), '#ff7f9f', FUR, P_HEAD, M(1.2, 18.4, -1.6, 0, 1, 1, 1, 0, -0.32)); mv.add(new THREE.TorusGeometry(6.2, 1.1, 8, 24).rotateX(Math.PI / 2), '#ffffff', FUR, P_HEAD, M(-0.4, 13.4, -1.4, 0, 1, 1, 1, 0, -0.32)); mv.add(ball(1.7, 12, 9), '#ffffff', FUR, P_HEAD, M(3.4, 24, -1.6));
  kit.shadows.quad(BEAR.x, BEAR.z, 52, 34, 0.3, 0.7, 0.05); kit.fabric.add(rbox(20, 5, 17, 2.4), '#fff0dc', M(BEAR.x + 16, 2.2, BEAR.z + 2, 0.3), TILE.fabric);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(MOON.r, 36, 24).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: paintedTexture(1024, 512, moonFace) }));
  moon.name = 'moon'; moon.userData.unlit = true; moon.position.set(MOON.x, MOON.y, MOON.z);
  const beams = TORCHES.map((t) => { const b = buildBeam(t.c); b.position.set(t.x, 6.6 + 1.2, t.z); return b; });
  pools.push([BEAR.x, BEAR.z, 40, '#8f7aff', 0.4]);
  group.add(ground(rug, 64), horizon(blanketWall, top ? 2048 : 1024, 176, 118, -2), buildRoof(), buildPools(pools), deck, buildPaint({ sharp: 0.034 }), pads, ...buildArch(kit), buildBunting(strings, time), mv.mesh(top, 'nightLife'), moon, ...beams, kit.shadows.mesh(), ...kitMeshes(kit), glows(lights, time));
  const lm = lit.mesh('lamps', new THREE.MeshBasicMaterial({ vertexColors: true })); if (lm) { lm.userData.unlit = true; group.add(lm); }
  let shoot = 3;
  const update: Place['update'] = (dt, karts, sparks) => {
    const t = (time.value += dt), mo = 0.35 + 0.65 * motion, turn = t * 0.55;
    crowd.update(t, dt, karts, mo);
    mv.place(P_BOX, BOX.x, BOX.h, BOX.z, 0, turn, 0);
    for (let i = 0; i < DANCERS; i++) { const a = -turn + (i / DANCERS) * 6.283, y = Math.abs(Math.sin(t * 2.2 + i * 1.26)) * 1.6 * mo; mv.place(P_DANCE + i, BOX.x + Math.cos(a) * 7, BOX.h + 1 + y, BOX.z + Math.sin(a) * 7, 0, t * 1.6 + i, Math.sin(t * 2.2 + i) * 0.12, 1.35); }
    for (let i = 0; i < NOTES; i++) { const u = (t * 0.11 + i / NOTES) % 1, a = i * 2.4 + u * 3; mv.place(P_NOTE + i, BOX.x + Math.cos(a) * (5 + u * 13), BOX.h + 9 + u * 25, BOX.z + 3 + Math.sin(a) * (5 + u * 13), 0, Math.sin(t + i) * 0.7, Math.sin(t * 2 + i) * 0.25, Math.min(1, u * 7, (1 - u) * 5) * 1.25); }
    hang.forEach((h, i) => mv.place(P_HANG + i, h.x, h.y + Math.sin(t * 0.8 + i) * 0.5, h.z, Math.sin(t * 0.7 + i) * 0.05 * mo, t * 0.35 + i, Math.sin(t * 0.9 + i * 2) * 0.06 * mo));
    TORCHES.forEach((q, i) => { const yaw = q.yaw + Math.sin(t * 0.32 + i * 2) * 0.85; mv.place(P_TORCH + i, q.x, 7.8, q.z, 0.03, yaw, 0); beams[i]!.rotation.y = yaw; });
    const br = Math.sin(t * 1.5) * 0.045 * mo; mv.place(P_BEAR, BEAR.x, 0, BEAR.z, 0, 0.3, 0, 1 + br * 0.4, 1 + br * 1.4, 1 + br * 0.6); mv.place(P_HEAD, BEAR.x + 17, 3.2 + br * 8, BEAR.z + 2, 0.05 + br, 0.5, -0.12);
    moon.rotation.y = -0.95 + Math.sin(t * 0.22) * 0.8; moon.position.y = MOON.y + Math.sin(t * 0.6) * 0.5 * mo;
    // now and then a shooting star under the roof
    shoot -= dt; if (shoot < 0.9 && karts.length > 0) { const u = 1 - shoot / 0.9; sparks.emit(STAR, -70 + u * 150, 62 - u * 18, -60 - u * 40, 0, 0, 0, 1, 0.95, 0.6, 0.9, 0.8, 3.4, 0.4, 0, 0); if (shoot <= 0) shoot = 6; }
  };
  update(0, [], { emit: () => undefined } as never);
  return { group, padMat: pads.material, look: LOOK, lampAt: new THREE.Vector3(MOON.x, 24, MOON.z), update, dispose: () => mv.dispose() };
}
