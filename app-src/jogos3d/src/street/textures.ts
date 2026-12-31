import * as THREE from 'three';
import { mulberry32, paintedTexture } from '../drag/textures';

/**
 * Procedural canvas textures for the street circuit. Painted in code from fixed seeds; nothing is
 * downloaded and nothing here is readable (no letters, no brands): signs are abstract neon shapes.
 * Without a 2D context (jsdom) every texture stays blank but is still a real, disposable texture.
 */

type Ctx2D = CanvasRenderingContext2D;

export const NEON_COLORS = ['#ff2bd6', '#19e6ff', '#ffd21f', '#7dff6a', '#ff5a3c', '#8f6bff', '#ff9d2e', '#3cf0c8'] as const;

/** Eight abstract neon signs in a 4 x 2 atlas (column, row): rings, a wave, a star, chevrons, a rainbow, a heart... */
export function neonSignTexture(): THREE.CanvasTexture {
  return paintedTexture(1024, 512, (g) => {
    const cw = 256, ch = 256;
    NEON_COLORS.forEach((color, i) => {
      const x0 = (i % 4) * cw, y0 = Math.floor(i / 4) * ch;
      g.save();
      g.translate(x0, y0);
      g.fillStyle = '#0b0a12';
      g.fillRect(0, 0, cw, ch);
      g.fillStyle = '#15131f';
      g.fillRect(10, 10, cw - 20, ch - 20);
      const tube = (draw: () => void, width = 9): void => {
        g.strokeStyle = color;
        g.lineWidth = width + 8;
        g.shadowColor = color;
        g.shadowBlur = 26;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath(); draw(); g.stroke();
        g.shadowBlur = 0;
        g.strokeStyle = 'rgba(255,250,245,0.92)';
        g.lineWidth = width * 0.45;
        g.beginPath(); draw(); g.stroke();
      };
      const c = 128;
      switch (i) {
        case 0: tube(() => { g.arc(c, c, 70, 0, Math.PI * 2); }); tube(() => { g.arc(c, c, 30, 0, Math.PI * 2); }); break;
        case 1: tube(() => { for (let k = 0; k <= 40; k++) { const x = 30 + k * 4.9, y = c + Math.sin(k / 40 * Math.PI * 3) * 44; if (k === 0) g.moveTo(x, y); else g.lineTo(x, y); } }); break;
        case 2: tube(() => {
          for (let k = 0; k <= 10; k++) { const r = k % 2 === 0 ? 86 : 36, a = -Math.PI / 2 + (k * Math.PI) / 5; const x = c + Math.cos(a) * r, y = c + Math.sin(a) * r; if (k === 0) g.moveTo(x, y); else g.lineTo(x, y); }
        }); break;
        case 3: for (const dx of [-50, 0, 50]) tube(() => { g.moveTo(c + dx - 22, c - 60); g.lineTo(c + dx + 22, c); g.lineTo(c + dx - 22, c + 60); }); break;
        case 4: for (const r of [36, 62, 88]) tube(() => { g.arc(c, c + 52, r, Math.PI, 2 * Math.PI); }); break; // a rainbow
        case 5: tube(() => { g.moveTo(c, 36); g.lineTo(c + 84, 206); g.lineTo(c - 84, 206); g.closePath(); }); tube(() => { g.arc(c, 150, 18, 0, Math.PI * 2); }); break;
        case 6: tube(() => { // a heart
          g.moveTo(c, 200); g.bezierCurveTo(30, 140, 34, 52, c - 44, 60); g.bezierCurveTo(c - 18, 62, c, 84, c, 100);
          g.bezierCurveTo(c, 84, c + 18, 62, c + 44, 60); g.bezierCurveTo(222, 52, 226, 140, c, 200);
        }); break;
        default: tube(() => { g.rect(48, 48, 160, 160); }); tube(() => { g.moveTo(48, c); g.lineTo(208, c); }); tube(() => { g.moveTo(c, 48); g.lineTo(c, 208); });
      }
      g.restore();
    });
  });
}

