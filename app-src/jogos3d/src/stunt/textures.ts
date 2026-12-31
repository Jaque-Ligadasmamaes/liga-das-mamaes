import * as THREE from 'three';
import { coarse, fbm, hash, mulberry32, paintedTexture } from '../drag/textures';

/**
 * Canvas textures for the toy bedroom, painted in code from fixed seeds: nothing downloaded and
 * nothing readable (no letters, no brands). The room is meant to look like a macro photograph of a
 * real bedroom floor, so most surfaces come with a roughness and a normal map worked out from a
 * height field: oak boards with grain and gaps, a braided rug, a quilted patchwork, painted wooden
 * blocks worn at the edges, corrugated cardboard with tape, moulded orange track with joints.
 * Without a 2D context (jsdom) each texture stays blank but is a real, disposable texture.
 */

type Ctx2D = CanvasRenderingContext2D;

/** Track colours the family chose: orange deck and rails, blue bases and joints (names kept from the first palette). */
export const TRACK_TEAL = '#ff6a08';
export const RAIL_YELLOW = '#f25a00';
export const TRIM_MAGENTA = '#0a55f5';

export interface SurfaceMaps { map: THREE.CanvasTexture; normalMap?: THREE.CanvasTexture; roughnessMap?: THREE.CanvasTexture }

/** One pixel's output: sRGB colour 0..1, height 0..1 (for the normal map), roughness 0..1. */
interface Px { r: number; g: number; b: number; h: number; ro: number }

function canvas2d(w: number, h: number): { canvas: HTMLCanvasElement; g: Ctx2D | null } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  let g: Ctx2D | null = null;
  try { g = canvas.getContext('2d'); } catch { g = null; }
  return { canvas, g };
}

function tex(canvas: HTMLCanvasElement, srgb: boolean, wrap: boolean, anisotropy = 4): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const frac = (x: number): number => x - Math.floor(x);
const hex = (c: string): [number, number, number] => { const k = new THREE.Color(c); k.convertLinearToSRGB(); return [k.r, k.g, k.b]; };

/**
 * Paints colour, normal and roughness maps pixel by pixel. `fn` fills `o` for each pixel (u, v in 0..1).
 * `normal` is the bump strength (0 = no normal map), `rough` whether to keep a roughness map.
 * Height differences wrap round the edges, so tiling textures stay seamless.
 */
export function surfaceMaps(
  w: number, h: number, fn: (x: number, y: number, u: number, v: number, o: Px) => void,
  opts: { normal?: number; rough?: boolean; wrap?: boolean; anisotropy?: number; after?: (g: Ctx2D, w: number, h: number) => void } = {},
): SurfaceMaps {
  const wrap = opts.wrap ?? true, an = opts.anisotropy ?? 4;
  const col = canvas2d(w, h);
  const nrm = opts.normal ? canvas2d(w, h) : null;
  const rgh = opts.rough ? canvas2d(w, h) : null;
  const g = col.g;
  if (g && typeof g.createImageData === 'function') {
    const img = g.createImageData(w, h);
    const hf = nrm ? new Float32Array(w * h) : null;
    const rImg = rgh?.g ? rgh.g.createImageData(w, h) : null;
    const o: Px = { r: 0, g: 0, b: 0, h: 0, ro: 0.5 };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        o.h = 0; o.ro = 0.5;
        fn(x, y, (x + 0.5) / w, (y + 0.5) / h, o);
        const i = (y * w + x) * 4;
        img.data[i] = clamp01(o.r) * 255; img.data[i + 1] = clamp01(o.g) * 255; img.data[i + 2] = clamp01(o.b) * 255; img.data[i + 3] = 255;
        if (hf) hf[y * w + x] = o.h;
        if (rImg) { const r = clamp01(o.ro) * 255; rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = r; rImg.data[i + 3] = 255; }
      }
    }
    g.putImageData(img, 0, 0);
    opts.after?.(g, w, h);
    if (rImg && rgh?.g) rgh.g.putImageData(rImg, 0, 0);
    if (hf && nrm?.g) {
      const nImg = nrm.g.createImageData(w, h);
      const k = opts.normal!;
      for (let y = 0; y < h; y++) {
        const ya = wrap ? (y - 1 + h) % h : Math.max(0, y - 1), yb = wrap ? (y + 1) % h : Math.min(h - 1, y + 1);
        for (let x = 0; x < w; x++) {
          const xa = wrap ? (x - 1 + w) % w : Math.max(0, x - 1), xb = wrap ? (x + 1) % w : Math.min(w - 1, x + 1);
          const nx = -(hf[y * w + xb]! - hf[y * w + xa]!) * k;
          const ny = (hf[yb * w + x]! - hf[ya * w + x]!) * k;
          const len = Math.hypot(nx, ny, 1);
          const i = (y * w + x) * 4;
          nImg.data[i] = (nx / len * 0.5 + 0.5) * 255;
          nImg.data[i + 1] = (ny / len * 0.5 + 0.5) * 255;
          nImg.data[i + 2] = (1 / len * 0.5 + 0.5) * 255;
          nImg.data[i + 3] = 255;
        }
      }
      nrm.g.putImageData(nImg, 0, 0);
    }
  }
  const out: SurfaceMaps = { map: tex(col.canvas, true, wrap, an) };
  if (nrm) out.normalMap = tex(nrm.canvas, false, wrap, an);
  if (rgh) out.roughnessMap = tex(rgh.canvas, false, wrap, an);
  return out;
}

