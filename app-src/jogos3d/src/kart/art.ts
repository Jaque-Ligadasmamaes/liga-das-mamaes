import * as THREE from 'three';
import { coarse, fbm, hash, mulberry32, paintedTexture } from '../drag/textures';
import { TRACK_TEAL, TRIM_MAGENTA, surfaceMaps, type SurfaceMaps } from '../stunt/textures';

/**
 * Pictures painted in code for the kart playroom alone (the other modes keep their own room): the mural
 * round the walls, the foam play mat, honey boards, the view through the window and the moulded deck.
 * The canvases are painted once per page; every call gives new textures on them, so disposing a scene's
 * textures frees only its own.
 */

type G = CanvasRenderingContext2D;

const cache = new Map<string, THREE.CanvasTexture>();
function once(key: string, make: () => THREE.CanvasTexture): THREE.CanvasTexture {
  let t = cache.get(key);
  if (!t) { t = make(); cache.set(key, t); }
  const c = t.clone();
  c.needsUpdate = true;
  return c;
}
const mapsCache = new Map<string, SurfaceMaps>();
function onceMaps(key: string, anisotropy: number, make: () => SurfaceMaps): SurfaceMaps {
  let m = mapsCache.get(key);
  if (!m) { m = make(); mapsCache.set(key, m); }
  const copy = (t: THREE.CanvasTexture): THREE.CanvasTexture => { const c = t.clone(); c.anisotropy = anisotropy; c.needsUpdate = true; return c; };
  const out: SurfaceMaps = { map: copy(m.map) };
  if (m.normalMap) out.normalMap = copy(m.normalMap);
  if (m.roughnessMap) out.roughnessMap = copy(m.roughnessMap);
  return out;
}

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rgb = (c: string): [number, number, number] => { const n = parseInt(c.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

function cloud(g: G, x: number, y: number, s: number): void {
  const puffs: ReadonlyArray<readonly [number, number, number]> = [[-1.5, 0.1, 0.62], [-0.72, -0.38, 0.86], [0.22, -0.62, 1.02], [1.05, -0.2, 0.78], [1.72, 0.14, 0.52]];
  for (const [fill, dy] of [['#cfeafa', 0.16], ['#ffffff', 0]] as const) {
    g.fillStyle = fill;
    g.beginPath();
    for (const [px, py, r] of puffs) { g.moveTo(x + (px + r) * s, y + (py + dy) * s); g.arc(x + px * s, y + (py + dy) * s, r * s, 0, Math.PI * 2); }
    g.rect(x - 1.5 * s, y + (dy - 0.1) * s, 3.2 * s, 0.8 * s);
    g.fill();
  }
}

/** Draws at x, and again a picture's width either side: the mural joins up with itself. */
function wrapped(w: number, x: number, draw: (x: number) => void): void { for (const d of [-w, 0, w]) draw(x + d); }

/** How much wall one picture of the mural covers (units). */
export const MURAL_W = 151;

/** A nursery mural in flat gouache: blue sky with clouds, balloons and a rainbow, rows of round hills, a flower bank along the bottom. */
export function muralTexture(size: number): THREE.CanvasTexture {
  const t = once('mural' + size, () => paintedTexture(size, size, (g, w, h) => {
    const k = w / 1024, Y = (up: number): number => h * (1 - up);
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#2f9fe6'); sky.addColorStop(0.55, '#62bff0'); sky.addColorStop(0.8, '#a6e0f4'); sky.addColorStop(1, '#d3f1ee');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    // a rainbow over the far hills
    ['#ff7b7b', '#ffb65e', '#ffe474', '#8fdc8d', '#74b8f2', '#b79aec'].forEach((c, i) => {
      g.strokeStyle = c; g.lineWidth = 13 * k; g.beginPath(); g.arc(w * 0.7, Y(0.1), (212 - i * 13) * k, Math.PI, 0); g.stroke();
    });
    for (const [x, up, s] of [[0.1, 0.44, 30], [0.36, 0.56, 38], [0.6, 0.41, 24], [0.9, 0.52, 34], [0.2, 0.75, 44], [0.66, 0.8, 40], [0.44, 0.33, 19]] as const) wrapped(w, x * w, (px) => cloud(g, px, Y(up), s * k));
    const hills = (base: number, amp: number, color: string, light: string, n: number, ph: number): ((x: number) => number) => {
      const top = (x: number): number => Y(base + amp * (0.5 + 0.5 * Math.sin((x / w) * Math.PI * 2 * n + ph)) + amp * 0.35 * Math.sin((x / w) * Math.PI * 2 * (n + 1) + ph * 2));
      const gr = g.createLinearGradient(0, Y(base + amp * 1.3), 0, Y(base - 0.1));
      gr.addColorStop(0, light); gr.addColorStop(1, color);
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) g.lineTo(x, top(x));
      g.lineTo(w, h); g.closePath(); g.fill();
      return top;
    };
    hills(0.19, 0.08, '#7fcfc0', '#a5e2d0', 2, 0.6);
    const mid = hills(0.125, 0.075, '#5fc08a', '#8fdb97', 3, 2.2);
    const rnd = mulberry32(31);
    for (let i = 0; i < 15; i++) { // lollipop trees standing on the middle hills
      const x = ((i + 0.2 + rnd() * 0.6) / 15) * w, y = mid(x) + 4 * k, r = (12 + rnd() * 9) * k, c = ['#3da36f', '#f59d5b', '#4fb27c', '#f2788c'][i % 4]!;
      wrapped(w, x, (px) => {
        g.fillStyle = '#a97850'; g.fillRect(px - 2.5 * k, y - r * 1.5, 5 * k, r * 1.6);
        g.fillStyle = c; g.beginPath(); g.arc(px, y - r * 2, r, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.22)'; g.beginPath(); g.arc(px - r * 0.3, y - r * 2.3, r * 0.48, 0, Math.PI * 2); g.fill();
      });
    }
    const near = hills(0.062, 0.05, '#38a163', '#6cca68', 2, 4.1);
    // hot-air balloons, striped
    for (const [x, up, s, a, b] of [[0.27, 0.42, 34, '#ff6b5e', '#ffd84f'], [0.8, 0.37, 26, '#8c6ff0', '#ff9dc4'], [0.51, 0.49, 22, '#ff9c3d', '#fff2cf']] as const) {
      const cx = x * w, cy = Y(up), r = s * k;
      g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.moveTo(cx - r * 0.9, cy + r * 0.42); g.lineTo(cx - r * 0.24, cy + r * 1.5); g.lineTo(cx + r * 0.24, cy + r * 1.5); g.lineTo(cx + r * 0.9, cy + r * 0.42); g.clip();
      g.fillStyle = a; g.fillRect(cx - r, cy - r, r * 2, r * 3);
      g.fillStyle = b; for (const o of [-0.62, 0, 0.62]) { g.beginPath(); g.ellipse(cx + o * r, cy, r * 0.17, r * 1.6, 0, 0, Math.PI * 2); g.fill(); }
      g.restore();
      g.fillStyle = '#b07a48'; g.fillRect(cx - r * 0.25, cy + r * 1.8, r * 0.5, r * 0.36);
    }
    // flowers and tufts on the bank
    const petals = ['#ffffff', '#ffd84f', '#ff8fb4', '#ff7b5e', '#bfa2ff'];
    for (let i = 0; i < 80; i++) {
      const x = rnd() * w, top = near(x), y = top + 10 * k + rnd() * Math.max(0, h - top - 12 * k), r = (3 + rnd() * 3) * k;
      wrapped(w, x, (px) => {
        g.fillStyle = petals[i % 5]!;
        for (let p = 0; p < 5; p++) { const a = (p / 5) * Math.PI * 2; g.beginPath(); g.arc(px + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.72, 0, Math.PI * 2); g.fill(); }
        g.fillStyle = i % 5 === 1 ? '#ff8f3d' : '#ffc62e'; g.beginPath(); g.arc(px, y, r * 0.62, 0, Math.PI * 2); g.fill();
      });
    }
  }));
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Foam play-mat: 4 x 4 interlocking tiles, a few with a moulded shape. */
export const MAT_TILE = 16;
export function matTexture(size: number, anisotropy: number): THREE.CanvasTexture {
  const t = once('mat' + size, () => paintedTexture(size, size, (g, w) => {
    const s = w / 4;
    const A = '#63c4a4', B = '#4fb0d0', C = '#f6cd5c', D = '#a98ee0';
    const grid = [A, B, A, D, B, C, B, A, A, B, D, B, B, A, B, C];
    const at = (i: number, j: number): string => grid[((j + 4) % 4) * 4 + ((i + 4) % 4)]!;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = at(i, j); g.fillRect(i * s, j * s, s + 1, s + 1); }
    // the joints: round tabs, turn about, with a soft dark seam
    const seam = 'rgba(10,50,80,0.30)', r = s * 0.066;
    g.lineWidth = Math.max(1.5, s * 0.014);
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) for (const upright of [true, false]) {
      const n = 3;
      g.strokeStyle = seam;
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) / n, side = k % 2 ? 1 : -1;
        const x = upright ? i * s : (i + u) * s, y = upright ? (j + u) * s : j * s;
        const cx = x + (upright ? side * r * 0.72 : 0), cy = y + (upright ? 0 : side * r * 0.72);
        const own = upright ? at(side > 0 ? i - 1 : i, j) : at(i, side > 0 ? j - 1 : j);
        g.fillStyle = own;
        g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillRect(x - (upright ? r * 0.9 : r * 0.62), y - (upright ? r * 0.62 : r * 0.9), upright ? r * 1.0 * (side > 0 ? 1.5 : 1) : r * 1.24, upright ? r * 1.24 : r * 1.0 * (side > 0 ? 1.5 : 1));
      }
      for (let k = 0; k <= n; k++) { // straight runs between the tabs
        const a = Math.max(0, (k - 0.5) / n + 0.062), b = Math.min(1, (k + 0.5) / n - 0.062);
        g.beginPath();
        if (upright) { g.moveTo(i * s, (j + a) * s); g.lineTo(i * s, (j + b) * s); } else { g.moveTo((i + a) * s, j * s); g.lineTo((i + b) * s, j * s); }
        g.stroke();
      }
    }
    // moulded shapes, tone on tone
    const star = (x: number, y: number, R: number): void => { g.beginPath(); for (let p = 0; p < 10; p++) { const a = -Math.PI / 2 + (p * Math.PI) / 5, q = p % 2 ? R * 0.48 : R; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); };
    const shapes: ReadonlyArray<readonly [number, number, string]> = [[3, 0, 'star'], [1, 1, 'ring'], [2, 2, 'moon'], [3, 3, 'star'], [0, 2, 'ring'], [2, 0, 'moon']];
    for (const [i, j, k] of shapes) {
      const x = (i + 0.5) * s, y = (j + 0.5) * s, R = s * 0.25;
      g.fillStyle = 'rgba(255,255,255,0.30)'; g.strokeStyle = 'rgba(10,50,80,0.16)';
      if (k === 'star') star(x, y, R);
      else if (k === 'ring') { g.beginPath(); g.arc(x, y, R * 0.85, 0, Math.PI * 2); g.moveTo(x + R * 0.45, y); g.arc(x, y, R * 0.45, 0, Math.PI * 2, true); }
      else { g.beginPath(); g.arc(x, y, R * 0.9, 0.5, Math.PI * 1.5 + 0.5); g.quadraticCurveTo(x - R * 0.1, y + R * 0.05, x + R * 0.79, y + R * 0.43); g.closePath(); }
      g.fill(); g.stroke();
    }
    // the foam's fine speckle
    const rnd = mulberry32(9);
    for (let i = 0; i < w * 6; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.10)' : 'rgba(0,40,60,0.07)'; const q = (0.7 + rnd()) * w / 1024; g.fillRect(rnd() * w, rnd() * w, q * 1.6, q * 1.6); }
  }));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}

