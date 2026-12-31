// The destruction run: three rounds back to back. In each, the car rolls out at the far end of the
// lane and speeds up by itself; the child aims it with the two steering buttons and holds NITRO for
// more speed; the ramp throws it into the target, where real rigid bodies (the world, injected) fly.
// After the hit the car keeps rolling for a few seconds under the child's steering to knock more
// over; the round ends when things settle or after a time limit. Nothing ever fails: a miss still
// counts what was rolled over, and every finished run gets at least one star. The car's own motion
// is arcade kinematics here; the pieces are the physics world's. Pure logic, no three.js.
import {
  ARENA, G, GROUND_Y, LANE, RAMP, ROUNDS, START_Z, KINDS, buildLayout, deckSlope, deckY, isKnocked, layoutPoints, type Layout, type PieceKind,
} from './layout';

/** What the sim needs from a physics world (src/smash/world.ts, or a stand-in in tests). */
export interface PhysicsWorld {
  readonly count: number;
  /** Per piece: x, y, z, qx, qy, qz, qw. */
  readonly poses: Float32Array;
  /** Per piece: 1 if it moved in the last step. */
  readonly awake: Uint8Array;
  setCar(x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number): void;
  placeCar(x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number): void;
  step(h: number): void;
  carTouch(): number;
  awakeCount(): number;
  maxSpeed(): number;
  /** The hit's kick: pieces near (x, y, z) thrown away from it and along (dx, dz). */
  blast(x: number, y: number, z: number, radius: number, speed: number, dx: number, dz: number): void;
  dispose(): void;
}
export type MakeWorld = (layout: Layout, car?: { hx: number; hy: number; hz: number }) => PhysicsWorld;

/** Physics and car ticks per second of real time (slow motion makes each tick shorter in game time). */
export const TICK = 1 / 60;
const MAX_TICKS = 4;
export const LIGHT_GAP_S = 0.42;               // three beeps, then go
export const INTRO_S = LIGHT_GAP_S * 4;
const MOTOR_A = 16;
export const V_CRUISE = 27;
const NITRO_A = 26;
export const V_NITRO = 37;
const LAT_V = 8;                               // sideways speed on the lane at full steer
const LAT_EASE = 6;
const ASSIST_V = 2.2;                          // the assist's pull towards the target's middle
export const V_LAUNCH_MIN = 25;                // the ramp always throws the car into the target zone
const AIR_STEER = 3;
export const SLOW = 0.22;                      // slow motion at the first hit...
export const SLOW_REAL_S = 1.0;                // ...for this long (real seconds)...
const SLOW_EASE_S = 0.4;                       // ...then back to full speed
const PUSH_DRAG = 5.5;                         // speed lost per second per unit of mass being pushed
const V_PUSH_MIN = 8;
const BLAST_R = 6;                             // the hit's kick: radius and speed, plus more with speed
const BLAST_R_K = 5;
const BLAST_V = 12;
const BLAST_V_K = 14;
const MOP_V = 13;
const MOP_NITRO_V = 21;
const MOP_A = 10;
const TURN = 1.9;
const ASSIST_TURN = 0.9;
export const MOP_MIN_S = 3.2;                  // game seconds after landing before the round may end...
export const MOP_MAX_S = 7;                    // ...and the most it lasts
const SETTLE_V = 0.8;
export const END_S = 1.7;                      // the aftermath shot before the next round
const RUNUP_MAX_S = 12;                        // a safety net: the lane can always be driven in less
const FLIGHT_MAX_S = 4;
export const TOP_BONUS = 6;
export const CLEAR_SHARE = 0.9;                // knock this share of a round's points...
export const CLEAR_BONUS = 0.2;                // ...for this share again as a bonus
/** Stars: one for finishing; two and three for these shares of all the points on offer. */
export const STAR_2 = 0.4;
export const STAR_3 = 0.75;

export type Phase = 'intro' | 'runup' | 'flight' | 'mop' | 'roundEnd' | 'finished';
export interface SmashInput { steer: number; nitro: boolean }

export type SmashEvent =
  | { type: 'light'; n: number }
  | { type: 'go' }
  | { type: 'nitro' }
  | { type: 'launch' }
  | { type: 'impact'; x: number; y: number; z: number; power: number }
  | { type: 'land'; power: number }
  | { type: 'knock'; index: number; kind: PieceKind; x: number; y: number; z: number; top: boolean }
  | { type: 'wall' }
  | { type: 'roundEnd'; round: number; cleared: boolean }
  | { type: 'round'; round: number }
  | { type: 'finish'; stars: 1 | 2 | 3 };