const mapCache = new Map<string, SurfaceMaps>();
/**
 * The canvases are painted once per page and kept: each call hands out new textures on the same
 * pictures, so a second run (or a second block) costs no painting, and disposing one frees only its own.
 */
function cachedMaps(key: string, make: () => SurfaceMaps, anisotropy: number): SurfaceMaps {
  let m = mapCache.get(key);
  if (!m) { m = make(); mapCache.set(key, m); }
  const copy = (t: THREE.CanvasTexture): THREE.CanvasTexture => { const k = t.clone(); k.anisotropy = anisotropy; k.needsUpdate = true; return k; };
  const out: SurfaceMaps = { map: copy(m.map) };
  if (m.normalMap) out.normalMap = copy(m.normalMap);
  if (m.roughnessMap) out.roughnessMap = copy(m.roughnessMap);
  return out;
}

/** Alpha mask (0..1 per pixel) of shapes drawn on a canvas; null without a 2D context. */
function mask(w: number, h: number, draw: (g: Ctx2D) => void): Float32Array | null {
  const { g } = canvas2d(w, h);
  if (!g || typeof g.getImageData !== 'function') return null;
  draw(g);
  const d = g.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = d[i * 4 + 3]! / 255;
  return out;
}

function star(g: Ctx2D, x: number, y: number, r: number, points = 5, inner = 0.45, rot = -Math.PI / 2): void {
  g.beginPath();
  for (let i = 0; i <= points * 2; i++) {
    const a = rot + (i * Math.PI) / points;
    const rr = i % 2 === 0 ? r : r * inner;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath();
}

function heart(g: Ctx2D, x: number, y: number, r: number): void {
  g.beginPath();
  g.moveTo(x, y + r * 0.9);
  g.bezierCurveTo(x - r * 1.5, y - r * 0.1, x - r * 0.7, y - r * 1.2, x, y - r * 0.45);
  g.bezierCurveTo(x + r * 0.7, y - r * 1.2, x + r * 1.5, y - r * 0.1, x, y + r * 0.9);
  g.closePath();
}

// ---- the floor ---------------------------------------------------------------------------------

/** Board layout of the oak floor: `cols` boards across one tile, two butt joints per column. */
export function plankAt(u: number, v: number, cols = 6): { col: number; board: number; across: number; along: number; len: number } {
  const col = Math.min(cols - 1, Math.max(0, Math.floor(u * cols)));
  const c1 = 0.1 + hash(col, 1, 71) * 0.35, c2 = c1 + 0.3 + hash(col, 2, 71) * 0.3;
  const piece = v >= c1 && v < c2 ? 1 : 2; // the wrap joins the last piece to the first
  const start = piece === 1 ? c1 : c2;
  const len = piece === 1 ? c2 - c1 : 1 - (c2 - c1);
  return { col, board: col * 3 + piece, across: u * cols - col, along: frac(v - start), len };
}

/** Satin-varnished oak boards: grain, figure, a gap between boards, slightly worn tone variation. */
function makeFloorMaps(anisotropy: number, size = 1024): SurfaceMaps {
  const cols = 6;
  const grainA = coarse(size / 8, size / 2, (u, v) => fbm(u, v, 64, 6, 3, 5));
  const figure = coarse(size / 8, size / 8, (u, v) => fbm(u, v, 12, 4, 3, 9));
  const wear = coarse(size / 16, size / 16, (u, v) => fbm(u, v, 5, 5, 3, 13));
  const c1 = hex('#c49a6c'), c2 = hex('#9c7048'), c3 = hex('#d6b082');
  return surfaceMaps(size, size, (x, y, u, v, o) => {
    const p = plankAt(u, v, cols);
    const bs = hash(p.board, 0, 3);
    const tone = 0.84 + bs * 0.24;
    // the figure: arches and streaks along the board, offset per board
    const t = p.across * 2.2 + figure(u, frac(v + bs)) * 3.5 + bs * 9;
    const ring = Math.pow(Math.abs(Math.sin(Math.PI * t)), 5);
    const streak = grainA(u, frac(v + bs * 0.37));
    const pore = hash(x, y, 11) < 0.04 ? 1 : 0;
    let k = (0.5 + (streak - 0.5) * 1.2) * 0.6 + ring * 0.35 - pore * 0.12;
    k = clamp01(k);
    const pick = hash(p.board, 1, 3);
    const base = pick < 0.33 ? c1 : pick < 0.66 ? c3 : c1;
    const r = (base[0] * (1 - k) + c2[0] * k) * tone, g = (base[1] * (1 - k) + c2[1] * k) * tone, b = (base[2] * (1 - k) + c2[2] * k) * tone;
    // gaps: the long edges of each board and the butt joints
    const ex = Math.min(p.across, 1 - p.across) * (size / cols);           // px to the long edge
    const ey = Math.min(p.along, p.len - p.along) * size;                  // px to the butt joint
    const e = Math.min(ex, ey);
    const gap = 1 - smooth(0.6, 2.2, e);
    const bevel = smooth(0, 5, e);
    const dark = 1 - gap * 0.7;
    const w0 = wear(u, v);
    o.r = r * dark * (0.96 + w0 * 0.08); o.g = g * dark * (0.96 + w0 * 0.08); o.b = b * dark * (0.96 + w0 * 0.08);
    o.h = bevel * 0.6 + streak * 0.08 - ring * 0.05 - pore * 0.05;
    o.ro = 0.34 + streak * 0.1 + (w0 - 0.5) * 0.16 + gap * 0.5 + bs * 0.06;
  }, { normal: 2.2, rough: true, anisotropy });
}

/** Painted wall: a soft two-tone striped wallpaper with a paper grain. One tile is about 70 units. */
function makeWallMaps(): SurfaceMaps {
  const a = hex('#f6f4ef'), b = hex('#cfe2f0');
  const blot = coarse(32, 32, (u, v) => fbm(u, v, 4, 4, 3, 21));
  return surfaceMaps(512, 512, (x, y, u, v, o) => {
    const s = frac(u * 8);
    const inB = s > 0.5 ? 1 : 0;
    const edge = Math.min(Math.abs(s - 0.5), s, 1 - s) * 64; // px to a stripe edge
    const line = 1 - smooth(0.4, 1.4, edge);
    const n = hash(x, y, 4) * 0.03 + (blot(u, v) - 0.5) * 0.03;
    const c = inB ? b : a;
    o.r = c[0] + n - line * 0.03; o.g = c[1] + n - line * 0.03; o.b = c[2] + n - line * 0.02;
    o.h = hash(x >> 1, y >> 1, 8) * 0.25 + inB * 0.15;
    // a fine pin-dot on the blue stripes
    if (inB && Math.hypot(frac(u * 64) - 0.5, frac(v * 64) - 0.5) < 0.12) { o.r += 0.03; o.g += 0.03; o.b += 0.03; o.h += 0.3; }
  }, { normal: 1.2 });
}

/** A braided round rug: rings of plaited wool in warm, cheerful colours. Mapped on a disc. */
function makeRugMaps(size: number): SurfaceMaps {
  const rings = ['#dcb45a', '#ece3d2', '#ece3d2', '#c97a5c', '#c97a5c', '#ece3d2', '#5f9aa3', '#5f9aa3', '#ece3d2', '#dcb45a', '#8aa978', '#8aa978', '#ece3d2', '#c97a5c', '#5c7ea3', '#5c7ea3', '#ece3d2']
    .map(hex);
  const bw = 0.5 / 30; // ring width in u (radius 0.5): about 2 units, a real braid at toy scale
  return surfaceMaps(size, size, (x, y, u, v, o) => {
    const dx = u - 0.5, dy = v - 0.5;
    const r = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx) / (Math.PI * 2) + 0.5;
    const i = Math.floor(r / bw);
    const q = r / bw - i;
    const n = Math.max(5, Math.round((2 * Math.PI * (i + 0.5) * bw) / (bw * 0.7)));
    const p = frac(a * n + (i % 2) * 0.5);
    const yc = q - 0.5;
    // three strands plaited: chevrons pointing along the ring
    const strand = frac(p * 1 + Math.abs(yc) * 1.4);
    const bump = Math.pow(Math.sin(Math.PI * strand), 0.8) * (1 - Math.pow(Math.abs(yc) * 2, 6));
    const c = rings[i % rings.length]!;
    const alt = strand < 0.5 ? 1 : 0.92;
    const fib = 0.9 + hash(x, y, 2) * 0.2;
    const shade = (0.72 + 0.28 * bump) * alt * fib;
    o.r = c[0] * shade; o.g = c[1] * shade; o.b = c[2] * shade;
    o.h = bump * 0.8 + hash(x, y, 3) * 0.1;
    o.ro = 1;
  }, { normal: 3, wrap: false });
}