/** Pale honey boards round the mat: long, quiet grain. */
export function boardMaps(anisotropy: number): SurfaceMaps {
  return onceMaps('boards', anisotropy, () => {
    const N = 512, grain = coarse(64, 16, (u, v) => fbm(u, v, 40, 3, 3, 5));
    const a = rgb('#e7bd84'), b = rgb('#c98f55');
    return surfaceMaps(N, N, (x, y, u, v, o) => {
      const col = Math.floor(u * 6), across = u * 6 - col, along = (v + hash(col, 0, 3)) % 1;
      const k = Math.min(1, Math.max(0, 0.28 + (grain(u, (v + hash(col, 1, 4)) % 1) - 0.5) * 1.1 + (hash(col, along > 0.5 ? 1 : 0, 6) - 0.5) * 0.34));
      const e = Math.min(Math.min(across, 1 - across) * (N / 6), Math.min(Math.abs(along - 0.5), along, 1 - along) * N);
      const gap = 1 - 0.45 * (1 - smooth(0.4, 1.8, e));
      o.r = (a[0] * (1 - k) + b[0] * k) * gap; o.g = (a[1] * (1 - k) + b[1] * k) * gap; o.b = (a[2] * (1 - k) + b[2] * k) * gap;
      o.h = smooth(0, 4, e) * 0.5 + hash(x, y, 7) * 0.04;
    }, { normal: 1.6 });
  });
}

