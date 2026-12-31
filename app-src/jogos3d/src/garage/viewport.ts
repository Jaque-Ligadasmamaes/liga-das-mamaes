export interface Viewport { width: number; height: number; pixelRatio: number; aspect: number }

/** Pure sizing maths, kept apart from WebGL so it can be tested without a GPU. */
export function computeViewport(w: number, h: number, dpr: number, cap: number): Viewport {
  const width = Math.max(1, Math.floor(w) || 1);
  const height = Math.max(1, Math.floor(h) || 1);
  const pixelRatio = Math.min(dpr > 0 ? dpr : 1, cap);
  return { width, height, pixelRatio, aspect: width / height };
}

export interface ViewOffset { fullWidth: number; fullHeight: number; x: number; y: number; width: number; height: number }

const MAX_INSET_FRACTION = 0.8;
const INSET_TAU_MS = 50; // ~98% of the way in 200 ms

/**
 * Arguments for `camera.setViewOffset` so the camera's vertical field of view spans only the free
 * area above a bottom UI band `b` px tall (centred in it, same pixel scale on both axes). The car
 * thus stays whole above the UI and the camera "pulls back" when a panel opens. null = no band.
 */
export function insetViewOffset(w: number, h: number, b: number, top = 0, left = 0): ViewOffset | null {
  const bottom = b > 0 ? b : 0;
  const t = top > 0 ? top : 0;
  const l = left > 0 ? Math.min(left, w * MAX_INSET_FRACTION) : 0;
  if (bottom === 0 && t === 0 && l === 0) return null;
  const bands = Math.min(bottom + t, h * MAX_INSET_FRACTION);
  const topPart = bottom + t > 0 ? (bands * t) / (bottom + t) : 0;
  const free = h - bands;
  const fullWidth = (w * free) / h;
  // y < 0 moves the camera's frame down by the top band: it then spans [top, top + free] on screen;
  // a left band (the title's logo on a wide phone) moves the frame's centre right by half the band
  return { fullWidth, fullHeight: free, x: (fullWidth - w) / 2 - l / 2, y: -topPart, width: w, height: h };
}

/** One easing step of the UI band height towards `target` (exponential, snaps when close). */
export function approachInset(current: number, target: number, dtMs: number): number {
  const next = target + (current - target) * Math.exp(-Math.max(0, dtMs) / INSET_TAU_MS);
  return Math.abs(next - target) < 0.5 ? target : next;
}