/** Patchwork quilt: printed cotton squares (dots, gingham, little flowers, stripes), puffed and stitched. */
function makeQuiltMaps(): SurfaceMaps {
  const cols = ['#9cc7e8', '#f4cf6a', '#f2a7a0', '#a9d1a0', '#f3ece0', '#c7b3e3'].map(hex);
  const n = 4, sq = 1 / n;
  return surfaceMaps(512, 512, (x, y, u, v, o) => {
    const cx = Math.floor(u / sq), cy = Math.floor(v / sq);
    const lu = u / sq - cx, lv = v / sq - cy;
    const pick = (cx * 7 + cy * 3) % cols.length;
    const c = cols[pick]!;
    const kind = (cx + cy * 2) % 4;
    let pr = 0;                                  // print: 1 where a lighter motif sits
    if (kind === 0) pr = Math.hypot(frac(lu * 8) - 0.5, frac(lv * 8 + (Math.floor(lu * 8) % 2) * 0.5) - 0.5) < 0.18 ? 1 : 0;
    else if (kind === 1) pr = ((frac(lu * 7) < 0.5 ? 1 : 0) + (frac(lv * 7) < 0.5 ? 1 : 0)) * 0.5;
    else if (kind === 2) { const fx = frac(lu * 4) - 0.5, fy = frac(lv * 4) - 0.5, ang = Math.atan2(fy, fx), rr = Math.hypot(fx, fy); pr = rr < 0.2 * (0.6 + 0.4 * Math.cos(ang * 5)) ? 1 : 0; if (rr < 0.05) pr = -1; }
    else pr = frac(lu * 10) < 0.3 ? 0.8 : 0;
    const light = pr > 0 ? 0.25 * pr : pr < 0 ? -0.25 : 0;
    // puff: each square bulges, the seams sink
    const ex = Math.min(lu, 1 - lu), ey = Math.min(lv, 1 - lv);
    const puff = Math.sin(Math.PI * Math.min(1, lu)) * Math.sin(Math.PI * Math.min(1, lv));
    const seam = 1 - smooth(0.005, 0.03, Math.min(ex, ey));
    const stitch = Math.min(ex, ey) > 0.035 && Math.min(ex, ey) < 0.05 && frac((ex < ey ? lv : lu) * 30) < 0.5 ? 1 : 0;
    const weave = (hash(x, y, 5) - 0.5) * 0.05 + ((x + y) % 2) * 0.015;
    const shade = 0.82 + 0.18 * puff - seam * 0.25;
    o.r = (c[0] + (1 - c[0]) * light + weave) * shade; o.g = (c[1] + (1 - c[1]) * light + weave) * shade; o.b = (c[2] + (1 - c[2]) * light + weave) * shade;
    if (stitch) { o.r = o.r * 0.7 + 0.28; o.g = o.g * 0.7 + 0.28; o.b = o.b * 0.7 + 0.28; }
    o.h = puff * 0.9 - seam * 0.4 + weave * 2;
  }, { normal: 4 });
}