/** Through the window: a fresh blue morning, clouds, the round tops of trees. */
export function morningViewTexture(): THREE.CanvasTexture {
  return once('morning', () => paintedTexture(512, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#3fa4ec'); sky.addColorStop(0.7, '#a9dcf8'); sky.addColorStop(1, '#e9f7fb');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    cloud(g, w * 0.26, h * 0.3, 36); cloud(g, w * 0.75, h * 0.2, 28); cloud(g, w * 0.62, h * 0.55, 42);
    const rnd = mulberry32(17);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 12; i++) {
      const x = ((i + rnd() * 0.8) / 11) * w, r = 32 + rnd() * 24, y = h * (0.86 + row * 0.07) + rnd() * 12;
      g.fillStyle = ['#8fcf8a', '#69b96f', '#4aa35e'][row]!;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,220,0.18)'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.35, r * 0.5, 0, Math.PI * 2); g.fill();
    }
  }));
}

/**
 * The deck: moulded orange plastic, two shallow grooves between three lanes, a broad arrow pressed into the
 * middle lane that always points the way to go, a joint at each piece's end. u: across (10 units), v: along.
 */
export function kartDeckMaps(anisotropy: number): SurfaceMaps {
  return onceMaps('deck', anisotropy, () => {
    const base = rgb(TRACK_TEAL), hot = rgb('#ff9a3c'), deep = rgb('#ea5200');
    const wear = coarse(16, 64, (u, v) => fbm(u, v, 4, 12, 3, 81));
    const W = 256, H = 768, chev = 3;
    const tone = (i: number, up: number, down: number): number => { const m = base[i]! + (hot[i]! - base[i]!) * up; return m + (deep[i]! * 0.72 - m) * down; };
    return surfaceMaps(W, H, (x, y, u, v, o) => {
      const lane = Math.min(Math.abs(u - 1 / 3), Math.abs(u - 2 / 3)) * 10;       // units to a groove
      const groove = 1 - smooth(0.03, 0.1, lane), lip = smooth(0.08, 0.13, lane) * (1 - smooth(0.14, 0.3, lane));
      const along = (1 - v) * 24;                                                  // units (canvas y runs down, v up)
      const joint = Math.min(along, 24 - along), jg = 1 - smooth(0.04, 0.13, joint), jl = smooth(0.1, 0.17, joint) * (1 - smooth(0.18, 0.42, joint));
      // chevrons pressed in the middle lane, three to a piece
      const cu = Math.abs(u - 0.5) * 10, q = (((along + cu * 0.85) % (24 / chev)) + 24 / chev) % (24 / chev);
      const arrow = cu < 1.25 ? smooth(1.0, 1.12, q) * (1 - smooth(2.05, 2.17, q)) * (1 - smooth(1.15, 1.25, cu)) : 0;
      // every other half piece a shade apart: the road's rhythm at speed
      const band = along % 12 < 6 ? 1 : 0;
      const w0 = wear(u, v), n = (hash(x, y, 82) - 0.5) * 0.02;
      const mixHot = Math.min(1, arrow * 0.62 + lip * 0.5 + jl * 0.55 + band * 0.16), mixDeep = Math.min(1, groove * 0.75 + jg * 0.8 + (w0 - 0.5) * 0.12 * (1 - arrow));
      const dn = Math.max(0, mixDeep);
      o.r = tone(0, mixHot, dn) + n; o.g = tone(1, mixHot, dn) + n; o.b = tone(2, mixHot, dn) + n;
      o.h = 0.6 - groove * 0.45 - jg * 0.5 - arrow * 0.16;
      o.ro = 0.55 + (w0 - 0.5) * 0.14 + hash(x >> 2, y >> 2, 83) * 0.04 + arrow * 0.08;
    }, { normal: 2.2, rough: true, anisotropy });
  });
}

