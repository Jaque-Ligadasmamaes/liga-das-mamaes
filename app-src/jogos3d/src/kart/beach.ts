import * as THREE from 'three';
import { fbm, hash, mulberry32 } from '../drag/textures';
import { Bucket, TILE, box, kitMeshes, newKit, type Kit } from '../stunt/scenery';
import { TRIM_MAGENTA, surfaceMaps } from '../stunt/textures';
import { buildBunting, starGeo, type FlagString } from './life';
import { PUFF } from './particles';
import type { Look, Place } from './place';
import { Crowd, Flora, GLOSS, M, Movers, SOFT, ball, cyl, ground, horizon, offRoad, roadside, type Seat } from './props';
import { CREAM, buildArch, buildBoards, buildPads, buildPaint, buildTrackPieces, flagsOver, rbox } from './road';
import { DECK_Y, LENGTH, cuts, edgeAt, headingAt, inSection, leftAt, offsetPoint, place, pointAt, riseAt } from './track';
import { CUT_LANE } from './tracks';

/**
 * A little bay at noon: the road goes round it like a horseshoe, along the water on the inside. A sand castle
 * as tall as a house with the road through its gate, striped parasols and beach huts, buckets, shells, a toy
 * lighthouse, crabs stepping sideways, boats bobbing. What moves most is the water: waves run up the sand to
 * the road and slip back, under the shortcut's boardwalk; and the castle's drawbridge comes down as the karts
 * arrive and goes up behind them.
 */
const LOOK: Look = {
  background: '#7cc9f2', fog: { near: 200, far: 760, color: '#cfeef6' },
  hemi: { sky: '#dff4ff', ground: '#ffe2ac', lite: 1.2, top: 0.85 },
  sun: { color: '#fff3d4', lite: 2.7, top: 3.1, dir: new THREE.Vector3(-0.5, -1, 0.55).normalize(), target: { x: 0, z: -40 } },
  env: { x: 14, y: 9, z: -4, intensity: 0.85 },
  lamp: { color: '#fff0c8', power: 0.01, reach: 10 },
};
/** The bay: a round end at (x, z), `r` across, open to the sea beyond `sea`. */
const BAY = { x: 14, z: -62, r: 39, sea: -146 };
const HOUSE = { x: 87, z: -103 }, SAND = '#fff0d2', KEEP = { x: 87, z: -53 };
/** Tide pools between the bay and the start: x, z, radius. */
const POOLS = [[4, 9, 7], [30, 1, 5], [-36, 6, 6]] as const;

function sandMaps(size: number): ReturnType<typeof surfaceMaps> {
  return surfaceMaps(size, size, (x, y, u, v, o) => {
    const a = fbm(u, v, 5, 5, 4, 31), w = Math.sin((v + a * 0.16) * Math.PI * 2 * 14 + Math.sin(u * 6.283 * 2) * 0.8) * 0.5 + 0.5, k = a * 0.55 + w * 0.2, n = hash(x, y, 32);
    o.r = 0.90 + k * 0.10; o.g = 0.74 + k * 0.15; o.b = 0.46 + k * 0.20;
    if (n > 0.975) { o.r -= 0.12; o.g -= 0.13; o.b -= 0.1; } else if (n < 0.02) { o.r = o.g = 1; o.b = 0.9; }
    o.h = w * 0.7 + a * 0.5 + n * 0.12;
  }, { normal: 1.5 });
}