/** Tiles multiplied by vertex colours: near-white so a mesh's own colour shows, with the material's relief. */
function makeWeaveMaps(): SurfaceMaps {
  return surfaceMaps(256, 256, (x, y, _u, _v, o) => {
    const warp = (x % 4 < 2) !== (y % 4 < 2) ? 1 : 0;
    const k = 0.9 + warp * 0.05 + hash(x, y, 31) * 0.05;
    o.r = o.g = o.b = k;
    o.h = warp * 0.5 + hash(x >> 2, y, 3) * 0.3;
  }, { normal: 1.5 });
}

function makeFurMaps(): SurfaceMaps {
  const clump = coarse(64, 64, (u, v) => fbm(u, v, 16, 16, 3, 61));
  return surfaceMaps(256, 256, (x, y, u, v, o) => {
    const c = clump(u, v);
    const k = 0.72 + c * 0.3 + (hash(x, y, 62) - 0.5) * 0.14;
    o.r = o.g = o.b = k;
    o.h = c * 0.8 + hash(x, y, 63) * 0.5;
  }, { normal: 4 });
}

/** Light wood grain, multiplied by the vertex colour (pale for maple and pine, deeper for oak). */
function makeWoodMaps(): SurfaceMaps {
  const fig = coarse(32, 128, (u, v) => fbm(u, v, 4, 16, 3, 41));
  const streak = coarse(16, 256, (u, v) => fbm(u, v, 2, 96, 3, 43));
  return surfaceMaps(512, 512, (x, y, u, v, o) => {
    const t = v * 14 + fig(u, v) * 2;
    const ring = Math.pow(Math.abs(Math.sin(Math.PI * t)), 6);
    const s = streak(u, v);
    const k = 1 - ring * 0.12 - (s - 0.5) * 0.16 - hash(x, y, 44) * 0.03;
    o.r = k; o.g = k * 0.94; o.b = k * 0.86;
    o.h = s * 0.4 - ring * 0.2;
  }, { normal: 1.2 });
}

