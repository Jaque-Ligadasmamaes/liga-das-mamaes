import * as THREE from 'three';

/**
 * Procedural canvas textures for the night street. Everything is painted in code from fixed seeds,
 * so the street looks the same on every run and nothing is downloaded. Without a 2D context (jsdom
 * in the tests) every texture stays blank but is still a real, disposable texture.
 */

type Ctx2D = CanvasRenderingContext2D;

/** Small deterministic generator. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function context(w: number, h: number): { canvas: HTMLCanvasElement; g: Ctx2D | null } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  let g: Ctx2D | null = null;
  try { g = canvas.getContext('2d'); } catch { g = null; }
  return { canvas, g };
}

function toTexture(canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

/** Texture painted on a 2D canvas. */
export function paintedTexture(w: number, h: number, paint: (g: Ctx2D, w: number, h: number) => void, srgb = true): THREE.CanvasTexture {
  const { canvas, g } = context(w, h);
  if (g) paint(g, w, h);
  return toTexture(canvas, srgb);
}

// ---- noise ---------------------------------------------------------------------------------------

export function hash(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Value noise that tiles with the given lattice periods. */
function noise(x: number, y: number, px: number, py: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = smooth(x - xi);
  const fy = smooth(y - yi);
  const x0 = ((xi % px) + px) % px;
  const y0 = ((yi % py) + py) % py;
  const x1 = (x0 + 1) % px;
  const y1 = (y0 + 1) % py;
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Tileable fractal noise in [0, 1]; u and v in [0, 1) map once onto the texture. */
export function fbm(u: number, v: number, cellsU: number, cellsV: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let cu = cellsU;
  let cv = cellsV;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(u * cu, v * cv, cu, cv, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    cu *= 2;
    cv *= 2;
  }
  return sum / norm;
}

/**
 * Samples a tileable function from a coarse grid with bilinear filtering: the smooth noise layers
 * do not need computing at every pixel, which keeps the big textures quick to paint on a phone.
 */
export function coarse(gw: number, gh: number, fn: (u: number, v: number) => number): (u: number, v: number) => number {
  const grid = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) grid[y * gw + x] = fn(x / gw, y / gh);
  return (u, v) => {
    const fx = u * gw;
    const fy = v * gh;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const xa = ((x0 % gw) + gw) % gw;
    const ya = ((y0 % gh) + gh) % gh;
    const xb = (xa + 1) % gw;
    const yb = (ya + 1) % gh;
    const a = grid[ya * gw + xa]!;
    const b = grid[ya * gw + xb]!;
    const c = grid[yb * gw + xa]!;
    const d = grid[yb * gw + xb]!;
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoothstep = (a: number, b: number, x: number): number => smooth(clamp01((x - a) / (b - a)));

// ---- asphalt ---------------------------------------------------------------------------------------

export interface AsphaltSpec {
  /** Road width in metres, covered once across the texture. */
  widthM: number;
  /** Road length covered by one texture tile. */
  tileM: number;
  /** Lane centres, in metres from the middle of the road. */
  lanes: number[];
  /** Also make roughness (wet puddles, polished tyre tracks) and normal (grain) maps. */
  detail: boolean;
}

export interface AsphaltMaps { map: THREE.CanvasTexture; roughnessMap?: THREE.CanvasTexture; normalMap?: THREE.CanvasTexture }

/**
 * Worn, damp asphalt: aggregate grain, blotchy wear, rubbered tyre tracks, an oil streak down each
 * lane, repair patches, cracks, a wet gutter at each edge, and worn white paint (edge lines and a
 * dashed centre line, 6 m on and 6 m off). With `detail`, puddles are much smoother than the rest.
 */
export function asphaltMaps(spec: AsphaltSpec, w = 512, h = 1024): AsphaltMaps {
  const albedo = context(w, h);
  const rough = spec.detail ? context(w, h) : null;
  const normal = spec.detail ? context(w, h) : null;
  const g = albedo.g;
  if (g) {
    const rnd = mulberry32(7);
    const tileM = spec.tileM;
    const half = spec.widthM / 2;
    const patches: Array<{ x0: number; x1: number; z0: number; z1: number; d: number }> = [];
    for (let i = 0; i < 3; i++) {
      const x0 = -half + 0.6 + rnd() * (spec.widthM - 4);
      const z0 = rnd() * (tileM - 5);
      patches.push({ x0, x1: x0 + 1.2 + rnd() * 2.5, z0, z1: z0 + 1.5 + rnd() * 3.5, d: rnd() < 0.5 ? -0.022 : 0.018 });
    }
    const img = g.createImageData(w, h);
    const rImg = rough?.g ? rough.g.createImageData(w, h) : null;
    const height = spec.detail ? new Float32Array(w * h) : null;
    const lineX = half - 0.4;
    const blotchAt = coarse(w / 4, h / 4, (u, v) => fbm(u, v, 6, 12, 4, 11));
    const fineAt = coarse(w / 2, h / 2, (u, v) => fbm(u, v, 48, 96, 2, 23));
    const oilAt = coarse(w / 4, h / 4, (u, v) => fbm(u, v, 10, 40, 3, 31));
    const puddleAt = coarse(w / 8, h / 8, (u, v) => fbm(u, v, 4, 8, 3, 41));
    const wearAt = coarse(w / 4, h / 4, (u, v) => fbm(u, v, 12, 24, 3, 53));
    const LINE_W = 0.15;
    for (let y = 0; y < h; y++) {
      const v = y / h;
      const z = v * tileM;
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const mx = (u - 0.5) * spec.widthM;
        const grain = hash(x, y, 3);
        const stone = grain > 0.985 ? 1 : 0;
        const blotch = blotchAt(u, v);
        const fine = fineAt(u, v);
        let l = 0.118 + (blotch - 0.5) * 0.07 + (fine - 0.5) * 0.04 + (grain - 0.5) * 0.045 + stone * 0.07;
        let r = 0.92 - (grain - 0.5) * 0.12;
        // tyre tracks and an oil streak in each lane
        let wear = 0;
        let oil = 0;
        for (const lc of spec.lanes) {
          for (const side of [-0.78, 0.78]) {
            const d = mx - lc - side;
            wear = Math.max(wear, Math.exp(-(d * d) / (2 * 0.22 * 0.22)));
          }
          const d = mx - lc;
          if (Math.abs(d) < 0.9) oil = Math.max(oil, Math.exp(-(d * d) / (2 * 0.3 * 0.3)) * smoothstep(0.45, 0.75, oilAt(u, v)));
        }
        l -= wear * 0.028 + oil * 0.045;
        r -= wear * 0.28 + oil * 0.3;
        // wet gutter along both kerbs
        const edge = half - Math.abs(mx);
        const gutter = 1 - smoothstep(0.05, 0.5, edge);
        l -= gutter * 0.04;
        r -= gutter * 0.55;
        // repair patches with a darker seam
        for (const p of patches) {
          if (mx > p.x0 && mx < p.x1 && z > p.z0 && z < p.z1) {
            l += p.d;
            const seam = Math.min(mx - p.x0, p.x1 - mx, z - p.z0, p.z1 - z);
            if (seam < 0.04) l -= 0.04;
          }
        }
        // puddles: slightly darker and far smoother
        const puddle = smoothstep(0.58, 0.68, puddleAt(u, v));
        l -= puddle * 0.03;
        r = r * (1 - puddle) + 0.12 * puddle;
        // worn white paint
        const inEdgeLine = Math.abs(Math.abs(mx) - lineX) < LINE_W / 2;
        const inDash = Math.abs(mx) < LINE_W / 2 && (z % 12) < 6;
        if (inEdgeLine || inDash) {
          const keep = (0.55 + 0.45 * smoothstep(0.25, 0.55, wearAt(u, v))) * (grain > 0.12 ? 1 : 0.3);
          const a = 0.82 * keep;
          l = l * (1 - a) + 0.74 * a;
          r = r * (1 - a) + 0.75 * a;
        }
        const i = (y * w + x) * 4;
        const c = Math.round(clamp01(l) * 255);
        img.data[i] = c;
        img.data[i + 1] = c;
        img.data[i + 2] = Math.min(255, Math.round(c * 1.07 + 2));
        img.data[i + 3] = 255;
        if (rImg) {
          const rc = Math.round(clamp01(r) * 255);
          rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rc;
          rImg.data[i + 3] = 255;
        }
        if (height) height[y * w + x] = grain * 0.12 + stone * 0.35 + fine * 0.9 + blotch * 0.6 - wear * 0.25;
      }
    }
    g.putImageData(img, 0, 0);
    if (rImg && rough?.g) rough.g.putImageData(rImg, 0, 0);
    // hairline cracks over the albedo
    g.strokeStyle = 'rgba(4,4,6,0.75)';
    g.lineWidth = 1.2;
    for (let i = 0; i < 9; i++) {
      let x = rnd() * w;
      let y = rnd() * h;
      g.beginPath();
      g.moveTo(x, y);
      let dir = rnd() * Math.PI * 2;
      for (let s = 0; s < 18 + rnd() * 30; s++) {
        dir += (rnd() - 0.5) * 1.1;
        x += Math.cos(dir) * 4;
        y += Math.sin(dir) * 4;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    if (height && normal?.g) {
      const nImg = normal.g.createImageData(w, h);
      const k = 1.6;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const hx = height[y * w + ((x + 1) % w)]! - height[y * w + ((x - 1 + w) % w)]!;
          const hy = height[((y + 1) % h) * w + x]! - height[((y - 1 + h) % h) * w + x]!;
          let nx = -hx * k;
          let ny = hy * k;
          const len = Math.hypot(nx, ny, 1);
          nx /= len;
          ny /= len;
          const i = (y * w + x) * 4;
          nImg.data[i] = Math.round((nx * 0.5 + 0.5) * 255);
          nImg.data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
          nImg.data[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
          nImg.data[i + 3] = 255;
        }
      }
      normal.g.putImageData(nImg, 0, 0);
    }
  }
  const maps: AsphaltMaps = { map: toTexture(albedo.canvas, true) };
  if (rough) maps.roughnessMap = toTexture(rough.canvas, false);
  if (normal) maps.normalMap = toTexture(normal.canvas, false);
  return maps;
}

// ---- concrete, paving --------------------------------------------------------------------------

/** Weathered concrete: formwork seams, blotches and rain streaks running down. Tiles every way. */
export function concreteTexture(base: number, seed: number): THREE.CanvasTexture {
  const { canvas, g } = context(256, 256);
  if (g) {
    const w = 256;
    const h = 256;
    const img = g.createImageData(w, h);
    const blotchAt = coarse(64, 64, (u, v) => fbm(u, v, 4, 4, 4, seed));
    const streakAt = coarse(128, 32, (u, v) => fbm(u, v, 24, 2, 3, seed + 5));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const v = y / h;
        let l = base + (blotchAt(u, v) - 0.5) * 0.12 + (hash(x, y, seed) - 0.5) * 0.05;
        l -= smoothstep(0.55, 0.9, streakAt(u, v)) * 0.08; // vertical rain streaks
        if (y % 128 < 2) l -= 0.05; // formwork seam
        const c = Math.round(clamp01(l) * 255);
        const i = (y * w + x) * 4;
        img.data[i] = c;
        img.data[i + 1] = Math.round(c * 0.98);
        img.data[i + 2] = Math.round(c * 0.95);
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }
  const tex = toTexture(canvas, true);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Pavement slabs: a 2 by 2 grid of concrete slabs with dark joints and stains. Tiles every way. */
export function pavingTexture(): THREE.CanvasTexture {
  const { canvas, g } = context(256, 256);
  if (g) {
    const w = 256;
    const h = 256;
    const img = g.createImageData(w, h);
    const blotchAt = coarse(64, 64, (u, v) => fbm(u, v, 4, 4, 4, 61));
    const stainAt = coarse(32, 32, (u, v) => fbm(u, v, 3, 3, 3, 71));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const v = y / h;
        const slab = (x >> 7) + 2 * (y >> 7);
        let l = 0.25 + (hash(slab, 1, 9) - 0.5) * 0.05 + (blotchAt(u, v) - 0.5) * 0.1 + (hash(x, y, 8) - 0.5) * 0.06;
        l -= smoothstep(0.62, 0.8, stainAt(u, v)) * 0.07; // damp stains
        if (x % 128 < 3 || y % 128 < 3) l = 0.07; // joints
        const c = Math.round(clamp01(l) * 255);
        const i = (y * w + x) * 4;
        img.data[i] = Math.round(c * 1.02);
        img.data[i + 1] = c;
        img.data[i + 2] = Math.round(c * 0.97);
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }
  const tex = toTexture(canvas, true);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Start line: a worn white band. */
export function startLineTexture(): THREE.CanvasTexture {
  return paintedTexture(256, 16, (g, w, h) => {
    const rnd = mulberry32(5);
    g.fillStyle = '#d8d6cc';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      g.fillStyle = `rgba(24,24,30,${0.4 + rnd() * 0.6})`;
      g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2);
    }
  });
}

export function checkerTexture(cols: number, rows: number): THREE.CanvasTexture {
  return paintedTexture(cols * 16, rows * 16, (g) => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        g.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#0b0b0f';
        g.fillRect(c * 16, r * 16, 16, 16);
      }
    }
  });
}