function seaHorizon(g: CanvasRenderingContext2D, w: number, h: number): void {
  const k = w / 2048, sky = g.createLinearGradient(0, 0, 0, h * 0.86);
  sky.addColorStop(0, '#2f95e2'); sky.addColorStop(0.5, '#7cc9f2'); sky.addColorStop(1, '#e6f7f4');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const r = mulberry32(71);
  for (let i = 0; i < 9; i++) {
    const x = ((i + r() * 0.8) / 9) * w, y = h * (0.2 + r() * 0.42), s = (18 + r() * 30) * k;
    for (const d of [-w, 0, w]) for (const [f, dy] of [['#cfeaf7', 0.18], ['#ffffff', 0]] as const) { g.fillStyle = f; g.beginPath(); for (const [px, py, q] of [[-1.7, 0.1, 0.55], [-0.8, -0.3, 0.8], [0.2, -0.55, 1], [1.05, -0.2, 0.75], [1.8, 0.14, 0.5]] as const) { g.moveTo(x + d + (px + q) * s, y + (py + dy) * s); g.arc(x + d + px * s, y + (py + dy) * s, q * s, 0, 7); } g.fill(); }
  }
  // green islands on the skyline
  for (const [u, a, b, c] of [[0.16, 170, 46, '#79c3a6'], [0.22, 90, 70, '#5fb091'], [0.62, 210, 40, '#79c3a6'], [0.7, 80, 62, '#5fb091']] as const) { g.fillStyle = c; g.beginPath(); g.ellipse(u * w, h * 0.87, a * k, b * k, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,235,0.25)'; g.beginPath(); g.ellipse(u * w - a * 0.25 * k, h * 0.85, a * 0.55 * k, b * 0.6 * k, 0, 0, 7); g.fill(); }
  const sea = g.createLinearGradient(0, h * 0.86, 0, h); sea.addColorStop(0, '#2aa3cf'); sea.addColorStop(1, '#39c0cf');
  g.fillStyle = sea; g.fillRect(0, h * 0.86, w, h * 0.14);
}

/** The sea, the bay, the moat and the pools: one sheet; where it ends is worked out in the shader, so it can lap. */
function buildWater(time: THREE.IUniform<number>): THREE.Mesh {
  const m0 = pointAt((place('moat').from + place('moat').to) / 2);
  const g = new THREE.PlaneGeometry(900, 520).rotateX(-Math.PI / 2).translate(14, 0.12, -228);
  const f = (n: number): string => n.toFixed(1);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uTime: time, uFog: { value: new THREE.Color(LOOK.fog.color) } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vW; varying float vD; void main() { vW = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform float uTime; uniform vec3 uFog; varying vec3 vW; varying float vD;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = vW.xz;
  float bay = ${f(BAY.r)} - length(vec2(p.x - ${f(BAY.x)}, max(p.y - ${f(BAY.z)}, 0.0))), sea = ${f(BAY.sea)} - p.y;
  float d = max(bay, sea), q = max(18.0 - abs(bay - sea), 0.0); d += q * q / 72.0;                       // rounded where they meet
  float n = n2(p * 0.07), wave = sin(uTime * 0.85 + n * 3.0 + p.x * 0.02);
  d += (n - 0.5) * 6.0 + wave * 2.6;                                                                    // the waves' reach
  float still = max(${POOLS.map(([x, z, r]) => `max(${f(r)} - length((p - vec2(${f(x)}, ${f(z)})) * vec2(0.72, 1.0)), `).join('')}8.0 - length(vec2(max(abs(p.x - ${f(m0.x)}) - 15.0, 0.0), p.y - ${f(m0.z)}))${')'.repeat(POOLS.length)}, -9.0) + (n2(p * 0.5) - 0.5);
  float lap = step(still, d); d = max(d, still);
  float wet = smoothstep(-5.0, -0.2, d);
  float a = smoothstep(-0.05, 0.25, d), depth = 1.0 - exp(-max(d, 0.0) * 0.075);
  vec3 c = mix(vec3(0.36, 0.86, 0.80), vec3(0.03, 0.42, 0.68), depth);
  float r1 = n2(p * 0.34 + vec2(uTime * 0.5, uTime * 0.24)), r2 = n2(p * 0.62 - vec2(uTime * 0.36, uTime * 0.42));
  float web = 1.0 - smoothstep(0.0, 0.10, abs(r1 - r2));                                                    // light on the ripples
  float near = 1.0 - smoothstep(60.0, 220.0, vD);
  c += web * mix(vec3(0.16, 0.2, 0.17), vec3(0.05, 0.10, 0.10), depth) * near;
  c += pow(max(0.0, r1 * r2), 6.0) * 1.6 * near;
  float lace = n2(p * 1.1 + uTime * 0.2);
  float foam = (1.0 - smoothstep(0.25, 1.1 + lace * 0.9, d)) * a;                                             // the edge
  float line2 = sin(d * 0.42 - uTime * 0.85); foam = max(foam, lap * smoothstep(0.90, 0.97, line2 + lace * 0.10) * (1.0 - smoothstep(4.0, 26.0, d)) * 0.85 * a);
  c = mix(c, vec3(1.0), clamp(foam, 0.0, 1.0));
  vec3 sandWet = vec3(0.30, 0.20, 0.08);
  float alpha = mix(wet * 0.30, mix(0.80, 0.97, depth) + foam * 0.2, a);
  c = mix(sandWet, c, a);
  c = mix(c, uFog, smoothstep(${f(LOOK.fog.near)}, ${f(LOOK.fog.far)}, vD) * a);
  gl_FragColor = vec4(c, clamp(alpha, 0.0, 1.0));
}`,
  }));
  m.name = 'water'; m.userData.unlit = true; m.renderOrder = 1; m.matrixAutoUpdate = false;
  return m;
}

/** The castle: turned towers with crenels, walls, windows, flags, shells pressed in, the gate over the road. */
function buildCastle(kit: Kit, sand: Bucket): void {
  const S = (g: THREE.BufferGeometry, m: THREE.Matrix4, c = SAND): void => sand.add(g, c, m, 26), P = (g: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.plastic.add(g, c, m);
  const cols = ['#ff4f5e', '#2f9bff', '#ffd23a', '#37c26a', '#ff8fbe'];
  let n = 0;
  const tower = (x: number, z: number, r: number, h: number, cone = false): void => {
    S(new THREE.LatheGeometry([[0, 0], [r * 1.22, 0], [r * 1.12, h * 0.05], [r, h * 0.12], [r * 0.9, h * 0.8], [r * 1.1, h * 0.86], [r * 1.12, h], [r * 0.82, h], [r * 0.82, h * 0.95], [0, h * 0.95]].map(([a, b]) => new THREE.Vector2(a!, b!)), 20), M(x, 0, z));
    const k = Math.max(6, Math.round(r * 1.9));
    for (let i = 0; i < k; i++) { const a = (i / k) * 6.283; S(rbox(r * 0.36, r * 0.42, r * 0.36, 0.12), M(x + Math.cos(a) * r * 0.97, h + r * 0.18, z + Math.sin(a) * r * 0.97, -a)); }
    const top = cone ? h + r * 1.9 : h;
    if (cone) S(new THREE.ConeGeometry(r * 0.95, r * 2.1, 18), M(x, h + r * 0.9, z), '#ffdca8');
    P(cyl(0.16, 0.16, 6, 5), CREAM, M(x, top + 2.6, z)); const c = cols[n++ % 5]!;
    P(new THREE.CylinderGeometry(1.7, 1.7, 0.14, 3).rotateX(Math.PI / 2), c, M(x + 1, top + 4.6, z, 0, 1.1, 0.72, 1, 0, -Math.PI / 2));
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + n; kit.matte.add(new THREE.CapsuleGeometry(r * 0.13, r * 0.3, 3, 8), '#8a5a2c', M(x + Math.cos(a) * r * 0.9, h * (0.38 + 0.16 * i), z + Math.sin(a) * r * 0.9)); }
    kit.shadows.quad(x, z, r * 3.6, r * 3.6, 0, 0.6, 0.06);
  };
  const wall = (ax: number, az: number, bx: number, bz: number, h: number, t = 3): void => {
    const L = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(-(bz - az), bx - ax), at = (u: number, y: number, o = 0): THREE.Matrix4 => M(ax + (bx - ax) * u, y, az + (bz - az) * u, yaw).multiply(M(0, 0, o));
    S(box(L, h, t), at(0.5, h / 2)); S(box(L, h * 0.16, t + 1.2), at(0.5, h * 0.08)); const k = Math.round(L / 3);
    for (let i = 0; i < k; i++) S(rbox(1.7, 1.7, t, 0.15), at((i + 0.5) / k, h + 0.7));
    kit.shadows.quad((ax + bx) / 2, (az + bz) / 2, L + 3, t + 6, yaw, 0.55, 0.06);
  };
  // the gate: two towers, a thick arch between them
  const gate = place('gate'), gs = (gate.from + gate.to) / 2, a = offsetPoint(gs, 11.4), b = offsetPoint(gs, -11.4), p = pointAt(gs), yaw = headingAt(gs), L = gate.to - gate.from;
  tower(a.x, a.z, 5.4, 21); tower(b.x, b.z, 5.4, 21);
  const arch = new THREE.Shape(); arch.moveTo(-9, 0); arch.lineTo(-9, 15.5); arch.lineTo(9, 15.5); arch.lineTo(9, 0); arch.lineTo(6.9, 0); arch.lineTo(6.9, 4.6);
  arch.absarc(0, 4.6, 6.9, 0, Math.PI, false); arch.lineTo(-6.9, 0); arch.closePath();
  S(new THREE.ExtrudeGeometry(arch, { depth: L - 5, bevelEnabled: true, bevelSize: 0.35, bevelThickness: 0.35, bevelSegments: 1, curveSegments: 18 }).translate(0, 0, -(L - 5) / 2), M(p.x, 0, p.z, yaw));
  for (const e of [-1, 1]) for (let i = -3; i <= 3; i++) S(rbox(1.7, 1.8, 1.6, 0.15), M(p.x, 16.3, p.z, yaw).multiply(M(i * 2.6, 0, e * (L / 2 - 3))));
  // a big shell over each mouth, with starfish either side
  for (const e of [-1, 1]) {
    const f = M(p.x, 13.3, p.z, yaw).multiply(M(0, 0, e * (L / 2 - 2), e > 0 ? 0 : Math.PI));
    for (let i = -3; i <= 3; i++) P(new THREE.CapsuleGeometry(0.44, 1.7, 3, 7), i % 2 ? '#ff9db4' : '#ffd3dc', f.clone().multiply(M(Math.sin(i * 0.33) * 1.2, Math.cos(i * 0.33) * 1.2 - 0.9, 0, 0, 1, 1, 0.8, 0, -i * 0.33)));
    for (const q of [-1, 1]) P(starGeo(1.3, 0.6), '#ff7a3c', f.clone().multiply(M(q * 5, -1.4, 0, 0, 1, 1, 1, 0, q * 0.4)));
  }
  // the keep on the infield, joined to the gate, and a lower wing on the far side
  const { x, z } = KEEP;
  S(new THREE.CylinderGeometry(17, 21, 5, 30), M(x - 1, 2, z)); kit.shadows.quad(x - 1, z, 50, 50, 0, 0.6, 0.05);
  tower(x - 1, z, 7, 34, true); tower(x - 9.5, z - 9, 4.2, 22, true); tower(x - 9.5, z + 9, 4.2, 20); tower(x + 6, z - 10, 3.9, 19); tower(x + 6, z + 10, 4, 23, true);
  wall(x - 9.5, z - 9, x + 6, z - 10, 13); wall(x - 9.5, z + 9, x + 6, z + 10, 13); wall(x - 9.5, z - 9, x - 9.5, z + 9, 13);
  
  for (const [tx, tz, r, h] of [[126, -45, 4.4, 18], [127, -66, 4.8, 24]] as const) tower(tx, tz, r, h, h > 20);
  wall(Math.max(a.x, b.x) + 4, p.z, 126, -45, 11); wall(126, -45, 127, -66, 11); wall(Math.min(a.x, b.x) - 4, p.z, x + 6, z + 10, 10);
}

/** Parasols, towels, huts, palms, buckets, shells, the lighthouse, the boardwalk's posts. */
function buildThings(kit: Kit, sand: Bucket, flora: Flora): void {
  const P = (g: THREE.BufferGeometry, c: string, m: THREE.Matrix4): void => kit.plastic.add(g, c, m), F = (g: THREE.BufferGeometry, c: string, m?: THREE.Matrix4): void => kit.fabric.add(g, c, m, TILE.fabric);
  const parasol = (x: number, z: number, c: string, q = 1, tilt = 0.12): void => {
    const f = M(x, 0, z, hash(x | 0, z | 0, 1) * 6, q, q, q, tilt), R = 9.5, n = 12;
    P(cyl(0.34, 0.34, 17, 8), CREAM, f.clone().multiply(M(0, 8.5, 0)));
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * 6.2832, a1 = ((i + 1) / n) * 6.2832, v = (a: number, r: number, y: number): number[] => [Math.cos(a) * r, y, Math.sin(a) * r], pts: number[] = [];
      for (const [r0, y0, r1, y1] of [[0, 18, R * 0.55, 16.6], [R * 0.55, 16.6, R, 13.6], [R, 13.6, R * 1.0, 12.6]] as const) { const A = v(a0, r0, y0), B = v(a1, r0, y0), C = v(a1, r1, y1), D = v(a0, r1, y1); pts.push(...A, ...C, ...D, ...A, ...B, ...C, ...A, ...D, ...C, ...A, ...C, ...B); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); F(g, i % 2 ? '#ffffff' : c, f);
    }
    P(ball(0.6, 9, 7), '#ffd23a', f.clone().multiply(M(0, 18.3, 0))); kit.shadows.quad(x + 2, z - 2, 24 * q, 24 * q, 0, 0.55, 0.05);
  };
  const towel = (x: number, z: number, yaw: number, a: string, b: string): void => { for (let i = 0; i < 7; i++) F(box(2.35, 0.3, 9), i % 2 ? a : b, M(x, 0.2, z, yaw).multiply(M((i - 3) * 2.35, 0, 0))); kit.shadows.quad(x, z, 18.5, 11, yaw, 0.45, 0.05); };
  const bucket = (x: number, z: number, q: number, c: string, trim: string, over = false): void => {
    const f = M(x, 0, z, hash(x | 0, z | 0, 2) * 6, q, q, q, over ? Math.PI / 2 - 0.12 : 0).multiply(M(0, over ? 0 : 0, over ? -3 : 0));
    P(new THREE.LatheGeometry([[0, 0.2], [2.5, 0], [3.4, 6], [3.8, 6], [3.8, 6.6], [3.2, 6.6], [2.4, 0.6]].map(([r, y]) => new THREE.Vector2(r!, y!)), 22), c, f);
    P(new THREE.TorusGeometry(3.4, 0.28, 6, 20, Math.PI), trim, f.clone().multiply(M(0, 6, 0, 0, 1, 1, 1, over ? 0 : 0.9))); if (!over) sand.add(ball(3.2, 14, 6), SAND, f.clone().multiply(M(0, 5.6, 0, 0, 1, 0.5, 1)), 26);
    P(starGeo(1.3, 0.3), trim, f.clone().multiply(M(0, 3.4, 3.05, 0, 1, 1, 1, -0.14))); kit.shadows.quad(x, z, 11 * q, 11 * q, 0, 0.65, 0.05);
  };
  const spade = (x: number, z: number, q: number, c: string, rz = 0.3): void => { const f = M(x, -1, z, hash(x | 0, z | 0, 4) * 6, q, q, q, 0, rz); P(rbox(3.4, 4.2, 0.5, 0.24), c, f.clone().multiply(M(0, 2, 0))); P(cyl(0.4, 0.4, 7, 8), c, f.clone().multiply(M(0, 7, 0))); P(new THREE.TorusGeometry(1.1, 0.36, 7, 14), c, f.clone().multiply(M(0, 11.4, 0))); };
  const shell = (x: number, z: number, q: number, c: string, d: string): void => { for (let i = -3; i <= 3; i++) P(new THREE.CapsuleGeometry(0.42, 2, 3, 6), i % 2 ? c : d, M(x, 0.45 * q, z, hash(x | 0, z | 0, 5) * 6, q, q, q).multiply(M(Math.sin(i * 0.33) * 1.4, 0.2, Math.cos(i * 0.33) * 1.4, i * 0.33, 1, 1, 1, Math.PI / 2 - 0.25))); kit.shadows.quad(x, z, 5 * q, 5 * q, 0, 0.5, 0.05); };
  // along the start straight, and round the infield
  for (const [x, z, c, q] of [[-28, 46, '#ff4f5e', 1.1], [12, 48, '#2f9bff', 1.15], [52, 47, '#ffb01f', 1.1], [-8, 14, '#37b98a', 0.95], [22, 13, '#ff7fae', 1], [52, 5, '#2f9bff', 1.05], [-50, -14, '#ffb01f', 1], [-97, -20, '#ff4f5e', 1.1], [-98, -84, '#37b98a', 1.1], [84, -20, '#ff7fae', 1.1], [122, 6, '#2f9bff', 1.15], [80, 0, '#ff4f5e', 0.95]] as const) if (offRoad(x, z) > 3.5) parasol(x, z, c, q);
  for (const [x, z, y, a, b] of [[-14, 47, 0.2, '#ffffff', '#ff7fae'], [30, 48, -0.15, '#ffd23a', '#ff8a3c'], [-22, 14, 0.4, '#ffffff', '#2f9bff'], [38, 13, -0.2, '#ffffff', '#37c26a'], [-52, -30, 1.3, '#ffd23a', '#ff5c7a'], [70, 8, 0.8, '#ffffff', '#8f5bea']] as const) if (offRoad(x, z) > 9) towel(x, z, y, a, b);
  for (const [x, z, q, a, b, o] of [[-57, -106, 2.5, '#ff4f5e', '#ffd23a', 0], [70, 42, 1.5, '#2f7fe0', '#ffd23a', 0], [-44, 46, 1.4, '#37c26a', '#ffffff', 0], [66, -22, 1.2, '#ffb01f', '#ff4f5e', 1], [-62, -62, 1.3, '#2f9bff', '#ffd23a', 0], [-98, -52, 1.6, '#ff7fae', '#ffffff', 0], [122, -14, 1.5, '#37c26a', '#ffd23a', 0], [98, 40, 1.3, '#8f5bea', '#ffd23a', 1]] as const) if (offRoad(x, z) > 4 * q) bucket(x, z, q, a, b, o === 1);
  for (const [x, z, q, c, t] of [[-48, -100, 2, '#2f9bff', 0.35], [77, 44, 1.4, '#ff8a3c', -0.3], [-57, -56, 1.2, '#ff4f5e', 0.3], [116, -20, 1.3, '#ffd23a', -0.35], [48, -12, 1.1, '#37c26a', 0.4]] as const) if (offRoad(x, z) > 3) spade(x, z, q, c, t);
  // sand mounds and a palm or two; the huts all along the back
  const palm = (x: number, z: number, h: number, lean: number): void => {
    for (let i = 0; i < 9; i++) { const u = i / 9; kit.matte.add(cyl(1.25 - u * 0.4, 1.6 - u * 0.4, h / 8.4, 9), i % 2 ? '#b98350' : '#a87342', M(x + lean * u * u * h * 0.4, (u + 0.05) * h, z, 0, 1, 1, 1, 0, -lean * u * 0.8)); }
    const tx = x + lean * h * 0.4; for (let i = 0; i < 2; i++) flora.leaves(tx, h - 1 - i, z, h * 0.62, 7, '#2f9a4a', '#a8e05a', 0.2);
    for (let i = 0; i < 3; i++) kit.matte.add(ball(1.3, 9, 7), '#7a4a2a', M(tx + Math.cos(i * 2.1) * 1.4, h - 1.4, z + Math.sin(i * 2.1) * 1.4));
    sand.add(ball(6, 14, 7), SAND, M(x, -0.8, z, 0, 1.3, 0.45, 1.2), 26); kit.shadows.quad(x, z, 15, 15, 0, 0.55, 0.06);
  };
  for (const [x, z, h, l] of [[-104, 10, 38, 0.5], [-100, -122, 42, 0.6], [132, 26, 40, -0.6], [130, -112, 44, -0.5], [-34, -6, 26, 0.4], [60, 14, 24, -0.4]] as const) if (offRoad(x, z) > 5) palm(x, z, h, l);
  const hut = (x: number, z: number, yaw: number, c: string): void => {
    const f = (dx: number, y: number, dz: number, rz = 0): THREE.Matrix4 => M(x, 0, z, yaw).multiply(M(dx, y, dz, 0, 1, 1, 1, 0, rz));
    for (let i = 0; i < 9; i++) kit.paint.add(box(2.45, 24 + (4 - Math.abs(i - 4)) * 1.55, 18), i % 2 ? '#ffffff' : c, f((i - 4) * 2.45, 13 + (4 - Math.abs(i - 4)) * 0.77, 0), TILE.paint);
    for (const e of [-1, 1]) kit.paint.add(box(16, 1.2, 21), '#fff6e6', f(e * 6.6, 30, 0, -e * 0.56), TILE.paint);
    kit.paint.add(rbox(7.5, 15, 0.8, 0.3), '#fff6e6', f(0, 9.6, 9.2), TILE.paint); kit.paint.add(rbox(6, 13.4, 0.6, 0.3), c, f(0, 9.4, 9.7), TILE.paint); P(ball(0.6, 8, 6), '#ffd23a', f(2, 9, 10.2)); P(new THREE.TorusGeometry(1.9, 0.6, 7, 18), '#ffffff', f(0, 24, 9.6)); P(new THREE.TorusGeometry(1.9, 0.64, 7, 18, 1.2), '#ff4f5e', f(0, 24, 9.62));
    kit.paint.add(box(24, 1.6, 22), '#e9c38c', f(0, 0.6, 1), TILE.paint); kit.shadows.quad(x, z, 34, 32, yaw, 0.6, 0.06);
  };
  const hc = ['#ff6f7f', '#47b4f0', '#ffc93f', '#5ccb8f', '#b48bf0', '#ff9d5c'];
  for (let i = 0; i < 8; i++) hut(-86 + i * 29, 74 + (i % 2) * 3, Math.PI, hc[i % 6]!);
  for (let i = 0; i < 4; i++) { hut(-122 - (i % 2) * 3, 34 - i * 31, Math.PI / 2, hc[(i + 2) % 6]!); hut(150 + (i % 2) * 3, 40 - i * 31, -Math.PI / 2, hc[(i + 4) % 6]!); }
  // the lighthouse in the hairpin: red and white, its lamp turning (what moves has it)
  const { x: lx, z: lz } = HOUSE;
  for (let i = 0; i < 5; i++) P(cyl(4.7 - i * 0.45, 5.15 - i * 0.45, 6, 24), i % 2 ? '#ffffff' : '#f2413a', M(lx, 5 + i * 6, lz)); P(cyl(6.6, 7.6, 3, 24), '#2f7fe0', M(lx, 1.3, lz)); P(cyl(4.4, 4.4, 0.8, 22), '#2f7fe0', M(lx, 32.4, lz));
  P(cyl(3.7, 3.7, 0.6, 22), '#ffd23a', M(lx, 38, lz)); P(new THREE.ConeGeometry(3.8, 3.4, 22), '#f2413a', M(lx, 40, lz)); P(ball(0.7, 9, 7), '#ffd23a', M(lx, 42, lz));
  for (let i = 0; i < 6; i++) { const a = i * 1.047; P(cyl(0.18, 0.18, 5.4, 5), '#ffffff', M(lx + Math.cos(a) * 3.3, 35.2, lz + Math.sin(a) * 3.3)); }
  kit.matte.add(rbox(2.6, 4.4, 0.5, 0.25), '#ffd23a', M(lx, 4.4, lz + 5)); kit.shadows.quad(lx, lz, 21, 21, 0, 0.7, 0.05);
  // the boardwalk: posts and ropes on both sides of the shortcut, cross beams under it
  const w = cuts()[0]!, rope: Array<[number, number, number]> = [];
  for (let s = w.sec.from + 5, i = 0; s < w.sec.to - 3; s += 6.4, i++) {
    const q = offsetPoint(s, w.cut * (edgeAt(s, w.cut) + 1.1)); kit.wood.add(cyl(0.55, 0.62, 5.6, 9), '#d9a566', M(q.x, 1.2, q.z), -TILE.wood); P(ball(0.72, 9, 7), i % 2 ? '#ffffff' : '#ff4f5e', M(q.x, 4.2, q.z)); rope.push([q.x, 3.2, q.z]);
    const c = offsetPoint(s, w.cut * CUT_LANE); kit.wood.add(box(8, 0.5, 1.2), '#b98350', M(c.x, 0.2, c.z, headingAt(s)), TILE.wood);
  }
  const rp: THREE.Vector3[] = []; rope.forEach((a, i) => { rp.push(new THREE.Vector3(...a)); const b = rope[i + 1]; if (b) rp.push(new THREE.Vector3((a[0] + b[0]) / 2, 2.4, (a[2] + b[2]) / 2)); });
  kit.matte.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp), rp.length * 3, 0.2, 5), '#fff3dc', new THREE.Matrix4());
  // the ramp's cheeks: heaped sand
  const ramp = place('ramp');
  for (const e of [-1, 1]) for (let i = 0; i < 4; i++) { const u = (i + 0.5) / 4, q = offsetPoint(ramp.from + u * (ramp.to - ramp.from), e * 7.4); sand.add(ball(2.6, 12, 7), SAND, M(q.x, 0, q.z, i, 1.1, 0.35 + u * 0.85, 1.25), 26); }
  // shells, starfish, pebbles beside the road; starfish in the pools
  const cs = [['#ffb3c4', '#fff0ea'], ['#ffd59a', '#fff6e4'], ['#c9b6f2', '#f6efff']] as const, stars = ['#ff7a3c', '#ff5c7a', '#ffb01f'];
  roadside(17, 2.6, 6, 91, (x, z, s, _d, r) => {
    if (offRoad(x, z) < 2.2 || inSection({ from: place('moat').from - 6, to: place('gate').to + 12 }, s)) return;
    const k = r(); if (k < 0.62 && offRoad(x, z) < 4.6) return; if (k < 0.36) { const c = cs[Math.floor(r() * 3)]!; shell(x, z, 0.8 + r() * 0.6, c[0], c[1]); } else if (k < 0.62) P(starGeo(1.7, 0.7), stars[Math.floor(r() * 3)]!, M(x, 0.35, z, r() * 6, 1, 1, 1, -Math.PI / 2 + 0.1)); else { for (let i = 0; i < 2; i++) kit.matte.add(ball(0.9 + r() * 0.7, 7, 4), i ? '#d8cdbd' : '#b8b2a8', M(x + i * 1.8, 0.35, z + r(), r() * 3, 1.25, 0.65, 1)); if (k > 0.8) flora.leaves(x - 1.4, 0, z, 5 + r() * 3, 8, '#8fae4c', '#e2dc8a', 0.06); }
  });
  POOLS.forEach(([x, z, r], i) => { P(starGeo(1.6, 0.6), stars[i]!, M(x + r * 0.4, 0.3, z, i, 1, 1, 1, -Math.PI / 2)); for (let k = 0; k < 9; k++) { const a = k * 0.7 + i; kit.matte.add(ball(1.2 + (k % 3) * 0.5, 7, 5), k % 2 ? '#a9a49c' : '#c4bbab', M(x + (Math.cos(a) * (r + 1.2)) / 0.72, 0.3, z + Math.sin(a) * (r + 1.2), k, 1.2, 0.8, 1)); } });
  // an ice cream someone dropped, and a rubber ring
  if (offRoad(-30, -4) > 6) { kit.wood.add(new THREE.ConeGeometry(2.6, 8, 16), '#e9b062', M(38, 2.2, 3, 0.4, 1, 1, 1, 1.9), 5); P(ball(3, 16, 12), '#ff9dc0', M(39.6, 2.6, 7)); P(ball(2.4, 14, 10), '#fff3dc', M(40.4, 2.2, 10)); kit.shadows.quad(39, 6, 9, 16, 0.3, 0.55, 0.05); }
  for (let i = 0; i < 8; i++) P(new THREE.TorusGeometry(4.6, 1.8, 10, 5, Math.PI / 4), i % 2 ? '#ffffff' : '#ff4f5e', M(-20, 1.5, 0, 0, 1, 1, 1, Math.PI / 2).multiply(M(0, 0, 0, 0, 1, 1, 1, 0, (i * Math.PI) / 4))); kit.shadows.quad(-20, 0, 16, 16, 0, 0.55, 0.05);
}

const CRABS = 8, BOATS = 3, GULLS = 2;
export function buildBeach(anisotropy: number, top: boolean, motion: number): Place {
  const group = new THREE.Group(), kit = newKit(top), time = { value: 0 }, flora = new Flora(9), sand = new Bucket();
  group.name = 'kartBeach';
  const maps = sandMaps(top ? 1024 : 512); maps.map.anisotropy = anisotropy;
  const floor = ground(maps.map, 70), fm = floor.material as THREE.MeshStandardMaterial;
  if (top && maps.normalMap) { maps.normalMap.wrapS = maps.normalMap.wrapT = THREE.RepeatWrapping; maps.normalMap.repeat.copy(maps.map.repeat); fm.normalMap = maps.normalMap; fm.normalScale.set(0.7, 0.7); } else maps.normalMap?.dispose();
  buildCastle(kit, sand);
  buildThings(kit, sand, flora);
  const moat = place('moat'), deck = buildTrackPieces(kit, anisotropy, [moat]), pads = buildPads(top), strings: FlagString[] = [];
  buildBoards(kit, { sharp: 0.034, skip: [{ from: moat.from - 4, to: place('gate').to + 6 }, { from: place('slalom').from + 14, to: place('slalom').to }] });
  for (const s of [LENGTH - 30, 78, 262, 322, 470, 590, 690]) if (riseAt(s) < 0.1) flagsOver(kit, s, 10.5, 2.4, strings);
  const seats: Seat[] = [];
  for (let i = 0; i < 7; i++) seats.push({ x: -24 + i * 9, y: 0.35, z: 40.5 + (i % 2) * 2, yaw: Math.PI }); // on the towels by the start, and at the bends
  for (const [s, side] of [[118, 1], [330, 1], [520, 1], [655, -1]] as const) for (const d of [-2, 2]) { const p = offsetPoint(s + d, side * (edgeAt(s, side) + 5)), n = leftAt(s); seats.push({ x: p.x, y: 0.1, z: p.z, yaw: Math.atan2(-side * n.x, -side * n.z) }); }
  const P_CRAB = seats.length, P_BOAT = P_CRAB + CRABS, P_GULL = P_BOAT + BOATS, P_LEAF = P_GULL + GULLS * 2, P_LAMP = P_LEAF + 2, P_BALL = P_LAMP + 1;
  const mv = new Movers(P_BALL + 1), crowd = new Crowd(mv, 0, seats);
  for (let i = 0; i < CRABS; i++) {
    const p = P_CRAB + i, c = i % 3 === 1 ? '#ff8a3c' : '#f2413a';
    mv.add(ball(1.5, 14, 9), c, GLOSS, p, M(0, 1.5, 0, 0, 1.25, 0.72, 0.95)); mv.add(ball(1.3, 12, 6), '#ffd9c2', GLOSS, p, M(0, 1.25, 0.25, 0, 1.2, 0.6, 0.95));
    for (const e of [-1, 1]) {
      mv.add(cyl(0.09, 0.09, 0.9, 5), c, GLOSS, p, M(e * 0.55, 2.7, 0.6)); mv.add(ball(0.36, 9, 7), '#ffffff', GLOSS, p, M(e * 0.55, 3.2, 0.62)); mv.add(ball(0.17, 6, 5), '#111111', GLOSS, p, M(e * 0.55, 3.22, 0.94));
      mv.add(new THREE.CapsuleGeometry(0.24, 1, 2, 6), c, GLOSS, p, M(e * 2.1, 1.9, 0.8, 0, 1, 1, 1, 0, -e * 0.8)); mv.add(ball(0.75, 10, 7), c, GLOSS, p, M(e * 2.6, 2.7, 0.9, 0, 0.75, 1, 0.6)); mv.add(new THREE.ConeGeometry(0.34, 0.9, 6), c, GLOSS, p, M(e * 2.25, 3.5, 0.9, 0, 1, 1, 1, 0, -e * 0.35)); mv.add(new THREE.ConeGeometry(0.34, 0.9, 6), c, GLOSS, p, M(e * 2.95, 3.45, 0.9, 0, 1, 1, 1, 0, e * 0.35));
      for (const z of [-0.7, 0, 0.7]) mv.add(new THREE.CapsuleGeometry(0.15, 1.3, 2, 5), c, GLOSS, p, M(e * 1.95, 0.75, z - 0.2, 0, 1, 1, 1, 0, e * 0.95));
    }
  }
  const hull = new THREE.Shape(); hull.moveTo(0, 6); hull.quadraticCurveTo(3.4, 2, 2.9, -4.5); hull.lineTo(-2.9, -4.5); hull.quadraticCurveTo(-3.4, 2, 0, 6);
  for (let i = 0; i < BOATS; i++) {
    const p = P_BOAT + i, c = ['#f2413a', '#2f7fe0', '#ffb01f'][i]!;
    mv.add(new THREE.ExtrudeGeometry(hull, { depth: 2.2, bevelEnabled: true, bevelSize: 0.35, bevelThickness: 0.4, bevelSegments: 2, curveSegments: 6 }).rotateX(Math.PI / 2), c, GLOSS, p, M(0, 2.1, 0)); mv.add(box(4.8, 0.3, 8), '#fff3dc', GLOSS, p, M(0, 2.5, -0.6)); mv.add(cyl(0.22, 0.26, 14, 7), '#e9c38c', SOFT, p, M(0, 9, 0.6));
    for (const [w, h, sg] of [[6, 10.5, -1], [4, 8, 1]] as const) { const t = new THREE.Shape(); t.moveTo(0, 0); t.lineTo(w, 0); t.lineTo(0, h); t.closePath(); for (const b of [0, 1]) mv.add(new THREE.ShapeGeometry(t).rotateY(b ? Math.PI : 0).translate(0, 0, b ? 0.03 : -0.03).applyMatrix4(b ? new THREE.Matrix4().makeScale(1, 1, 1) : new THREE.Matrix4()), sg < 0 ? '#ffffff' : c, SOFT, p, M(0, 4, 0.6, b ? (sg * Math.PI) / 2 + Math.PI : (sg * Math.PI) / 2)); }
  }
  for (let i = 0; i < GULLS; i++) for (const e of [0, 1]) { const p = P_GULL + i * 2 + e, sg = e ? 1 : -1; mv.add(ball(1, 9, 5), '#ffffff', SOFT, p, M(sg * 2.1, 0, 0, 0, 2.2, 0.14, 0.75)); mv.add(ball(0.7, 7, 5), '#8f9bab', SOFT, p, M(sg * 4.1, 0.02, -0.1, 0, 1, 0.15, 0.6)); if (!e) { mv.add(new THREE.CapsuleGeometry(0.75, 2.6, 4, 9).rotateX(Math.PI / 2), '#ffffff', SOFT, p); mv.add(ball(0.66, 9, 7), '#ffffff', SOFT, p, M(0, 0.4, 2.1)); mv.add(new THREE.ConeGeometry(0.22, 0.9, 6), '#ffa11f', GLOSS, p, M(0, 0.3, 3, 0, 1, 1, 1, Math.PI / 2)); for (const q of [-1, 1]) mv.add(ball(0.12, 5, 4), '#111111', GLOSS, p, M(q * 0.36, 0.6, 2.55)); } }
  // the drawbridge's two leaves: planks between orange beams, hinged at the banks, chains up to the gate
  const half = (moat.to - moat.from) / 2;
  for (const e of [0, 1]) {
    const p = P_LEAF + e;
    for (let i = 0; i < 6; i++) mv.add(box(10.3, 0.5, half / 6 - 0.1), i % 2 ? '#d9a05c' : '#c98c49', SOFT, p, M(0, -0.25, (i + 0.5) * (half / 6)));
    for (const q of [-1, 1]) { mv.add(box(0.5, 1.2, half), '#ff7a1e', GLOSS, p, M(q * 5.25, 0.1, half / 2)); mv.add(ball(0.5, 8, 6), '#ffd23a', GLOSS, p, M(q * 5.25, 0.9, half - 0.6)); }
    mv.add(box(10.3, 0.3, 0.5), TRIM_MAGENTA, GLOSS, p, M(0, 0.02, half - 0.3));
  }
  mv.add(cyl(1.7, 1.7, 3.4, 16), '#fff2a8', GLOSS, P_LAMP); for (const e of [-1, 1]) mv.add(new THREE.ConeGeometry(1.5, 1.4, 14), '#ffd23a', GLOSS, P_LAMP, M(e * 1.9, 0, 0, 0, 1, 1, 1, 0, e * 1.5708));
  const bc = ['#ff4f5e', '#ffffff', '#2f9bff', '#ffffff', '#ffd23a', '#ffffff']; for (let i = 0; i < 6; i++) mv.add(new THREE.SphereGeometry(4.2, 5, 14, (i / 6) * 6.2832, 1.0472), bc[i]!, GLOSS, P_BALL);
  const crabAt = [[24, 1], [150, 1], [282, -1], [452, -1], [556, 1], [582, -1], [612, 1], [672, 1]] as const;
  const ends = [{ p: pointAt(moat.from), yaw: headingAt(moat.from) }, { p: pointAt(moat.to), yaw: headingAt(moat.to) + Math.PI }];
  let up = 0, spray = 0;
  group.add(floor, horizon(seaHorizon, top ? 2048 : 1024, 420, 210, -28), buildWater(time), deck, buildPaint({ sharp: 0.034 }), pads, ...buildArch(kit), buildBunting(strings, time), flora.mesh(time), mv.mesh(top, 'beachLife'), kit.shadows.mesh(), ...kitMeshes(kit));
  const wallMaps = sandMaps(256), castle = sand.mesh('sand', new THREE.MeshStandardMaterial({ vertexColors: true, map: wallMaps.map, normalMap: wallMaps.normalMap ?? null, roughness: 0.95 }));
  if (castle) group.add(castle);
  const mid = pointAt((moat.from + moat.to) / 2);
  const update: Place['update'] = (dt, karts, sparks) => {
    const t = (time.value += dt), mo = 0.35 + 0.65 * motion;
    crowd.update(t, dt, karts, mo);
    crabAt.forEach(([s0, side], i) => { // they face the road and step sideways along it, stopping to think
      const c = t * 0.45 + i * 1.7, u = Math.sin(c) + 0.25 * Math.sin(c * 3), go = Math.abs(Math.cos(c) + 0.75 * Math.cos(c * 3)), s = s0 + u * 8, p = offsetPoint(s, side * (edgeAt(s, side) + 3.4)), n = leftAt(s);
      mv.place(P_CRAB + i, p.x, Math.abs(Math.sin(t * 12 + i)) * 0.35 * Math.min(1, go) * mo, p.z, 0, Math.atan2(-side * n.x, -side * n.z), Math.sin(t * 12 + i) * 0.09 * Math.min(1, go), 1.2);
    });
    for (let i = 0; i < BOATS; i++) { const a = t * 0.07 + i * 2.2; mv.place(P_BOAT + i, [6, 24, 14][i]! + Math.cos(a) * 9, -0.2 + Math.sin(t * 1.3 + i) * 0.35, [-86, -112, -158][i]! + Math.sin(a) * 10, Math.sin(t * 1.1 + i) * 0.06 * mo, -a, Math.sin(t * 0.9 + i * 2) * 0.12 * mo, 1.15 + i * 0.25); }
    for (let i = 0; i < GULLS; i++) { const a = t * (0.3 + i * 0.06) + i * 3, x = 14 + Math.cos(a) * (48 + i * 14), z = -58 + Math.sin(a) * 40, f = Math.sin(t * 6 + i) * (0.35 + 0.2 * Math.sin(t * 0.7 + i)) * mo; mv.place(P_GULL + i * 2, x, 24 + i * 6 + Math.sin(t) * 2, z, 0, Math.atan2(-Math.sin(a), Math.cos(a)), -f - 0.12, 1.3); mv.place(P_GULL + i * 2 + 1, x, 24 + i * 6 + Math.sin(t) * 2, z, 0, Math.atan2(-Math.sin(a), Math.cos(a)), f - 0.12, 1.3); }
    // up while nobody is about; down well before the first kart is there, with a small bounce
    let near = Infinity; for (const k of karts) near = Math.min(near, (k.x - mid.x) ** 2 + (k.z - mid.z) ** 2);
    const want = karts.length === 0 || near > 50 * 50 ? 1 : 0; up += Math.max(-dt * 1.5, Math.min(dt * 0.5, want - up));
    const ang = up * up * (3 - 2 * up) * 1.12;
    ends.forEach((e, i) => mv.place(P_LEAF + i, e.p.x, DECK_Y, e.p.z, -ang, e.yaw, 0));
    mv.place(P_LAMP, HOUSE.x, 34.9, HOUSE.z, 0, t * 1.4, 0);
    mv.place(P_BALL, 36, 4 + Math.abs(Math.sin(t * 1.6)) * 2.2 * mo, 20, t * 0.4, t * 0.3, 0.4);
    // spray where the waves run in under the boardwalk
    spray -= dt;
    if (spray <= 0) { spray = 0.14; const w = cuts()[0]!, s = w.sec.from + ((t * 37.7) % (w.sec.to - w.sec.from)), p = offsetPoint(s, w.cut * (edgeAt(s, w.cut) + 1.4)); if (Math.sin(t * 0.85 + 1) > 0.2) sparks.emit(PUFF, p.x, 0.5, p.z, 0, 3.4, 0, 0.94, 1, 1, 0.5, 0.7, 0.55, 8, 1, 1.8); }
  };
  update(0, [], { emit: () => undefined } as never);
  return { group, padMat: pads.material, look: LOOK, lampAt: new THREE.Vector3(0, 30, 0), update, dispose: () => mv.dispose() };
}