/** Painted surfaces: an even coat with the faintest roller mottle. */
function makePaintMaps(): SurfaceMaps {
  const blot = coarse(32, 32, (u, v) => fbm(u, v, 8, 8, 3, 51));
  return surfaceMaps(256, 256, (x, y, u, v, o) => {
    const k = 0.97 + (blot(u, v) - 0.5) * 0.05;
    o.r = o.g = o.b = k;
    o.h = blot(u, v) * 0.5 + hash(x, y, 52) * 0.08;
  }, { normal: 1 });
}

/** The page block of a book seen from its edge: fine lines of paper. */
function makePaperMaps(): SurfaceMaps {
  return surfaceMaps(64, 256, (x, y, _u, _v, o) => {
    const k = 0.93 + hash(0, y, 71) * 0.07 - (y % 3 === 0 ? 0.08 : 0);
    o.r = k; o.g = k * 0.98; o.b = k * 0.92;
    o.h = y % 3 === 0 ? 0 : 0.5;
  }, { normal: 1.5 });
}

// ---- the toys ----------------------------------------------------------------------------------

/** The orange deck of one track piece (24 units long): moulded plastic, a joint, pin marks, faint tyre wear. */
export const DECK_PIECE = 24;
function makeDeckMaps(anisotropy: number): SurfaceMaps {
  const base = hex(TRACK_TEAL);
  const wear = coarse(16, 64, (u, v) => fbm(u, v, 4, 12, 3, 81));
  const W = 128, H = 768;
  return surfaceMaps(W, H, (x, y, u, v, o) => {
    const edge = Math.min(u, 1 - u);
    const ao = 0.82 + 0.18 * smooth(0, 0.12, edge);
    const tyre = Math.exp(-Math.pow((Math.abs(u - 0.5) - 0.22) / 0.06, 2)) * smooth(0.35, 0.7, wear(u, v));
    const n = (hash(x, y, 82) - 0.5) * 0.025;
    // the joint: a fine groove at the piece's end, with the connector's slot outline near it
    const jy = Math.min(y, H - y);
    const groove = 1 - smooth(0.5, 2, jy);
    const slot = (jy > 8 && jy < 40 && Math.abs(u - 0.5) < 0.18 && (jy < 10 || jy > 38 || Math.abs(Math.abs(u - 0.5) - 0.17) < 0.012)) ? 1 : 0;
    const pin = [0.3, 0.7].some(pv => Math.hypot((u - 0.5) * W, (v - pv) * H) < 5 && Math.hypot((u - 0.5) * W, (v - pv) * H) > 3.5) ? 1 : 0;
    const k = ao * (1 - groove * 0.6) * (1 - slot * 0.12) * (1 - pin * 0.08) * (1 - tyre * 0.12);
    o.r = base[0] * k + n; o.g = base[1] * k + n; o.b = base[2] * k + n;
    o.h = 0.5 - groove * 0.5 - slot * 0.15 - pin * 0.1 + (1 - smooth(0, 0.05, edge)) * 0.2;
    o.ro = 0.28 + tyre * 0.25 + hash(x >> 2, y >> 2, 83) * 0.05 + groove * 0.2;
  }, { normal: 2.5, rough: true, anisotropy });
}