// ---- buildings -----------------------------------------------------------------------------------

/** Facade tile: 16 bays (3 m) by 16 floors (3.5 m), so one tile covers 48 m by 56 m. */
export const FACADE_TILE_W = 48;
export const FACADE_TILE_H = 56;

/**
 * A dark facade with small windows: about a quarter lit in warm tones (curtains, a lamp glow, the odd
 * cool TV), the rest dark glass catching a little sky. Floor slabs and pilasters break the grid.
 */
export function facadeTexture(): THREE.CanvasTexture {
  const tex = paintedTexture(512, 1024, (g, w, h) => {
    const rnd = mulberry32(21);
    const cols = 16;
    const rows = 16;
    const cw = w / cols;
    const ch = h / rows;
    g.fillStyle = '#17161b';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) { // stained render
      const l = 14 + Math.floor(rnd() * 16);
      g.fillStyle = `rgba(${l + 4},${l + 2},${l},0.5)`;
      g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 6, 2 + rnd() * 10);
    }
    for (let r = 0; r < rows; r++) {
      g.fillStyle = '#25232a'; // floor slab
      g.fillRect(0, r * ch + ch - 6, w, 4);
    }
    const warm = ['#ffc777', '#ffd590', '#ffe2b0', '#f5b25e', '#ffcf86'];
    // lit windows cluster: a lit flat tends to light two neighbouring windows
    let litRun = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 7;
        const y = r * ch + 16;
        const ww = cw - 14;
        const wh = ch - 30;
        const lit = litRun > 0 || rnd() < 0.17;
        litRun = lit ? (litRun > 0 ? litRun - 1 : Math.floor(rnd() * 3)) : 0;
        if (lit) {
          const tv = rnd() < 0.08;
          const base = tv ? '#8fb4ff' : warm[Math.floor(rnd() * warm.length)]!;
          const grad = g.createLinearGradient(0, y, 0, y + wh);
          grad.addColorStop(0, base);
          grad.addColorStop(1, tv ? '#3a4c80' : '#8a5a2a');
          g.globalAlpha = 0.55 + rnd() * 0.45;
          g.fillStyle = grad;
          g.fillRect(x, y, ww, wh);
          g.globalAlpha = 1;
          if (rnd() < 0.5) { // blinds half down
            g.fillStyle = 'rgba(60,40,24,0.75)';
            g.fillRect(x, y, ww, wh * (0.2 + rnd() * 0.5));
          }
          if (rnd() < 0.3) { // a figure or plant in silhouette
            g.fillStyle = 'rgba(30,20,14,0.7)';
            g.fillRect(x + ww * rnd() * 0.6, y + wh * 0.4, ww * 0.3, wh * 0.6);
          }
        } else {
          const l = 18 + Math.floor(rnd() * 14);
          const grad = g.createLinearGradient(0, y, 0, y + wh);
          grad.addColorStop(0, `rgb(${l + 6},${l + 10},${l + 22})`);
          grad.addColorStop(1, `rgb(${l - 6},${l - 4},${l + 2})`);
          g.fillStyle = grad;
          g.fillRect(x, y, ww, wh);
        }
        g.fillStyle = '#0c0c10'; // mullion
        g.fillRect(x + ww / 2 - 1, y, 2, wh);
        g.fillStyle = '#34313a'; // sill
        g.fillRect(x - 2, y + wh, ww + 4, 3);
      }
    }
    for (let c = 0; c < cols; c += 4) { // pilasters every four bays
      g.fillStyle = 'rgba(40,38,46,0.9)';
      g.fillRect(c * cw - 2, 0, 5, h);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Four shopfronts stacked in rows (0 to 3): lit interiors behind glass, a coloured fascia band. */
export function shopfrontTexture(): THREE.CanvasTexture {
  return paintedTexture(512, 512, (g, w) => {
    const rnd = mulberry32(77);
    const rowH = 128;
    const styles = [
      { light: '#ffd9a0', deep: '#7a4a22', band: '#c8402a' },
      { light: '#dff3ff', deep: '#3d6a88', band: '#1d8f6a' },
      { light: '#ffe6b8', deep: '#8a5a26', band: '#2a4fa8' },
      { light: '#ffc6e8', deep: '#6a2d5c', band: '#d6a21e' },
    ];
    styles.forEach((s, row) => {
      const y0 = row * rowH;
      g.fillStyle = '#121116';
      g.fillRect(0, y0, w, rowH);
      g.fillStyle = s.band; // fascia
      g.fillRect(0, y0 + 4, w, 22);
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.fillRect(0, y0 + 4, w, 3);
      const grad = g.createLinearGradient(0, y0 + 30, 0, y0 + rowH - 6);
      grad.addColorStop(0, s.light);
      grad.addColorStop(1, s.deep);
      g.fillStyle = grad;
      g.fillRect(8, y0 + 32, w - 16, rowH - 40);
      for (let i = 0; i < 14; i++) { // shelves and people inside, in silhouette
        g.fillStyle = `rgba(30,20,20,${0.25 + rnd() * 0.4})`;
        g.fillRect(12 + rnd() * (w - 40), y0 + 50 + rnd() * 40, 8 + rnd() * 30, 10 + rnd() * 40);
      }
      g.fillStyle = '#0d0d11'; // frames and a door
      for (let x = 8; x < w; x += 96) g.fillRect(x, y0 + 32, 5, rowH - 40);
      g.fillRect(w * 0.42, y0 + 34, 44, rowH - 42);
      g.fillStyle = s.light;
      g.globalAlpha = 0.5;
      g.fillRect(w * 0.42 + 6, y0 + 40, 32, rowH - 54);
      g.globalAlpha = 1;
    });
  });
}

/** Four blade signs side by side (columns 0 to 3): neon tubes around generic words. */
export function bladeSignTexture(): THREE.CanvasTexture {
  return paintedTexture(512, 512, (g) => {
    const signs = [
      { word: 'PIZZA', color: '#ff5a3c' },
      { word: 'HOTEL', color: '#33d6ff' },
      { word: 'BAR', color: '#ff3fbf' },
      { word: '24H', color: '#7dff6a' },
    ];
    const cw = 128;
    signs.forEach((s, i) => {
      const x0 = i * cw;
      g.fillStyle = '#0e0d14';
      g.fillRect(x0, 0, cw, 512);
      g.fillStyle = '#1a1822';
      g.fillRect(x0 + 6, 6, cw - 12, 500);
      g.shadowColor = s.color;
      g.shadowBlur = 14;
      g.strokeStyle = s.color;
      g.lineWidth = 5;
      g.strokeRect(x0 + 14, 14, cw - 28, 484);
      g.fillStyle = '#fff6ee';
      g.font = 'bold 74px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const letters = s.word.split('');
      const step = 440 / letters.length;
      letters.forEach((ch, k) => {
        g.shadowBlur = 18;
        g.fillStyle = s.color;
        g.fillText(ch, x0 + cw / 2, 40 + step * (k + 0.5));
        g.shadowBlur = 0;
        g.fillStyle = 'rgba(255,250,240,0.85)';
        g.fillText(ch, x0 + cw / 2, 40 + step * (k + 0.5));
      });
      g.shadowBlur = 0;
    });
  });
}

/** A green direction sign with an arrow and two made-up destinations. */
export function roadSignTexture(left: string, right: string): THREE.CanvasTexture {
  return paintedTexture(512, 192, (g, w, h) => {
    g.fillStyle = '#0f6a3c';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#f2f2f2';
    g.lineWidth = 6;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#f4f4f0';
    g.font = 'bold 54px sans-serif';
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillText(left, 92, h * 0.34);
    g.fillText(right, 92, h * 0.7);
    const arrow = (x: number, y: number, dir: number): void => {
      g.save();
      g.translate(x, y);
      g.rotate(dir);
      g.beginPath();
      g.moveTo(0, -24);
      g.lineTo(18, -2);
      g.lineTo(7, -2);
      g.lineTo(7, 22);
      g.lineTo(-7, 22);
      g.lineTo(-7, -2);
      g.lineTo(-18, -2);
      g.closePath();
      g.fill();
      g.restore();
    };
    arrow(52, h * 0.34, 0);
    arrow(52, h * 0.7, Math.PI / 2);
  });
}

// ---- lights ---------------------------------------------------------------------------------------

export function radialTexture(stops: Array<[number, string]>, size = 128): THREE.CanvasTexture {
  return paintedTexture(size, size, (g) => {
    const c = size / 2;
    const grad = g.createRadialGradient(c, c, 0, c, c, c);
    for (const [at, color] of stops) grad.addColorStop(at, color);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  });
}

/** A lamp's reflection on wet asphalt: a soft streak, brightest in its middle, broken by the grain. */
export function glintTexture(): THREE.CanvasTexture {
  return paintedTexture(64, 256, (g, w, h) => {
    const rnd = mulberry32(13);
    const across = g.createLinearGradient(0, 0, w, 0);
    across.addColorStop(0, 'rgba(255,190,120,0)');
    across.addColorStop(0.5, 'rgba(255,210,150,1)');
    across.addColorStop(1, 'rgba(255,190,120,0)');
    g.fillStyle = across;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-in';
    const along = g.createLinearGradient(0, 0, 0, h);
    along.addColorStop(0, 'rgba(0,0,0,0)');
    along.addColorStop(0.3, 'rgba(0,0,0,0.9)');
    along.addColorStop(0.55, 'rgba(0,0,0,0.6)');
    along.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = along;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 400; i++) { // broken up by the asphalt texture
      g.fillStyle = `rgba(0,0,0,${0.3 + rnd() * 0.5})`;
      g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 4);
    }
    g.globalCompositeOperation = 'source-over';
  });
}

