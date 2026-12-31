// The toy stunt run: the car rides the track by itself (its position is a distance along it), the
// child only holds NITRO and taps JUMP. Gravity along the track speeds it up downhill and slows it
// uphill, pads boost it, a loop needs speed, ramps throw it on a real arc. Nothing ever fails for
// good: a loop taken too slowly rolls back and tries again, a short jump tumbles and starts again
// before the ramp, and the second try always gets a helping push. Pure logic, no three.js.
import { G_AIR, LAUNCH_MAX, LIP_BONUS, stuntTrack, type Frame, type Jump, type Track, type Vec3 } from './track';

export const G = 15;                 // gravity (units/s²): a little stronger than real, toy cars feel snappy
export const COUNTDOWN_S = 2.1;      // three beeps then go
export const V_CRUISE = 14;          // the little motor pushes the car up to this
const MOTOR = 8;
const DRAG = 0.0032;
const ROLL = 0.25;
export const NITRO_A = 9;
export const NITRO_SECONDS = 3.2;    // a full tank lasts this long
export const BOOST_V = 27;           // a pad brings the car at least to this speed
const BOOST_KICK = 4;
const BOOST_REFILL = 0.5;
export const VMAX = 38;
const HOP_V = 10;
const HOP_G = 24;
export const HOP_CLEAR = 1.3;        // hop height that clears an obstacle
const OBSTACLE_SLOW = 0.5;
const LATE_TAP_S = 0.3;              // a tap just after the lip still counts as on the ramp
const ARM_RANGE = 14;                // jump counts as "on the ramp" this far before the lip
const TUMBLE_S = 1.2;
const MAX_AIR_S = 5;
const SLIDE_BRAKE = 14;
const FINISH_BRAKE = 22;
/** Second tries: the loop and the jumps always work after one miss. */
export const LOOP_SAFE_V = 33;
export const JUMP_SAFE_V = LAUNCH_MAX;
const COIN_R = 1.7;
/** Two stars: this share of the coins. Three: that and the finish under PAR_S. */
export const COIN_GOAL = 0.75;
export const PAR_S = 22;
const MAX_DT = 1 / 20;

export type Phase = 'countdown' | 'running' | 'finished';
export type Mode = 'track' | 'air' | 'sliding' | 'tumble';
export type Hint = 'none' | 'nitro' | 'jump';

export interface StuntInput { nitro: boolean; jump: boolean }

export type StuntEvent =
  | { type: 'light'; n: number }
  | { type: 'go' }
  | { type: 'nitro' }
  | { type: 'boost'; index: number }
  | { type: 'coin'; index: number }
  | { type: 'hop' }
  | { type: 'clear'; index: number }
  | { type: 'bonk'; index: number }
  | { type: 'launch'; jump: number }
  | { type: 'flap' }
  | { type: 'land'; power: number }
  | { type: 'slide' }
  | { type: 'tumble' }
  | { type: 'reset' }
  | { type: 'loop' }
  | { type: 'finish'; stars: 1 | 2 | 3 };

export interface StuntState {
  t: number;
  phase: Phase;
  mode: Mode;
  lights: number;          // 0..3 beeps so far, 4 = go
  s: number;               // distance along the track (in the air: the point under the car)
  v: number;               // speed along the track (negative: rolling back)
  hop: number;             // height of a hop above the deck
  pos: Vec3;               // the car's position (wheels' plane, centre)
  fwd: Vec3;               // the car's axes for drawing
  up: Vec3;
  vel: Vec3;               // velocity in the air
  spin: number;            // tumble angle
  nitro: number;           // tank 0..1
  nitroOn: boolean;
  armed: boolean;          // jump tapped on the ramp: a higher launch
  flapped: boolean;
  airT: number;
  coins: boolean[];
  coinCount: number;
  knocked: boolean[];      // obstacles bumped away
  boostT: number;          // seconds since the last pad (for the glow)
  hint: Hint;
  retries: number;
  finishT: number;         // race time at the line (NaN until then)
  stars: 0 | 1 | 2 | 3;
  progress: number;        // 0..1 to the finish line
}