/** Wooden blocks: a 4 x 2 atlas of painted faces with a shape each; the paint chipped at the edges shows the wood. */
export const BLOCK_COLORS = ['#e8473c', '#f6b72f', '#2f7fe0', '#3cb465', '#9a5bd6', '#f2802f', '#ec5d9b', '#1fb0aa'] as const;
function makeBlockMaps(): SurfaceMaps {
  const W = 512, H = 256, s = 128, k = s / 256;
  const shapes = mask(W, H, (g) => {
    g.fillStyle = '#fff';
    BLOCK_COLORS.forEach((_, i) => {
      const cx = (i % 4) * s + s / 2, cy = Math.floor(i / 4) * s + s / 2;
      switch (i % 4) {
        case 0: star(g, cx, cy + 6 * k, 78 * k); break;
        case 1: heart(g, cx, cy + 8 * k, 62 * k); break;
        case 2: g.beginPath(); g.arc(cx, cy, 64 * k, 0, Math.PI * 2); break;
        default: g.beginPath(); g.moveTo(cx, cy - 68 * k); g.lineTo(cx + 72 * k, cy + 56 * k); g.lineTo(cx - 72 * k, cy + 56 * k); g.closePath();
      }
      g.fill();
    });
  });
  const chip = coarse(128, 64, (u, v) => fbm(u, v, 48, 24, 3, 91));
  const grain = coarse(64, 256, (u, v) => fbm(u, v, 6, 48, 3, 92));
  const wood = hex('#e6c48e'), woodDark = hex('#c39a62'), cream = hex('#f7f0de');
  const cols = BLOCK_COLORS.map(hex);
  return surfaceMaps(W, H, (x, y, u, v, o) => {
    const i = Math.floor(x / s) + Math.floor(y / s) * 4;
    const lx = (x % s) / s, ly = (y % s) / s;
    const e = Math.min(lx, 1 - lx, ly, 1 - ly);               // 0 at the face's edge
    const gr = grain(u, v);
    const wk = clamp01(0.5 + (gr - 0.5) * 2 + Math.pow(Math.abs(Math.sin(v * 80 + gr * 6)), 8) * 0.3);
    const wr = wood[0] * (1 - wk * 0.5) + woodDark[0] * wk * 0.5, wg = wood[1] * (1 - wk * 0.5) + woodDark[1] * wk * 0.5, wb = wood[2] * (1 - wk * 0.5) + woodDark[2] * wk * 0.5;
    // the routed rim is bare, varnished wood; inside, paint that wears off near the rim
    const rim = e < 0.07 ? 1 : 0;
    const worn = rim ? 1 : smooth(0.74, 0.8, chip(u, v) + (0.12 - Math.min(0.12, e)) * 2.6); // chips along the edges, rarely inside
    const sym = shapes ? shapes[y * W + x]! : 0;
    const c = cols[i]!;
    const thin = 0.92 + gr * 0.12;                           // grain showing through thin paint
    let r = c[0] * thin, g = c[1] * thin, b = c[2] * thin;
    if (sym > 0) { r = r * (1 - sym) + cream[0] * sym; g = g * (1 - sym) + cream[1] * sym; b = b * (1 - sym) + cream[2] * sym; }
    o.r = r * (1 - worn) + wr * worn; o.g = g * (1 - worn) + wg * worn; o.b = b * (1 - worn) + wb * worn;
    const bevel = smooth(0, 0.07, e);
    o.h = bevel * 0.7 + sym * 0.12 + (1 - worn) * 0.05 + gr * 0.04;
    o.ro = (rim ? 0.55 : 0.4) + worn * 0.15 + hash(x >> 3, y >> 3, 93) * 0.06;
  }, { normal: 3, rough: true, wrap: false });
}

/** Corrugated cardboard: kraft fibres, faint flutes, a strip of glossy tape and printed shapes (no words). */
function makeCardboardMaps(): SurfaceMaps {
  const W = 512, H = 256;
  const ink = mask(W, H, (g) => {
    g.strokeStyle = '#000';
    g.lineWidth = 7;
    g.lineCap = 'round';
    for (const x of [W * 0.72, W * 0.82]) { // "this way up" arrows
      g.beginPath(); g.moveTo(x, H * 0.78); g.lineTo(x, H * 0.42); g.moveTo(x - 14, H * 0.54); g.lineTo(x, H * 0.42); g.lineTo(x + 14, H * 0.54); g.stroke();
    }
    g.beginPath(); // a little glass
    g.moveTo(W * 0.2, H * 0.4); g.lineTo(W * 0.28, H * 0.4); g.lineTo(W * 0.26, H * 0.57); g.lineTo(W * 0.22, H * 0.57); g.closePath();
    g.moveTo(W * 0.24, H * 0.57); g.lineTo(W * 0.24, H * 0.74); g.moveTo(W * 0.21, H * 0.74); g.lineTo(W * 0.27, H * 0.74);
    g.stroke();
    g.lineWidth = 3;
    g.strokeRect(W * 0.14, H * 0.32, W * 0.2, H * 0.5);
  });
  const blot = coarse(64, 32, (u, v) => fbm(u, v, 12, 6, 3, 101));
  const kraft = hex('#b98a56'), tape = hex('#d9b77c');
  return surfaceMaps(W, H, (x, y, u, v, o) => {
    const fib = hash(x, y >> 1, 102);
    const flute = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 64);
    const b0 = blot(u, v);
    const k = 0.9 + (b0 - 0.5) * 0.18 + (fib - 0.5) * 0.08 + flute * 0.03;
    let r = kraft[0] * k, g = kraft[1] * k, b = kraft[2] * k;
    let ro = 0.88, h = flute * 0.5 + fib * 0.1;
    const inTape = v > 0.03 && v < 0.15;
    if (inTape) {
      const wr = 0.5 + 0.5 * Math.sin(u * 90 + Math.sin(u * 13) * 2);
      r = tape[0] * (0.95 + wr * 0.08); g = tape[1] * (0.95 + wr * 0.08); b = tape[2] * (0.95 + wr * 0.06);
      ro = 0.25; h = 0.7 + wr * 0.05;
    }
    const a = ink ? ink[y * W + x]! * (0.75 + b0 * 0.2) : 0;
    if (a > 0 && !inTape) { r = r * (1 - a) + 0.27 * a; g = g * (1 - a) + 0.17 * a; b = b * (1 - a) + 0.1 * a; }
    o.r = r; o.g = g; o.b = b; o.h = h; o.ro = ro;
  }, { normal: 2, rough: true });
}