export function speedTexture(): THREE.CanvasTexture {
  const tex = paintedTexture(128, 256, (g, w, h) => {
    const rnd = mulberry32(99);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 34; i++) { // thin light dashes that rush under the car
      const len = 30 + rnd() * 90;
      g.fillStyle = `rgba(200,225,255,${0.25 + rnd() * 0.55})`;
      g.fillRect(rnd() * w, rnd() * h, 1.5, len);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// ---- vegetation ------------------------------------------------------------------------------------

/** A palm in silhouette: a gently curved ringed trunk and a crown of drooping fronds. */
export function palmTexture(): THREE.CanvasTexture {
  return paintedTexture(256, 512, (g, w, h) => {
    const rnd = mulberry32(31);
    g.clearRect(0, 0, w, h);
    const topX = w * 0.55;
    const topY = h * 0.2;
    g.strokeStyle = '#3a2e24';
    g.lineCap = 'round';
    for (let y = h; y > topY; y -= 2) { // trunk, thinner at the top
      const t = (h - y) / (h - topY);
      const x = w * 0.48 + (topX - w * 0.48) * t * t;
      g.lineWidth = 15 - t * 6;
      g.strokeStyle = y % 10 < 3 ? '#2a2019' : '#43362a';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y - 2.5);
      g.stroke();
    }
    for (let f = 0; f < 11; f++) { // fronds
      const ang = -Math.PI / 2 + (f / 10 - 0.5) * Math.PI * 1.9 + (rnd() - 0.5) * 0.3;
      const len = 90 + rnd() * 30;
      g.strokeStyle = '#1f3a22';
      g.lineWidth = 3;
      g.beginPath();
      const pts: Array<[number, number]> = [];
      for (let s = 0; s <= 12; s++) {
        const t = s / 12;
        const px = topX + Math.cos(ang) * len * t;
        const py = topY + Math.sin(ang) * len * t + t * t * 55; // droop
        pts.push([px, py]);
        if (s === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.stroke();
      g.strokeStyle = rnd() < 0.5 ? '#2c5530' : '#24482a';
      g.lineWidth = 2;
      for (let s = 1; s < pts.length; s++) { // leaflets
        const [px, py] = pts[s]!;
        const ll = 22 * (1 - s / pts.length) + 6;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(ang + 1.9) * ll, py + Math.sin(ang + 1.9) * ll + 8);
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(ang - 1.9) * ll, py + Math.sin(ang - 1.9) * ll + 8);
        g.stroke();
      }
    }
  });
}

/** A street tree: a slim trunk and a rounded, leafy crown. */
export function treeTexture(): THREE.CanvasTexture {
  return paintedTexture(256, 256, (g, w, h) => {
    const rnd = mulberry32(37);
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#33281f';
    g.fillRect(w / 2 - 6, h * 0.5, 12, h * 0.5);
    g.strokeStyle = '#33281f';
    g.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(w / 2, h * 0.65);
      g.lineTo(w / 2 + (rnd() - 0.5) * 120, h * 0.35);
      g.stroke();
    }
    for (let i = 0; i < 260; i++) { // leaf clumps, darker underneath
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd());
      const x = w / 2 + Math.cos(a) * r * w * 0.42;
      const y = h * 0.34 + Math.sin(a) * r * h * 0.28;
      const shade = 30 + Math.floor((1 - (y / h)) * 40 + rnd() * 25);
      g.fillStyle = `rgb(${Math.floor(shade * 0.55)},${shade + 12},${Math.floor(shade * 0.6)})`;
      g.beginPath();
      g.arc(x, y, 6 + rnd() * 10, 0, Math.PI * 2);
      g.fill();
    }
  });
}