/** Four billboards in a 2 x 2 atlas of abstract art: a sunset with rings, stripes, bubbles, a wave. */
export function billboardTexture(): THREE.CanvasTexture {
  return paintedTexture(1024, 512, (g) => {
    const rnd = mulberry32(404);
    const w = 512, h = 256;
    const panels: Array<(x: number, y: number) => void> = [
      (x, y) => { // sunset
        const gr = g.createLinearGradient(0, y, 0, y + h);
        gr.addColorStop(0, '#3a0d6b'); gr.addColorStop(0.55, '#ff4fa3'); gr.addColorStop(1, '#ffb347');
        g.fillStyle = gr; g.fillRect(x, y, w, h);
        g.fillStyle = '#ffe27a'; g.beginPath(); g.arc(x + w * 0.62, y + h * 0.62, 70, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(58,13,107,0.85)';
        for (let k = 0; k < 6; k++) g.fillRect(x, y + h * 0.6 + k * 16, w, 6 + k);
      },
      (x, y) => { // bold diagonal stripes
        g.fillStyle = '#101a3a'; g.fillRect(x, y, w, h);
        const cols = ['#19e6ff', '#2dff72', '#ffd21f', '#ff5a3c'];
        g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
        for (let k = -4; k < 12; k++) { g.fillStyle = cols[(k + 8) % 4]!; g.beginPath(); g.moveTo(x + k * 60, y + h); g.lineTo(x + k * 60 + 30, y + h); g.lineTo(x + k * 60 + 30 + h, y); g.lineTo(x + k * 60 + h, y); g.fill(); }
        g.restore();
      },
      (x, y) => { // bubbles
        const gr = g.createRadialGradient(x + w / 2, y + h / 2, 10, x + w / 2, y + h / 2, w * 0.6);
        gr.addColorStop(0, '#2b7fff'); gr.addColorStop(1, '#0a1040');
        g.fillStyle = gr; g.fillRect(x, y, w, h);
        for (let k = 0; k < 26; k++) {
          g.fillStyle = ['rgba(255,255,255,0.8)', 'rgba(255,79,163,0.85)', 'rgba(45,255,114,0.8)'][k % 3]!;
          g.beginPath(); g.arc(x + 20 + rnd() * (w - 40), y + 20 + rnd() * (h - 40), 6 + rnd() * 34, 0, Math.PI * 2); g.fill();
        }
      },
      (x, y) => { // waves
        g.fillStyle = '#ffcf33'; g.fillRect(x, y, w, h);
        const cols = ['#ff7a00', '#e0241e', '#8f1d6b', '#2a1050'];
        cols.forEach((col, k) => {
          g.fillStyle = col; g.beginPath(); g.moveTo(x, y + h);
          for (let px = 0; px <= w; px += 8) g.lineTo(x + px, y + h * (0.35 + k * 0.17) + Math.sin(px / 60 + k) * 18);
          g.lineTo(x + w, y + h); g.fill();
        });
      },
    ];
    panels.forEach((p, i) => p((i % 2) * w, Math.floor(i / 2) * h));
  });
}

/** Black and yellow chevrons pointing right (mirrored by the UVs for left bends). */
export function chevronTexture(): THREE.CanvasTexture {
  return paintedTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#121212';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd21f';
    for (let k = 0; k < 3; k++) {
      const x = 30 + k * 72;
      g.beginPath();
      g.moveTo(x, 14); g.lineTo(x + 34, 14); g.lineTo(x + 70, h / 2); g.lineTo(x + 34, h - 14); g.lineTo(x, h - 14); g.lineTo(x + 36, h / 2);
      g.closePath();
      g.fill();
    }
    g.strokeStyle = '#ffd21f';
    g.lineWidth = 6;
    g.strokeRect(4, 4, w - 8, h - 8);
  });
}