/** Through the window: late-afternoon sky, the soft, out-of-focus tops of trees, a bright glow low on the right. */
export function windowViewTexture(): THREE.CanvasTexture {
  return paintedTexture(512, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#8cc3ec');
    sky.addColorStop(0.55, '#cfe4f2');
    sky.addColorStop(0.85, '#fbe8c8');
    sky.addColorStop(1, '#ffe2b0');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    const sun = g.createRadialGradient(w * 0.85, h * 0.62, 0, w * 0.85, h * 0.62, w * 0.5);
    sun.addColorStop(0, 'rgba(255,250,225,1)');
    sun.addColorStop(0.25, 'rgba(255,236,190,0.6)');
    sun.addColorStop(1, 'rgba(255,236,190,0)');
    g.fillStyle = sun;
    g.fillRect(0, 0, w, h);
    // out-of-focus foliage: many soft discs (a bokeh of leaves)
    const rnd = mulberry32(17);
    for (let i = 0; i < 240; i++) {
      const x = rnd() * w, y = h * (0.55 + rnd() * 0.5) - (x < w * 0.35 ? h * 0.25 * rnd() : 0);
      const r = 14 + rnd() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const green = rnd() < 0.5 ? '96,140,70' : '120,160,80';
      gr.addColorStop(0, `rgba(${green},0.55)`);
      gr.addColorStop(1, `rgba(${green},0)`);
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 40; i++) { // sparkles of light between the leaves
      const x = rnd() * w, y = h * (0.5 + rnd() * 0.45), r = 3 + rnd() * 7;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,248,220,0.8)');
      gr.addColorStop(1, 'rgba(255,248,220,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  });
}

/** Curtain linen: warm yellow, a fine slub weave and soft fold shading. */
function makeCurtainMaps(): SurfaceMaps {
  const c = hex('#f0c75e');
  return surfaceMaps(256, 256, (x, y, u, _v, o) => {
    const fold = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 3);
    const slub = hash(x >> 2, y, 111) * 0.06 + ((x + y) % 2) * 0.02;
    const k = 0.84 + fold * 0.16 + slub;
    o.r = c[0] * k; o.g = c[1] * k; o.b = c[2] * k;
    o.h = slub * 3;
  }, { normal: 1.2 });
}

/** A vinyl ball: six slices of colour round u with fine welded seams, white caps. */
export function ballTexture(): THREE.CanvasTexture {
  return paintedTexture(512, 256, (g, w, h) => {
    const cols = ['#e8434f', '#f7f3ea', '#f5b82e', '#f7f3ea', '#2f7fe0', '#f7f3ea'];
    cols.forEach((c, i) => { g.fillStyle = c; g.fillRect((i * w) / 6, 0, w / 6 + 1, h); });
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let i = 0; i < 6; i++) g.fillRect((i * w) / 6 - 1, 0, 2, h);
    g.fillStyle = '#f7f3ea';
    g.fillRect(0, 0, w, h * 0.08);
    g.fillRect(0, h * 0.92, w, h * 0.08);
  });
}

/** Booster pad: bright chevrons on blue, pointing along v (the direction of travel). A printed sticker. */
export function boosterTexture(): THREE.CanvasTexture {
  return paintedTexture(128, 256, (g, w, h) => {
    g.fillStyle = TRIM_MAGENTA;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffe14d';
    for (let i = 0; i < 3; i++) {
      const y = h - 30 - i * 78;
      g.beginPath();
      g.moveTo(w * 0.12, y); g.lineTo(w * 0.5, y - 50); g.lineTo(w * 0.88, y); g.lineTo(w * 0.88, y + 24); g.lineTo(w * 0.5, y - 26); g.lineTo(w * 0.12, y + 24);
      g.closePath(); g.fill();
    }
    g.strokeStyle = '#ffffff';
    g.lineWidth = 8;
    g.strokeRect(4, 4, w - 8, h - 8);
  });
}

