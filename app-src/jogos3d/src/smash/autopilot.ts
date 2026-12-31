// Scripted players for the destruction run: the tests and the screenshot hooks drive with these.
import type { SmashInput, SmashSim } from './sim';

const NONE: SmashInput = { steer: 0, nitro: false };
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/**
 * A good player: nitro all the way down the lane, lined up on the target's middle; after the hit it
 * hunts what is still standing, nitro on when it is far away.
 */
export class Autopilot {
  drive(sim: SmashSim): SmashInput {
    const st = sim.state, l = sim.layout;
    if (st.phase === 'runup') {
      return { steer: clamp((l.center.x - st.pos.x) * 0.6, -1, 1), nitro: true };
    }
    if (st.phase !== 'mop') return NONE;
    // the nearest standing piece ahead counts most; anything behind the car a little less
    let best = -1, bestCost = Infinity;
    for (let i = 0; i < l.pieces.length; i++) {
      if (st.knocked[i]) continue;
      const p = l.pieces[i]!;
      const dx = p.x - st.pos.x, dz = p.z - st.pos.z;
      const d = Math.hypot(dx, dz);
      const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - st.yaw), Math.cos(Math.atan2(dx, dz) - st.yaw)));
      const cost = d + turn * 9;
      if (cost < bestCost) { bestCost = cost; best = i; }
    }
    if (best < 0) return NONE;
    const p = l.pieces[best]!;
    const want = Math.atan2(p.x - st.pos.x, p.z - st.pos.z);
    const diff = Math.atan2(Math.sin(want - st.yaw), Math.cos(want - st.yaw));
    return { steer: clamp(diff * 2.2, -1, 1), nitro: Math.hypot(p.x - st.pos.x, p.z - st.pos.z) > 10 && Math.abs(diff) < 0.5 };
  }
}

/** Nobody touches anything. */
export const idlePilot = { drive: (): SmashInput => NONE };