export interface RoundResult { knocked: number; total: number; points: number; max: number; cleared: boolean; top: boolean }

export interface SmashState {
  t: number;                 // real seconds since the run began
  gameT: number;             // game seconds (slowed in slow motion)
  round: number;             // 0, 1, 2
  phase: Phase;
  phaseT: number;            // real seconds in this phase
  lights: number;            // 0..3 beeps, 4 = go
  pos: { x: number; y: number; z: number };   // the car: middle of its wheels' plane
  yaw: number;               // heading (0 = +z), positive turns towards +x (left)
  pitch: number;             // nose up
  vel: { x: number; y: number; z: number };
  v: number;                 // speed over the ground
  steer: number;             // -1..1 as driven (for the wheels and the HUD)
  nitroOn: boolean;
  timeScale: number;
  impactT: number;           // real seconds since the first hit of this round (-1 before it)
  impactAt: { x: number; y: number; z: number };
  landT: number;             // game seconds since landing (-1 before)
  knocked: Uint8Array;       // this round's pieces, latched
  roundKnocked: number;
  roundPoints: number;
  roundMax: number;
  topDown: boolean;
  score: number;             // whole run, bonuses included
  maxScore: number;          // all rounds' points (no bonuses)
  totalKnocked: number;
  stars: 1 | 2 | 3;
  results: RoundResult[];
}

/** Stars for a score out of the run's points: one for finishing, then the two thresholds. */
export function starsFor(score: number, max: number): 1 | 2 | 3 {
  if (!(max > 0)) return 1;
  const k = score / max;
  return k >= STAR_3 ? 3 : k >= STAR_2 ? 2 : 1;
}

/** The car's rotation (x, y, z, w) for a heading and a nose-up pitch. */
export function carQuat(yaw: number, pitch: number, out: { x: number; y: number; z: number; w: number }): typeof out {
  const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2), sp = Math.sin(-pitch / 2), cp = Math.cos(-pitch / 2);
  out.x = cy * sp; out.y = cp * sy; out.z = -sy * sp; out.w = cy * cp;
  return out;
}

/** The run before anything happens: round one, the car at the start of the lane. */
export function startState(layouts: Layout[]): SmashState {
  const maxScore = layouts.reduce((s, l) => s + layoutPoints(l), 0);
  return {
    t: 0, gameT: 0, round: 0, phase: 'intro', phaseT: 0, lights: 0,
    pos: { x: LANE.x, y: LANE.deckY, z: START_Z }, yaw: 0, pitch: 0, vel: { x: 0, y: 0, z: 0 }, v: 0, steer: 0, nitroOn: false,
    timeScale: 1, impactT: -1, impactAt: { x: 0, y: 0, z: 0 }, landT: -1,
    knocked: new Uint8Array(layouts[0]!.pieces.length), roundKnocked: 0, roundPoints: 0, roundMax: layoutPoints(layouts[0]!), topDown: false,
    score: 0, maxScore, totalKnocked: 0, stars: 1, results: [],
  };
}

/** Every round's layout for a tier and a seed. */
export function runLayouts(tier: 'lite' | 'top', seed: number): Layout[] {
  return Array.from({ length: ROUNDS }, (_, r) => buildLayout(r, tier, seed));
}

