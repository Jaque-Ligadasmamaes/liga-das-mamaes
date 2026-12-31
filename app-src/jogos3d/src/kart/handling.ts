// The kart's handling numbers shared by the sim and the autopilot (kept apart so neither imports the other's values).
import { curvatureAt } from './track';

export const VTOP = 20.5;                // units/s flat out
export const BOOST_V = 8;              // extra top speed while a boost pushes
const R_MIN = 2.4;                      // tightest turn radius at walking pace
const A_STEER = 44;                     // lateral budget of the nose's turn rate

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** The tightest radius the nose can be turned on at speed v. */
export function steerRadius(v: number): number {
  const s = Math.max(0, Number.isFinite(v) ? v : 0);
  return R_MIN + (s * s) / A_STEER;
}

/** Highest speed from s on that still lets a kart slow in time for the bends within `look`. */
export function safeSpeed(s: number, a: number, brake: number, vmax: number, look: number): number {
  let v = vmax;
  for (let d = 0; d <= clamp(look, 0, 120); d += 2) {
    const k = Math.abs(curvatureAt(s + d));
    if (k < 1e-4) continue;
    const vc = Math.sqrt(Math.max(1, 1 / k) * a);
    v = Math.min(v, Math.sqrt(vc * vc + 2 * brake * d));
  }
  return v;
}