/** Chequered flag cloth for the finish arch. */
export function chequerTexture(cols: number, rows: number): THREE.CanvasTexture {
  return paintedTexture(cols * 32, rows * 32, (g) => {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      g.fillStyle = (r + c) % 2 === 0 ? '#f4f1ea' : '#1c1c24';
      g.fillRect(c * 32, r * 32, 32, 32);
    }
  });
}

/** Stripes for the start gate posts: orange and blue bands. */
export function stripeTexture(): THREE.CanvasTexture {
  const t = paintedTexture(64, 64, (g, w, h) => {
    g.fillStyle = RAIL_YELLOW;
    g.fillRect(0, 0, w, h);
    g.fillStyle = TRIM_MAGENTA;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w / 2, 0); g.lineTo(0, h / 2); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(w, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.lineTo(0, h); g.closePath(); g.fill();
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** The window's patch of sunlight on the floor: two panes and the frame's bars, soft edged. Linear, for additive light. */
export function sunPatchTexture(): THREE.CanvasTexture {
  const W = 256, H = 256;
  const m = surfaceMaps(W, H, (_x, _y, u, v, o) => {
    const soft = 0.03;
    const inside = smooth(0, soft, u) * smooth(0, soft, 1 - u) * smooth(0, soft, v) * smooth(0, soft, 1 - v);
    const bar = smooth(0.012, 0.012 + soft, Math.abs(u - 0.5));
    const bar2 = smooth(0.008, 0.008 + soft, Math.abs(v - 0.5));
    const k = inside * bar * bar2;
    o.r = o.g = o.b = k;
  }, { wrap: false });
  m.map.colorSpace = THREE.NoColorSpace;
  return m.map;
}

/** Soft rounded-square shadow (black, with alpha) for the contact shadows under props and the car. */
export function softShadowTexture(): THREE.CanvasTexture {
  return paintedTexture(128, 128, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = Math.max(0, Math.abs((x + 0.5) / w - 0.5) * 2 - 0.35) / 0.65;
      const dy = Math.max(0, Math.abs((y + 0.5) / h - 0.5) * 2 - 0.35) / 0.65;
      const d = Math.min(1, Math.hypot(dx, dy));
      const a = Math.pow(1 - d, 2.2);
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
      img.data[i + 3] = a * 255;
    }
    g.putImageData(img, 0, 0);
  });
}

// ---- cached entry points ----------------------------------------------------------------------

export function floorMaps(anisotropy: number, size = 1024): SurfaceMaps {
  return cachedMaps('floorMaps:' + size, () => makeFloorMaps(anisotropy, size), anisotropy);
}

export function wallMaps(): SurfaceMaps {
  return cachedMaps('wallMaps', () => makeWallMaps(), 4);
}

export function rugMaps(size = 1024): SurfaceMaps {
  return cachedMaps('rugMaps:' + size, () => makeRugMaps(size), 4);
}

export function quiltMaps(): SurfaceMaps {
  return cachedMaps('quiltMaps', () => makeQuiltMaps(), 4);
}

export function weaveMaps(): SurfaceMaps {
  return cachedMaps('weaveMaps', () => makeWeaveMaps(), 4);
}

export function furMaps(): SurfaceMaps {
  return cachedMaps('furMaps', () => makeFurMaps(), 4);
}

export function woodMaps(): SurfaceMaps {
  return cachedMaps('woodMaps', () => makeWoodMaps(), 4);
}

export function paintMaps(): SurfaceMaps {
  return cachedMaps('paintMaps', () => makePaintMaps(), 4);
}

export function paperMaps(): SurfaceMaps {
  return cachedMaps('paperMaps', () => makePaperMaps(), 4);
}

export function deckMaps(anisotropy: number): SurfaceMaps {
  return cachedMaps('deckMaps', () => makeDeckMaps(anisotropy), anisotropy);
}

export function blockMaps(): SurfaceMaps {
  return cachedMaps('blockMaps', () => makeBlockMaps(), 4);
}

export function cardboardMaps(): SurfaceMaps {
  return cachedMaps('cardboardMaps', () => makeCardboardMaps(), 4);
}

export function curtainMaps(): SurfaceMaps {
  return cachedMaps('curtainMaps', () => makeCurtainMaps(), 4);
}