// ---- sky ------------------------------------------------------------------------------------------

/**
 * Night sky for an inside-out sphere (canvas top is the zenith, the middle row the horizon): a deep
 * blue zenith, low cloud lit purple and orange from below by the city, a few stars in the gaps, and
 * the fog colour from the horizon down so distant blocks melt into it.
 */
export function skyTexture(haze: string): THREE.CanvasTexture {
  const tex = paintedTexture(1024, 512, (g, w, h) => {
    const rnd = mulberry32(1234);
    const horizon = h / 2;
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#04050c');
    grad.addColorStop(0.22, '#090b1a');
    grad.addColorStop(0.38, '#161630');
    grad.addColorStop(0.45, '#2c1e3c');
    grad.addColorStop(0.485, '#57303e');
    grad.addColorStop(0.497, '#6e3f36');
    grad.addColorStop(0.5, haze);
    grad.addColorStop(1, haze);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) { // stars, fading out towards the glow
      const y = rnd() * horizon * 0.85;
      g.fillStyle = `rgba(210,220,255,${(0.35 + rnd() * 0.65) * (1 - y / horizon)})`;
      g.fillRect(rnd() * w, y, rnd() < 0.15 ? 2 : 1, 1);
    }
    // cloud banks: soft masses, flatter towards the horizon, their undersides lit by the city
    const puff = (x: number, y: number, rx: number, ry: number, rgb: string, a: number): void => {
      for (const dx of [0, -w, w]) { // wrap round the seam
        if (dx !== 0 && Math.abs(x + dx - w / 2) > w / 2 + rx) continue;
        g.save();
        g.translate(x + dx, y);
        g.scale(1, ry / rx);
        const cg = g.createRadialGradient(0, 0, 0, 0, 0, rx);
        cg.addColorStop(0, `rgba(${rgb},${a})`);
        cg.addColorStop(0.6, `rgba(${rgb},${a * 0.5})`);
        cg.addColorStop(1, `rgba(${rgb},0)`);
        g.fillStyle = cg;
        g.beginPath();
        g.arc(0, 0, rx, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    };
    for (let bank = 0; bank < 70; bank++) {
      const t = 0.25 + Math.pow(rnd(), 0.7) * 0.73;   // 0 = zenith, 1 = horizon
      const cy = t * horizon;
      const cx = rnd() * w;
      const size = 30 + rnd() * 70;
      const warm = Math.pow(t, 4);
      for (let p = 0; p < 9; p++) {
        const x = cx + (rnd() - 0.5) * size * 3;
        const y = cy + (rnd() - 0.5) * size * 0.35 * (1.2 - t);
        const rx = size * (0.4 + rnd() * 0.6);
        const ry = rx * (0.55 - t * 0.35);
        // body: dull blue-grey; underside: warm city light
        puff(x, y, rx, ry, `${Math.round(30 + warm * 40)},${Math.round(28 + warm * 18)},${Math.round(48 + warm * 12)}`, 0.5);
        puff(x, y + ry * 0.35, rx * 0.8, ry * 0.5, `${Math.round(70 + warm * 120)},${Math.round(44 + warm * 50)},${Math.round(70 + warm * 10)}`, 0.22 + warm * 0.25);
      }
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}