export interface SmashOptions {
  makeWorld: MakeWorld;
  tier?: 'lite' | 'top';
  seed?: number;
  /** The steering assist towards the target (touch screens). */
  assist?: boolean;
  /** Half extents of the car's box. */
  car?: { hx: number; hy: number; hz: number };
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class SmashSim {
  readonly layouts: Layout[];
  state: SmashState;
  world: PhysicsWorld;
  private input: SmashInput = { steer: 0, nitro: false };
  private acc = 0;
  private latV = 0;
  private airT = 0;
  private runupT = 0;
  private nitroWas = false;
  private readonly carBox: { hx: number; hy: number; hz: number };
  private readonly q = { x: 0, y: 0, z: 0, w: 1 };
  private events: SmashEvent[] = [];

  constructor(private readonly opts: SmashOptions) {
    const tier = opts.tier ?? 'lite';
    this.layouts = runLayouts(tier, opts.seed ?? 1);
    this.carBox = opts.car ?? { hx: 0.95, hy: 0.7, hz: 2.2 };
    this.state = startState(this.layouts);
    this.world = opts.makeWorld(this.layouts[0]!, this.carBox);
    this.placeCarBox(true);
  }

  get layout(): Layout { return this.layouts[this.state.round]!; }

  setInput(i: SmashInput): void {
    this.input = { steer: clamp(Number.isFinite(i.steer) ? i.steer : 0, -1, 1), nitro: !!i.nitro };
  }

  /** Advances by `realDt` seconds of real time in fixed ticks; returns what happened. */
  step(realDt: number): SmashEvent[] {
    this.events = [];
    const st = this.state;
    if (st.phase === 'finished' || !(realDt > 0)) return this.events;
    this.acc = Math.min(this.acc + realDt, TICK * MAX_TICKS);
    while (this.acc >= TICK - 1e-9 && (st.phase as Phase) !== 'finished') {
      this.acc -= TICK;
      this.tick();
    }
    return this.events;
  }

  dispose(): void {
    this.world.dispose();
  }

  private tick(): void {
    const st = this.state;
    const real = TICK;
    // slow motion after the first hit, easing back
    if (st.impactT >= 0) {
      st.impactT += real;
      const k = clamp((st.impactT - SLOW_REAL_S) / SLOW_EASE_S, 0, 1);
      st.timeScale = SLOW + (1 - SLOW) * k * k * (3 - 2 * k);
    } else st.timeScale = 1;
    const h = real * st.timeScale;
    st.t += real;
    st.gameT += h;
    st.phaseT += real;
    const nitro = this.input.nitro && (st.phase === 'runup' || st.phase === 'mop');
    if (nitro && !this.nitroWas) this.events.push({ type: 'nitro' });
    this.nitroWas = nitro;
    st.nitroOn = nitro;
    st.steer += (this.input.steer - st.steer) * Math.min(1, real * 10);

    switch (st.phase) {
      case 'intro': this.intro(); break;
      case 'runup': this.runup(h); break;
      case 'flight': this.flight(h); break;
      case 'mop': this.mop(h); break;
      case 'roundEnd': this.roundEnd(h); break;
      default: break;
    }
    if (st.phase === 'finished') return;
    this.placeCarBox(false);
    this.world.step(h);
    this.afterStep();
  }

  private intro(): void {
    const st = this.state;
    const n = Math.min(4, Math.floor(st.phaseT / LIGHT_GAP_S));
    while (st.lights < n) {
      st.lights++;
      this.events.push(st.lights === 4 ? { type: 'go' } : { type: 'light', n: st.lights });
    }
    if (st.lights === 4) this.setPhase('runup');
  }

  private runup(h: number): void {
    const st = this.state, inp = this.input;
    this.runupT += h;
    const top = st.nitroOn ? V_NITRO : V_CRUISE;
    if (st.v < top) st.v = Math.min(top, st.v + (st.nitroOn ? NITRO_A : MOTOR_A) * h);
    else st.v = Math.max(top, st.v - 6 * h);
    // aim: the buttons slide the car across the lane; with the assist and no input it drifts to the middle
    let want = inp.steer * LAT_V;
    if (this.opts.assist && Math.abs(inp.steer) < 0.1) {
      const dx = this.layout.center.x - st.pos.x;
      want = clamp(dx * 1.2, -ASSIST_V, ASSIST_V);
    }
    this.latV += (want - this.latV) * Math.min(1, h * LAT_EASE);
    const half = LANE.half - this.carBox.hx - 0.5;
    st.pos.x = clamp(st.pos.x + this.latV * h, LANE.x - half, LANE.x + half);
    if (Math.abs(st.pos.x - LANE.x) >= half - 1e-6) this.latV = 0;
    st.pos.z += st.v * h;
    st.pos.y = deckY(st.pos.z);
    st.pitch = Math.atan(deckSlope(st.pos.z));
    st.yaw = Math.atan2(this.latV, Math.max(st.v, 1)) * 0.8;
    st.vel.x = this.latV; st.vel.y = 0; st.vel.z = st.v;
    if (st.pos.z >= RAMP.lipZ || this.runupT > RUNUP_MAX_S) {
      // off the lip: a launch fast enough to reach the target, along the ramp's angle
      const v = Math.max(st.v, V_LAUNCH_MIN);
      st.pos.z = Math.max(st.pos.z, RAMP.lipZ);
      st.pos.y = deckY(RAMP.lipZ);
      st.vel.x = this.latV;
      st.vel.y = v * Math.sin(RAMP.angle);
      st.vel.z = v * Math.cos(RAMP.angle);
      st.v = v;
      this.airT = 0;
      this.events.push({ type: 'launch' });
      this.setPhase('flight');
    }
  }

  private flight(h: number): void {
    const st = this.state;
    this.airT += h;
    st.vel.x += this.input.steer * AIR_STEER * h;
    st.vel.y -= G * h;
    this.push(h, true);
    st.pos.x += st.vel.x * h;
    st.pos.y += st.vel.y * h;
    st.pos.z += st.vel.z * h;
    this.keepIn();
    const hor = Math.hypot(st.vel.x, st.vel.z);
    st.yaw = Math.atan2(st.vel.x, st.vel.z);
    const want = Math.atan2(st.vel.y, Math.max(hor, 1)) * 0.6;
    st.pitch += (want - st.pitch) * Math.min(1, h * 4);
    st.v = hor;
    if (st.pos.y <= GROUND_Y || this.airT > FLIGHT_MAX_S) {
      const power = clamp(-st.vel.y / 22, 0, 1);
      st.pos.y = GROUND_Y;
      st.vel.y = 0;
      st.v = hor * 0.82;
      st.pitch = 0;
      st.landT = 0;
      this.events.push({ type: 'land', power });
      this.setPhase('mop');
    }
  }

  private mop(h: number): void {
    const st = this.state, inp = this.input;
    st.landT += h;
    const target = st.nitroOn ? MOP_NITRO_V : MOP_V;
    st.v += clamp(target - st.v, -MOP_A * h * 1.5, MOP_A * h);
    let steer = inp.steer;
    if (this.opts.assist && Math.abs(steer) < 0.1) {
      // drifts towards what is still standing
      const aim = this.standingCentre();
      if (aim) {
        const want = Math.atan2(aim.x - st.pos.x, aim.z - st.pos.z);
        steer = clamp(wrapAngle(want - st.yaw) * 1.5, -1, 1) * (ASSIST_TURN / TURN);
      }
    }
    st.yaw = wrapAngle(st.yaw + steer * TURN * h * Math.min(1, st.v / 6));
    this.push(h, false);
    st.vel.x = Math.sin(st.yaw) * st.v;
    st.vel.z = Math.cos(st.yaw) * st.v;
    st.vel.y = 0;
    st.pos.x += st.vel.x * h;
    st.pos.z += st.vel.z * h;
    st.pos.y = GROUND_Y;
    st.pitch *= 1 - Math.min(1, h * 6);
    this.keepIn();
    const settled = this.world.awakeCount() === 0 || this.world.maxSpeed() < SETTLE_V;
    if ((st.landT >= MOP_MIN_S && settled) || st.landT >= MOP_MAX_S) this.endRound();
  }

  private roundEnd(h: number): void {
    const st = this.state;
    // the car rolls to a stop in the aftermath
    st.v = Math.max(0, st.v - 14 * h);
    st.vel.x = Math.sin(st.yaw) * st.v;
    st.vel.z = Math.cos(st.yaw) * st.v;
    st.pos.x += st.vel.x * h;
    st.pos.z += st.vel.z * h;
    this.keepIn();
    if (st.phaseT >= END_S) this.nextRound();
  }

  /** The car ploughing through pieces loses speed with the mass it pushes. */
  private push(h: number, air: boolean): void {
    const st = this.state;
    const touch = this.world.carTouch();
    if (touch <= 0) return;
    if (st.impactT < 0) {
      st.impactT = 0;
      st.impactAt = { x: st.pos.x, y: st.pos.y, z: st.pos.z };
      const power = clamp(Math.hypot(st.vel.x, st.vel.z) / V_NITRO, 0, 1);
      this.events.push({ type: 'impact', x: st.pos.x, y: st.pos.y, z: st.pos.z, power });
      // the cartoon kick: the faster the car, the wider and harder
      const hv = Math.hypot(st.vel.x, st.vel.z) || 1;
      this.world.blast(st.pos.x, st.pos.y + this.carBox.hy, st.pos.z, BLAST_R + BLAST_R_K * power, BLAST_V + BLAST_V_K * power, st.vel.x / hv, st.vel.z / hv);
    }
    const loss = PUSH_DRAG * touch * h;
    if (air) {
      const hv = Math.hypot(st.vel.x, st.vel.z);
      if (hv > V_PUSH_MIN) {
        const k = Math.max(V_PUSH_MIN, hv - loss) / hv;
        st.vel.x *= k; st.vel.z *= k;
      }
    } else if (st.v > V_PUSH_MIN) st.v = Math.max(V_PUSH_MIN, st.v - loss);
  }

  /** The arena's fences: the car bounces off them back into the target zone. */
  private keepIn(): void {
    const st = this.state;
    if (st.phase === 'runup') return;
    const m = this.carBox.hz + 0.6;
    const x0 = ARENA.x0 + m, x1 = ARENA.x1 - m, z0 = ARENA.z0 + m, z1 = ARENA.z1 - m;
    let hit = false;
    if (st.pos.x < x0 || st.pos.x > x1) {
      st.pos.x = clamp(st.pos.x, x0, x1);
      st.vel.x = -st.vel.x * 0.5;
      st.yaw = wrapAngle(-st.yaw);
      hit = true;
    }
    // the near fence only once the car is down (it flies over it off the ramp)
    if (st.pos.z > z1 || (st.pos.z < z0 && st.phase !== 'flight')) {
      st.pos.z = clamp(st.pos.z, z0, z1);
      st.vel.z = -st.vel.z * 0.5;
      st.yaw = wrapAngle(Math.PI - st.yaw);
      hit = true;
    }
    if (hit) {
      st.v *= 0.6;
      this.events.push({ type: 'wall' });
    }
  }

  private standingCentre(): { x: number; z: number } | null {
    const st = this.state, l = this.layout;
    let sx = 0, sz = 0, n = 0;
    for (let i = 0; i < l.pieces.length; i++) {
      if (st.knocked[i]) continue;
      sx += l.pieces[i]!.x; sz += l.pieces[i]!.z; n++;
    }
    return n > 0 ? { x: sx / n, z: sz / n } : null;
  }

  private placeCarBox(snap: boolean): void {
    const st = this.state;
    carQuat(st.yaw, st.pitch, this.q);
    // the box's centre sits hy above the wheels' plane, along the car's up
    const q = this.q;
    const ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x);
    const hy = this.carBox.hy;
    const x = st.pos.x + ux * hy, y = st.pos.y + uy * hy, z = st.pos.z + uz * hy;
    if (snap) this.world.placeCar(x, y, z, q.x, q.y, q.z, q.w);
    else this.world.setCar(x, y, z, q.x, q.y, q.z, q.w);
  }