/** Stars for a finished run: 1 for finishing, 2 with enough coins, 3 with the coins and a quick time. */
export function starsFor(coins: number, total: number, time: number): 1 | 2 | 3 {
  if (!(total > 0) || coins < Math.ceil(total * COIN_GOAL)) return 1;
  return time <= PAR_S ? 3 : 2;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const zero = (): Vec3 => ({ x: 0, y: 0, z: 0 });

export class StuntSim {
  readonly track: Track;
  readonly state: StuntState;
  private input: StuntInput = { nitro: false, jump: false };
  private jumpQueued = false;
  private readonly fr: Frame = { pos: zero(), fwd: zero(), up: zero(), right: zero() };
  private readonly fr2: Frame = { pos: zero(), fwd: zero(), up: zero(), right: zero() };
  private jumpNow: Jump | null = null;
  private assistLoop = false;
  private readonly assistJump: boolean[];
  private loopDone = false;

  constructor(track: Track = stuntTrack()) {
    this.track = track;
    this.assistJump = track.jumps.map(() => false);
    this.state = {
      t: 0, phase: 'countdown', mode: 'track', lights: 0, s: 2, v: 0, hop: 0,
      pos: zero(), fwd: zero(), up: zero(), vel: zero(), spin: 0,
      nitro: 1, nitroOn: false, armed: false, flapped: false, airT: 0,
      coins: track.coins.map(() => false), coinCount: 0, knocked: track.obstacles.map(() => false),
      boostT: 99, hint: 'none', retries: 0, finishT: NaN, stars: 0, progress: 0,
    };
    this.pose();
  }

  /** Held nitro and a jump tap (a tap is remembered until the next step uses it). */
  setInput(input: StuntInput): void {
    this.input = { nitro: !!input.nitro, jump: !!input.jump };
    if (input.jump) this.jumpQueued = true;
  }

  /** Puts the car somewhere (tests): on the track at `s` with speed `v`, the race running. */
  placeAt(s: number, v: number): void {
    const st = this.state;
    st.phase = 'running';
    st.t = Math.max(st.t, COUNTDOWN_S);
    st.lights = 4;
    st.mode = 'track';
    st.s = s;
    st.v = v;
    st.hop = 0;
    this.pose();
  }

  step(dtRaw: number): StuntEvent[] {
    const ev: StuntEvent[] = [];
    const dt = clamp(Number.isFinite(dtRaw) ? dtRaw : 0, 0, MAX_DT);
    if (dt <= 0) return ev;
    const st = this.state;
    st.t += dt;
    st.boostT += dt;
    const tap = this.jumpQueued;
    this.jumpQueued = false;

    if (st.phase === 'countdown') {
      const n = Math.min(4, Math.floor((st.t / COUNTDOWN_S) * 3) + 1);
      if (st.t >= COUNTDOWN_S) { st.lights = 4; st.phase = 'running'; ev.push({ type: 'go' }); }
      else if (n > st.lights) { st.lights = n; ev.push({ type: 'light', n }); }
      this.pose();
      return ev;
    }

    const running = st.phase === 'running';
    const wasOn = st.nitroOn;
    st.nitroOn = running && this.input.nitro && st.nitro > 0 && st.mode === 'track';
    if (st.nitroOn && !wasOn) ev.push({ type: 'nitro' });
    if (st.nitroOn) st.nitro = Math.max(0, st.nitro - dt / NITRO_SECONDS);

    if (st.mode === 'track') this.onTrack(dt, tap && running, ev);
    else if (st.mode === 'air') this.inAir(dt, tap && running, ev);
    else if (st.mode === 'sliding') this.sliding(dt, ev);
    else this.tumbling(dt, ev);

    if (st.mode !== 'tumble') this.collect(ev);
    if (running && st.mode === 'track' && st.s >= this.track.finishS) {
      st.phase = 'finished';
      st.finishT = st.t - COUNTDOWN_S;
      st.stars = starsFor(st.coinCount, st.coins.length, st.finishT);
      st.nitroOn = false;
      st.hint = 'none';
      ev.push({ type: 'finish', stars: st.stars });
    }
    st.progress = clamp(st.s / this.track.finishS, 0, 1);
    this.pose();
    return ev;
  }

  private onTrack(dt: number, tap: boolean, ev: StuntEvent[]): void {
    const st = this.state, tr = this.track;
    const f = tr.frame(st.s, this.fr);
    const kind = tr.kindAt(st.s);
    const inLoop = kind === 'loop';
    const jump = this.jumpAhead(st.s);

    // jump: on a ramp it arms a higher launch, elsewhere a hop (never in the loop)
    if (tap && !inLoop) {
      if (jump && st.s > jump.lipS - ARM_RANGE) st.armed = true;
      else if (st.hop === 0) { st.hop = 0.001; this.hopV = HOP_V; ev.push({ type: 'hop' }); }
    }
    if (st.hop > 0) {
      st.hop += this.hopV * dt;
      this.hopV -= HOP_G * dt;
      if (st.hop <= 0) { st.hop = 0; this.hopV = 0; }
    }

    let a = -G * f.fwd.y - DRAG * st.v * Math.abs(st.v) - ROLL * Math.sign(st.v);
    if (st.phase === 'running') {
      a += MOTOR * clamp((V_CRUISE - st.v) / 3, 0, 1);
      if (st.nitroOn) a += NITRO_A;
    } else {
      a -= FINISH_BRAKE * Math.sign(st.v);
      if (Math.abs(st.v) < FINISH_BRAKE * dt) { st.v = 0; a = 0; }
    }
    const prev = st.s;
    st.v = clamp(st.v + a * dt, -VMAX, VMAX);
    if (inLoop && this.assistLoop) st.v = Math.max(st.v, LOOP_SAFE_V * 0.6);
    st.s += st.v * dt;
    if (st.phase !== 'running') return;

    // entering the loop on a second try: the helping push
    if (prev < tr.loop.s0 && st.s >= tr.loop.s0 && this.assistLoop) {
      st.v = Math.max(st.v, LOOP_SAFE_V);
      ev.push({ type: 'boost', index: -1 });
    }
    if (prev < tr.loop.s1 && st.s >= tr.loop.s1 && !this.loopDone) {
      this.loopDone = true;
      this.assistLoop = false;
      if (st.hint === 'nitro') st.hint = 'none';
      ev.push({ type: 'loop' });
    }

    // boosters
    tr.boosters.forEach((b, i) => {
      if (prev < b && st.s >= b) {
        st.v = Math.min(VMAX, Math.max(st.v + BOOST_KICK, BOOST_V));
        st.nitro = Math.min(1, st.nitro + BOOST_REFILL);
        st.boostT = 0;
        ev.push({ type: 'boost', index: i });
      }
    });
    // obstacles: hop over them or bump them away
    tr.obstacles.forEach((o, i) => {
      if (st.knocked[i] || !(prev < o.s && st.s >= o.s)) return;
      if (st.hop >= HOP_CLEAR) { ev.push({ type: 'clear', index: i }); return; }
      st.knocked[i] = true;
      st.v *= OBSTACLE_SLOW;
      ev.push({ type: 'bonk', index: i });
    });

    // the loop holds the car only while it is fast enough: otherwise it rolls back
    if (st.s >= tr.loop.s0 && st.s < tr.loop.s1) {
      const u = tr.frame(st.s, this.fr2).up;
      const grip = (st.v * st.v) / tr.loop.radius + G * u.y;
      if (st.v <= 0.5 || (u.y < -0.2 && grip < 0)) {
        st.mode = 'sliding';
        st.v = Math.min(st.v, 0) - 1.5;
        st.hop = 0;
        st.nitroOn = false;
        ev.push({ type: 'slide' });
      }
    }

    // the ramp's lip: off into the air
    if (jump && prev < jump.lipS && st.s >= jump.lipS) {
      const j = tr.jumps.indexOf(jump);
      if (this.assistJump[j]) { st.v = Math.max(st.v, JUMP_SAFE_V); ev.push({ type: 'boost', index: -1 }); }
      const lip = tr.frame(jump.lipS, this.fr2);
      const kick = st.armed ? LIP_BONUS : 0;
      const speed = Math.min(st.v, LAUNCH_MAX); // the lip is shaped for a jump that lands on the deck
      st.vel.x = lip.fwd.x * speed + lip.up.x * kick;
      st.vel.y = lip.fwd.y * speed + lip.up.y * kick;
      st.vel.z = lip.fwd.z * speed + lip.up.z * kick;
      st.flapped = st.armed;
      this.airPos = { ...lip.pos };
      st.mode = 'air';
      st.airT = 0;
      st.hop = 0;
      st.armed = false;
      this.jumpNow = jump;
      ev.push({ type: 'launch', jump: j });
    }
  }

  private hopV = 0;
  private airPos: Vec3 = zero();

  private inAir(dt: number, tap: boolean, ev: StuntEvent[]): void {
    const st = this.state, tr = this.track, j = this.jumpNow!;
    if (tap && !st.flapped && st.airT < LATE_TAP_S) { // a little late: still the high launch
      st.flapped = true;
      const lip = tr.frame(j.lipS, this.fr2);
      st.vel.x += lip.up.x * LIP_BONUS; st.vel.y += lip.up.y * LIP_BONUS; st.vel.z += lip.up.z * LIP_BONUS;
      ev.push({ type: 'flap' });
    }
    st.airT += dt;
    st.vel.y -= G_AIR * dt;
    const p = this.airPos;
    p.x += st.vel.x * dt; p.y += st.vel.y * dt; p.z += st.vel.z * dt;
    st.s = tr.locate(p.x, p.z, j.lipS - 1, j.endS + 30);
    const under = tr.frame(st.s, this.fr);
    const landY = tr.frame(j.landS, this.fr2).pos.y;
    if (st.s >= j.landS - 0.5 && p.y <= under.pos.y + 0.02 && st.vel.y <= 0) {
      const along = st.vel.x * under.fwd.x + st.vel.y * under.fwd.y + st.vel.z * under.fwd.z;
      const into = -(st.vel.x * under.up.x + st.vel.y * under.up.y + st.vel.z * under.up.z);
      st.v = Math.max(8, along);
      st.mode = 'track';
      this.assistJump[tr.jumps.indexOf(j)] = false;
      if (st.hint === 'jump') st.hint = 'none';
      ev.push({ type: 'land', power: clamp(into / 16, 0, 1) });
      return;
    }
    if ((st.s < j.landS - 0.5 && p.y < landY - 1.5) || st.airT > MAX_AIR_S) {
      st.mode = 'tumble';
      st.airT = 0;
      st.spin = 0;
      st.nitroOn = false;
      ev.push({ type: 'tumble' });
    }
  }

  private sliding(dt: number, ev: StuntEvent[]): void {
    const st = this.state, tr = this.track;
    const f = tr.frame(st.s, this.fr);
    let a = -G * f.fwd.y - DRAG * st.v * Math.abs(st.v);
    if (st.s < tr.loop.s0) a += SLIDE_BRAKE * (st.v < 0 ? 1 : -1); // back on the flat: it slows down
    st.v += a * dt;
    st.s += st.v * dt;
    if (st.s < tr.loop.s0 && Math.abs(st.v) < 0.6) {
      // stopped on the run-up: try again, with a push this time, and show the nitro button
      st.v = 0;
      st.mode = 'track';
      st.retries++;
      this.assistLoop = true;
      st.hint = 'nitro';
      ev.push({ type: 'reset' });
    }
  }

  private tumbling(dt: number, ev: StuntEvent[]): void {
    const st = this.state, tr = this.track, j = this.jumpNow!;
    st.airT += dt;
    st.spin += dt * 9;
    st.vel.y -= G_AIR * dt;
    st.vel.x *= 1 - 1.5 * dt; st.vel.z *= 1 - 1.5 * dt;
    const p = this.airPos;
    p.x += st.vel.x * dt; p.z += st.vel.z * dt;
    p.y = Math.max(0.4, p.y + st.vel.y * dt); // the blocks on the floor stop the fall
    if (st.airT < TUMBLE_S) return;
    // back before the ramp, standing still, with a push on the next launch
    st.mode = 'track';
    st.s = j.resetS;
    st.v = 0;
    st.spin = 0;
    st.hop = 0;
    st.retries++;
    this.assistJump[tr.jumps.indexOf(j)] = true;
    st.hint = 'jump';
    ev.push({ type: 'reset' });
  }

  /** The jump whose ramp or run-up the car is on (or about to reach). */
  private jumpAhead(s: number): Jump | null {
    for (const j of this.track.jumps) if (s < j.lipS && s > j.lipS - 40) return j;
    return null;
  }

  private collect(ev: StuntEvent[]): void {
    const st = this.state, tr = this.track;
    const lift = 0.7;
    const cx = st.pos.x + st.up.x * lift, cy = st.pos.y + st.up.y * lift, cz = st.pos.z + st.up.z * lift;
    tr.coins.forEach((c, i) => {
      if (st.coins[i] || Math.abs(c.s - st.s) > 6) return;
      const p = c.pos;
      if ((p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2 > COIN_R * COIN_R) return;
      st.coins[i] = true;
      st.coinCount++;
      ev.push({ type: 'coin', index: i });
    });
  }

  /** The car's position and axes for drawing, from the mode. */
  private pose(): void {
    const st = this.state, tr = this.track;
    if (st.mode === 'track' || st.mode === 'sliding') {
      const f = tr.frame(st.s, this.fr);
      st.pos.x = f.pos.x + f.up.x * st.hop; st.pos.y = f.pos.y + f.up.y * st.hop; st.pos.z = f.pos.z + f.up.z * st.hop;
      copy(st.fwd, f.fwd);
      copy(st.up, f.up);
      return;
    }
    const f = tr.frame(st.s, this.fr);
    copy(st.pos, this.airPos);
    // nose along the flight, wings level with the track's right
    const sp = Math.hypot(st.vel.x, st.vel.y, st.vel.z) || 1;
    let fx = st.vel.x / sp, fy = st.vel.y / sp, fz = st.vel.z / sp;
    if (st.mode === 'tumble') {
      // nose over: rotate about the track's right axis
      const c = Math.cos(st.spin), s = Math.sin(st.spin);
      const ux = f.up.x, uy = f.up.y, uz = f.up.z;
      const nfx = f.fwd.x * c - ux * s, nfy = f.fwd.y * c - uy * s, nfz = f.fwd.z * c - uz * s;
      st.up.x = ux * c + f.fwd.x * s; st.up.y = uy * c + f.fwd.y * s; st.up.z = uz * c + f.fwd.z * s;
      st.fwd.x = nfx; st.fwd.y = nfy; st.fwd.z = nfz;
      return;
    }
    // a gentle nose-down as it falls, never past 35 degrees
    const pitch = clamp(Math.asin(clamp(fy, -1, 1)), -0.6, 0.6);
    const hl = Math.hypot(fx, fz) || 1;
    fx = (fx / hl) * Math.cos(pitch); fz = (fz / hl) * Math.cos(pitch); fy = Math.sin(pitch);
    st.fwd.x = fx; st.fwd.y = fy; st.fwd.z = fz;
    // up = right × fwd
    const r = f.right;
    st.up.x = r.y * fz - r.z * fy; st.up.y = r.z * fx - r.x * fz; st.up.z = r.x * fy - r.y * fx;
  }
}

function copy(o: Vec3, a: Vec3): void { o.x = a.x; o.y = a.y; o.z = a.z; }