/** A glass tower's curtain wall: cool blue panes, whole lit floors in bands, a few warm offices. */
export function towerTexture(): THREE.CanvasTexture {
  const tex = paintedTexture(256, 512, (g, w, h) => {
    const rnd = mulberry32(88);
    const cols = 12, rows = 24;
    const cw = w / cols, ch = h / rows;
    g.fillStyle = '#0c1220';
    g.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) {
      const floorLit = rnd() < 0.22;
      const tone = rnd() < 0.5 ? [150, 200, 255] : [255, 214, 160];
      for (let c = 0; c < cols; c++) {
        const lit = floorLit ? rnd() < 0.85 : rnd() < 0.08;
        const a = lit ? 0.55 + rnd() * 0.4 : 0.06 + rnd() * 0.08;
        g.fillStyle = lit ? `rgba(${tone[0]},${tone[1]},${tone[2]},${a})` : `rgba(70,100,150,${a})`;
        g.fillRect(c * cw + 1, r * ch + 2, cw - 2, ch - 4);
      }
      g.fillStyle = '#05070d';
      g.fillRect(0, r * ch + ch - 2, w, 2);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
export const TOWER_TILE_W = 36;   // metres one texture tile covers
export const TOWER_TILE_H = 84;

/**
 * The far skyline for a ring round the world: towers in silhouette against a clear top, lit windows
 * as dots, a few red beacons. Tiles along x.
 */
export function skylineTexture(): THREE.CanvasTexture {
  const tex = paintedTexture(2048, 256, (g, w, h) => {
    const rnd = mulberry32(2718);
    g.clearRect(0, 0, w, h);
    const layers = [
      { color: '#141327', min: 0.25, max: 0.62, lit: 0.06 },
      { color: '#0c0b18', min: 0.12, max: 0.45, lit: 0.1 },
    ];
    for (const L of layers) {
      for (let x = 0; x < w;) {
        const bw = 18 + rnd() * 60;
        const bh = h * (L.min + rnd() * (L.max - L.min)) * (rnd() < 0.12 ? 1.5 : 1);
        const top = h - bh;
        g.fillStyle = L.color;
        g.fillRect(x, top, bw, bh);
        if (rnd() < 0.3) g.fillRect(x + bw * 0.4, top - 14, 3, 14); // mast
        for (let wy = top + 4; wy < h - 3; wy += 5) {
          for (let wx = x + 2; wx < x + bw - 2; wx += 4) {
            if (rnd() < L.lit) {
              g.fillStyle = rnd() < 0.7 ? `rgba(255,${190 + rnd() * 50},${110 + rnd() * 60},0.9)` : 'rgba(170,210,255,0.85)';
              g.fillRect(wx, wy, 2, 2);
            }
          }
        }
        if (bh > h * 0.5 && rnd() < 0.6) { g.fillStyle = '#ff3030'; g.fillRect(x + bw / 2 - 1, top - 2, 3, 3); }
        x += bw + rnd() * 6;
      }
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/** The moon: a pale disc with soft maria, and a faint halo round it, on transparent black. */
export function moonTexture(): THREE.CanvasTexture {
  return paintedTexture(256, 256, (g, w, h) => {
    const c = w / 2;
    const halo = g.createRadialGradient(c, c, 30, c, c, c);
    halo.addColorStop(0, 'rgba(200,215,255,0.5)');
    halo.addColorStop(0.4, 'rgba(160,180,255,0.12)');
    halo.addColorStop(1, 'rgba(120,140,255,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, w, h);
    const disc = g.createRadialGradient(c - 8, c - 8, 4, c, c, 34);
    disc.addColorStop(0, '#fbfbf2');
    disc.addColorStop(1, '#d9dccf');
    g.fillStyle = disc;
    g.beginPath(); g.arc(c, c, 34, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(150,150,140,0.35)';
    for (const [x, y, r] of [[-10, -6, 9], [8, 10, 7], [12, -12, 5], [-6, 14, 4]] as const) { g.beginPath(); g.arc(c + x, c + y, r, 0, Math.PI * 2); g.fill(); }
    void h;
  });
}

/** A headlight beam lying on the road: bright near the car, spreading and fading away from it. */
export function beamTexture(): THREE.CanvasTexture {
  return paintedTexture(128, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const t = y / h;                       // 0 at the car, 1 far ahead
      const spread = 0.18 + 0.82 * t;
      for (let x = 0; x < w; x++) {
        const u = (x / w - 0.5) * 2 / spread;
        const across = Math.max(0, 1 - u * u);
        const along = Math.min(1, t * 6) * (1 - t) ** 1.6;
        const a = across * along;
        const i = (y * w + x) * 4;
        img.data[i] = 255; img.data[i + 1] = 244; img.data[i + 2] = 220; img.data[i + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(img, 0, 0);
  });
}

/** Tunnel wall: pale tiles with a dark band at the bottom and a reflective stripe. */
export function tunnelTexture(): THREE.CanvasTexture {
  const tex = paintedTexture(256, 256, (g, w, h) => {
    const rnd = mulberry32(61);
    g.fillStyle = '#8d8f95';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 32) {
      const l = 120 + Math.floor(rnd() * 30);
      g.fillStyle = `rgb(${l},${l + 2},${l + 6})`;
      g.fillRect(x + 1, y + 1, 30, 14);
    }
    g.fillStyle = '#2a2b30';
    g.fillRect(0, h * 0.78, w, h * 0.22);
    g.fillStyle = '#e0a020';
    g.fillRect(0, h * 0.74, w, 6);
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Soft round glow, white on transparent (tinted per instance). */
export function softDotTexture(): THREE.CanvasTexture {
  return paintedTexture(64, 64, (g, w) => {
    const c = w / 2;
    const gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.18, 'rgba(255,255,255,0.7)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.18)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
  });
}

/** White grid-slot brackets and a chequered band, for the start straight (u across, v along). */
export function gridMarkTexture(): THREE.CanvasTexture {
  return paintedTexture(256, 128, (g: Ctx2D, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(235,235,225,0.9)';
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(20, 20); g.lineTo(w - 20, 20); g.moveTo(20, 20); g.lineTo(20, h - 10); g.moveTo(w - 20, 20); g.lineTo(w - 20, h - 10);
    g.stroke();
  });
}