  /** Latches newly knocked pieces and scores them. */
  private afterStep(): void {
    const st = this.state, w = this.world, l = this.layout;
    const P = w.poses;
    for (let i = 0; i < l.pieces.length; i++) {
      if (st.knocked[i] || !w.awake[i]) continue;
      const o = i * 7, p = l.pieces[i]!;
      if (!isKnocked(p, P[o]!, P[o + 1]!, P[o + 2]!, P[o + 3]!, P[o + 4]!, P[o + 5]!, P[o + 6]!)) continue;
      st.knocked[i] = 1;
      st.roundKnocked++;
      st.totalKnocked++;
      const top = i === l.top;
      const pts = KINDS[p.kind].points + (top ? TOP_BONUS : 0);
      st.roundPoints += pts;
      st.score += pts;
      if (top) st.topDown = true;
      this.events.push({ type: 'knock', index: i, kind: p.kind, x: P[o]!, y: P[o + 1]!, z: P[o + 2]!, top });
    }
    st.stars = starsFor(st.score, st.maxScore);
  }

  private endRound(): void {
    const st = this.state, l = this.layout;
    const cleared = st.roundPoints >= CLEAR_SHARE * st.roundMax;
    if (cleared) {
      const bonus = Math.round(CLEAR_BONUS * st.roundMax);
      st.score += bonus;
      st.roundPoints += bonus;
    }
    st.stars = starsFor(st.score, st.maxScore);
    st.results.push({ knocked: st.roundKnocked, total: l.pieces.length, points: st.roundPoints, max: st.roundMax, cleared, top: st.topDown });
    this.events.push({ type: 'roundEnd', round: st.round, cleared });
    this.setPhase('roundEnd');
  }

  private nextRound(): void {
    const st = this.state;
    if (st.round + 1 >= ROUNDS) {
      st.phase = 'finished';
      st.timeScale = 1;
      st.nitroOn = false;
      this.events.push({ type: 'finish', stars: st.stars });
      return;
    }
    st.round++;
    const l = this.layout;
    this.world.dispose();
    this.world = this.opts.makeWorld(l, this.carBox);
    st.knocked = new Uint8Array(l.pieces.length);
    st.roundKnocked = 0;
    st.roundPoints = 0;
    st.roundMax = layoutPoints(l);
    st.topDown = false;
    st.lights = 0;
    st.pos = { x: LANE.x, y: LANE.deckY, z: START_Z };
    st.vel = { x: 0, y: 0, z: 0 };
    st.v = 0;
    st.yaw = 0;
    st.pitch = 0;
    st.impactT = -1;
    st.landT = -1;
    st.timeScale = 1;
    this.latV = 0;
    this.runupT = 0;
    this.placeCarBox(true);
    this.events.push({ type: 'round', round: st.round });
    this.setPhase('intro');
  }

  private setPhase(p: Phase): void {
    this.state.phase = p;
    this.state.phaseT = 0;
  }
}