/**
 * A boost pad lit from inside: a blue plate, bright chevrons running forward, a frame, and its glow lying on
 * the road round it. `uv` runs 0..1 over the pad and past it by the margin; `uTime` moves it.
 */
export function boostMaterial(top: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGain: { value: top ? 1.35 : 1 }, uBase: { value: new THREE.Color(TRIM_MAGENTA) } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; uniform float uGain; uniform vec3 uBase; varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * vec2(3.4, 6.0);
  vec2 q = abs(p) - vec2(1.45, 2.75);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.25;      // to the plate's rounded edge
  float inside = 1.0 - smoothstep(-0.03, 0.03, d);
  float frame = smoothstep(-0.26, -0.2, d) * inside;
  float run = fract((p.y + 3.0 + abs(p.x) * -0.75) / 1.5 - uTime * 1.6);
  float chev = smoothstep(0.08, 0.16, run) * (1.0 - smoothstep(0.5, 0.58, run)) * (1.0 - smoothstep(1.05, 1.15, abs(p.x)));
  float wave = 0.72 + 0.28 * sin(p.y * 1.4 - uTime * 7.0);
  vec3 c = uBase * 0.8 + vec3(0.0, 0.1, 0.22) * wave;
  c = mix(c, vec3(1.0, 0.82, 0.12) * uGain * (0.85 + 0.25 * wave), chev);
  c = mix(c, vec3(0.75, 0.97, 1.0) * uGain, frame);
  float halo = exp(-max(d, 0.0) * 3.0) * 0.55 * (0.8 + 0.2 * sin(uTime * 5.0)) * (1.0 - smoothstep(0.75, 1.05, d));
  gl_FragColor = vec4(mix(vec3(1.0, 0.86, 0.25), c, inside), max(inside, halo));
  #include <colorspace_fragment>
}`,
  });
}
