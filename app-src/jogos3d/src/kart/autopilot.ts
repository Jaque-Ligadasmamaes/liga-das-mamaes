// Scripted drivers for the kart race: the rivals race with it, the screenshots fast-forward with it,
// the tests race the player's kart with it. Pure pursuit on a line a little inside each bend, easing off
// for the tight ones, picking a side round the ball, and (if it likes) drifting through the hairpins.
import { BOOST_V, VTOP, safeSpeed, steerRadius } from './handling';
import { HALF_WIDTH, curvatureAt, cutNear, edgeAt, inCut, islandAt, islandMid, offsetPoint, wrapAngle } from './track';
import type { Kart, KartInput } from './sim';

export interface PilotStyle {
  /** Lateral budget it plans its corner speeds for (lower is more careful). */
  corner?: number;
  /** Its own line: metres left of the racing line. */
  bias?: number;
  /** Holds the steering hard through tight bends to drift (and gets the mini-boost). */
  drift?: boolean;
  /** Digital steering only (-1, 0, 1), like the touch buttons. */
  digital?: boolean;
  /** How much of the needed steering is given (below 1: runs wide). */
  gain?: number;
  /** Takes the shortcut, where there is one. */
  cut?: boolean;
  /** Race seconds at which it swerves into the outside rail for one second. */
  mistakes?: readonly number[];
}

/** How far before a shortcut's island a driver makes up its mind. */
const CUT_LOOK = 16;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** The inputs for kart `k` at race time `raceT`, written into `out` (returned). */
export function autopilot(k: Kart, raceT: number, style: PilotStyle, out: KartInput = { steer: 0, throttle: 0, brake: 0 }, dodge = 0): KartInput {
  const v = Math.max(k.speed, 4);
  const look = 4 + v * 0.42;
  const s2 = k.trackS + look;
  const kAhead = curvatureAt(s2);
  let left = edgeAt(s2, 1) - 1.8, right = edgeAt(s2, -1) - 1.8;
  let line = clamp(kAhead * 70, -2.6, 2.6) + (style.bias ?? 0) + dodge;
  const cut = cutNear(s2, CUT_LOOK);
  if (cut) {
    // a shortcut's lane opens on one side: into its middle, or past it on the road's own half
    const near = cutNear(k.trackS), side = near && islandAt(k.trackS) > 0.8 ? inCut(k.trackS, k.lateral) : style.cut === true;
    if (side) line = cut.cut * (Math.abs(cut.mid) + cut.island + (cut.cut > 0 ? cut.left : cut.right)) / 2;
    else if (cut.cut > 0) left = HALF_WIDTH - 1.8;
    else right = HALF_WIDTH - 1.8;
  } else {
    const isl = islandAt(s2);
    if (isl > 0 || islandAt(s2 + 8) > 0) {
      const mid = islandMid(s2), rel = k.lateral - mid;
      const side = rel !== 0 ? Math.sign(rel) : Math.sign((style.bias ?? 1) + dodge) || 1;
      const i2 = Math.max(isl, islandAt(s2 + 8));
      line = side * (i2 + (edgeAt(s2, side) - i2) / 2);
    }
  }
  line = clamp(line, -right, left);
  const target = offsetPoint(s2, line);
  const dx = target.x - k.x, dz = target.z - k.z;
  const alpha = wrapAngle(Math.atan2(dx, dz) - k.heading);
  const want = (2 * v * Math.sin(alpha)) / Math.max(1, Math.hypot(dx, dz));
  const cap = v / steerRadius(v);
  let steer = clamp((want / cap) * (style.gain ?? 1), -1, 1);

  // a drift through a tight bend: hold the steering hard the way it bends
  const kNear = curvatureAt(k.trackS + 5);
  if (style.drift && Math.abs(kNear) > 0.045 && k.speed > 13 && Math.sign(steer) === Math.sign(kNear) && Math.abs(steer) > 0.3) {
    steer = Math.sign(kNear);
  } else if (style.drift && k.drifting && Math.sign(steer) === k.driftDir && Math.abs(kNear) > 0.03) {
    steer = k.driftDir;
  }
  if (style.digital) steer = Math.abs(steer) > 0.3 ? Math.sign(steer) : 0;

  const a = style.corner ?? 32;
  const vSafe = safeSpeed(k.trackS, a, 30, VTOP + BOOST_V, 6 + (k.speed * k.speed) / 60);
  let throttle = k.speed < vSafe ? 1 : 0;
  let brake = k.speed > vSafe + 1.5 ? clamp((k.speed - vSafe) / 6, 0, 1) : 0;

  for (const m of style.mistakes ?? []) {
    if (raceT >= m && raceT < m + 1) {
      steer = k.lateral >= 0 ? 1 : -1;
      throttle = 1;
      brake = 0;
    }
  }
  out.steer = steer;
  out.throttle = throttle;
  out.brake = brake;
  return out;
}

/** autopilot with a reaction delay (a small child is late): the steering it gives is the one it chose `lag` ago. */
export class ScriptedDriver {
  private readonly times: number[] = [];
  private readonly steers: number[] = [];
  private held = 0;
  private readonly out: KartInput = { steer: 0, throttle: 0, brake: 0 };
  constructor(private readonly style: PilotStyle = {}, private readonly lag = 0) {}

  drive(k: Kart, raceT: number): KartInput {
    autopilot(k, raceT, this.style, this.out);
    if (this.lag <= 0) return this.out;
    this.times.push(raceT);
    this.steers.push(this.out.steer);
    while (this.times.length > 0 && this.times[0]! <= raceT - this.lag) { this.times.shift(); this.held = this.steers.shift()!; }
    const inMistake = (this.style.mistakes ?? []).some((m) => raceT >= m && raceT < m + 1);
    if (!inMistake) this.out.steer = this.held;
    return this.out;
  }
}
