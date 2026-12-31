// Pure drag race simulation: no three.js, no DOM, deterministic.

export const TRACK_M = 402;
export const GEARS = 5;
export const GREEN_LO = 0.80, GREEN_HI = 0.94;     // rpm band (0..1) of a perfect shift
export const COUNTDOWN_S = 3;                       // three lights, one per second, then go
export const LAUNCH_WINDOW_S = 0.4;                 // top tier only
export const NITRO_S = 2.5;
export const SHIFT_LOCKOUT_S = 0.25;
export const LIMITER_AUTO_S = 0.7;                  // time on the limiter before the automatic shift
export const MAX_DT_S = 0.1;                        // step() clamps dt to this
/** Seconds the rival takes from green to the line. Tuned so a hands-off run loses narrowly. */
export const RIVAL_TIME_S = 11;

const GEAR_TOP = [18, 32, 46, 58, 70];              // m/s
const GEAR_ACC = [9, 7, 5.5, 4.2, 3.2];             // m/s²
const PERFECT_BONUS_V = 2.5;
const EARLY_ACC_FACTOR = 0.6;
const EARLY_PENALTY_S = 0.8;
const NITRO_ACC = 6;
const NITRO_TOP = 8;
const LAUNCH_BONUS_V = 4;
const OVERSPEED_DECAY = 4;                          // m/s² back to the gear top speed once nitro ends
const RIVAL_EXP = 1.7;
/** A tap before green: the car creeps, then waits this long after green before it really goes. */
export const FALSE_START_DELAY_S = 0.5;

export type Phase = 'countdown' | 'running' | 'finished';
export type ShiftGrade = 'perfect' | 'early' | 'late';   // late = automatic shift on the limiter
export interface DragState {
  phase: Phase;
  t: number;                 // seconds since creation; the green light is at t = COUNTDOWN_S
  lights: 0 | 1 | 2 | 3 | 4; // 0..3 lights on during countdown, 4 = green
  player: { x: number; v: number; gear: number; rpm: number; nitro: 'locked' | 'ready' | 'active' | 'used'; nitroLeft: number };
  rival: { x: number; v: number };
  shifts: ShiftGrade[];      // one per shift made so far, at most GEARS - 1
  launch: 'auto' | 'perfect' | 'normal' | 'jumped';
  shiftReady: boolean;       // rpm inside the green band and a higher gear exists
  winner: 'player' | 'rival' | null;
  playerTime: number | null; rivalTime: number | null;   // seconds after the green light
}
export interface DragOptions {
  manualLaunch: boolean;   // true on the top tier
  /** The rival's run (see rivals.ts); the default is the original 11 s curve. */
  rival?: { timeS: number; exp: number };
}
export type DragEvent =
  | { type: 'light'; n: 1 | 2 | 3 } | { type: 'go' }
  | { type: 'shift'; grade: ShiftGrade; gear: number }
  | { type: 'nitro-ready' } | { type: 'nitro-on' } | { type: 'nitro-off' }
  | { type: 'false-start' }
  | { type: 'finish'; winner: 'player' | 'rival' };

function rpmFor(v: number, gear: number): number {
  const hi = GEAR_TOP[gear - 1]!;
  const lo = gear > 1 ? 0.6 * GEAR_TOP[gear - 2]! : 0;
  const rpm = 0.35 + 0.65 * (v - lo) / (hi - lo);
  return Math.min(1, Math.max(0, rpm));
}

export class DragSim {
  readonly state: DragState;
  private readonly manualLaunch: boolean;
  private launched = false;      // the car has left the line
  private lockout = 0;           // seconds until the next shift is accepted
  private earlyLeft = 0;         // seconds of reduced acceleration after an early shift
  private limiterT = 0;          // seconds spent on the limiter in this gear
  private pending: DragEvent[] = [];   // events from shift()/nitro(), delivered by the next step()
  private readonly rivalTime: number;
  private readonly rivalExp: number;
  private holdUntil = 0;         // after a false start: seconds after green before the car goes

  constructor(opts: DragOptions) {
    this.manualLaunch = opts.manualLaunch;
    const r = opts.rival;
    this.rivalTime = r && Number.isFinite(r.timeS) && r.timeS > 1 ? r.timeS : RIVAL_TIME_S;
    this.rivalExp = r && Number.isFinite(r.exp) && r.exp > 0.5 ? r.exp : RIVAL_EXP;
    this.state = {
      phase: 'countdown',
      t: 0,
      lights: 0,
      player: { x: 0, v: 0, gear: 1, rpm: rpmFor(0, 1), nitro: 'locked', nitroLeft: 0 },
      rival: { x: 0, v: 0 },
      shifts: [],
      launch: opts.manualLaunch ? 'normal' : 'auto',
      shiftReady: false,
      winner: null,
      playerTime: null,
      rivalTime: null,
    };
  }

  step(dt: number): DragEvent[] {
    const s = this.state;
    const h = Number.isFinite(dt) && dt > 0 ? Math.min(dt, MAX_DT_S) : 0;
    if (h === 0) return [];
    s.t += h;
    if (s.phase === 'finished') return [];

    const events: DragEvent[] = [];
    let run = h;                 // part of this step spent racing
    if (s.phase === 'countdown') {
      // Light n comes on at t = n - 1, so each of the three stays lit for one second.
      const on = Math.min(3, Math.floor(s.t) + 1) as 1 | 2 | 3;
      for (let n = s.lights + 1; n <= on; n++) events.push({ type: 'light', n: n as 1 | 2 | 3 });
      s.lights = on;
      if (s.t < COUNTDOWN_S) { events.push(...this.pending); this.pending = []; return events; }
      s.phase = 'running';
      s.lights = 4;
      events.push({ type: 'go' });
      run = s.t - COUNTDOWN_S;
      if (!this.manualLaunch && this.holdUntil === 0) this.launched = true;
    }
    events.push(...this.pending);
    this.pending = [];

    const tGreen = s.t - COUNTDOWN_S;
    const goAt = this.holdUntil > 0 ? this.holdUntil : LAUNCH_WINDOW_S;
    if (!this.launched && tGreen >= goAt) {
      this.launched = true;      // launch stays 'normal' (or 'jumped')
      run = Math.min(run, tGreen - goAt);
    }
    if (this.launched && run > 0) this.advancePlayer(run, tGreen - run, events);

    const u = Math.max(0, tGreen) / this.rivalTime;
    s.rival.x = TRACK_M * u ** this.rivalExp;
    s.rival.v = (this.rivalExp * TRACK_M / this.rivalTime) * u ** (this.rivalExp - 1);

    this.refreshShiftReady();
    return events;
  }

  /** The single "shift" action; during the launch window on the top tier it is the launch. */
  shift(): void {
    const s = this.state;
    // Jumping the lights: no defeat, the car just waits a moment after green. Once per race.
    if (s.phase === 'countdown') {
      if (s.lights >= 1 && this.holdUntil === 0) {
        this.holdUntil = FALSE_START_DELAY_S;
        s.launch = 'jumped';
        this.pending.push({ type: 'false-start' });
      }
      return;
    }
    if (s.phase !== 'running') return;
    if (!this.launched && this.holdUntil > 0) return;   // still held after a jump: the tap does nothing
    if (!this.launched) {
      this.launched = true;
      s.launch = 'perfect';
      s.player.v = LAUNCH_BONUS_V;
      s.player.rpm = rpmFor(s.player.v, s.player.gear);
      this.lockout = SHIFT_LOCKOUT_S;   // the taps of a mashed launch are not a gear change
      return;
    }
    if (s.player.gear >= GEARS || this.lockout > 0) return;
    const rpm = s.player.rpm;
    const grade: ShiftGrade = rpm < GREEN_LO ? 'early' : rpm <= GREEN_HI ? 'perfect' : 'late';
    this.doShift(grade, this.pending);
    this.refreshShiftReady();
  }

  nitro(): void {
    const p = this.state.player;
    if (this.state.phase !== 'running' || p.nitro !== 'ready') return;
    p.nitro = 'active';
    p.nitroLeft = NITRO_S;
    this.pending.push({ type: 'nitro-on' });
  }

  private doShift(grade: ShiftGrade, out: DragEvent[]): void {
    const s = this.state;
    const p = s.player;
    p.gear += 1;
    if (grade === 'perfect') p.v += PERFECT_BONUS_V;
    if (grade === 'early') this.earlyLeft = EARLY_PENALTY_S;
    p.rpm = rpmFor(p.v, p.gear);
    this.lockout = SHIFT_LOCKOUT_S;
    this.limiterT = 0;
    s.shifts.push(grade);
    out.push({ type: 'shift', grade, gear: p.gear });
    if (p.nitro === 'locked' && p.gear >= 2) {
      p.nitro = 'ready';
      out.push({ type: 'nitro-ready' });
    }
  }

  /** Moves the player for `h` seconds; `t0` is the time after green at the start of the move. */
  private advancePlayer(h: number, t0: number, events: DragEvent[]): void {
    const s = this.state;
    const p = s.player;
    this.lockout = Math.max(0, this.lockout - h);

    const boost = p.nitro === 'active';
    const top = GEAR_TOP[p.gear - 1]! + (boost ? NITRO_TOP : 0);
    const acc = GEAR_ACC[p.gear - 1]! * (this.earlyLeft > 0 ? EARLY_ACC_FACTOR : 1) + (boost ? NITRO_ACC : 0);
    if (p.v < top) p.v = Math.min(top, p.v + acc * h);
    else p.v = Math.max(top, p.v - OVERSPEED_DECAY * h);
    this.earlyLeft = Math.max(0, this.earlyLeft - h);

    const x0 = p.x;
    p.x += p.v * h;
    p.rpm = rpmFor(p.v, p.gear);

    if (boost) {
      p.nitroLeft = Math.max(0, p.nitroLeft - h);
      if (p.nitroLeft === 0) {
        p.nitro = 'used';
        events.push({ type: 'nitro-off' });
      }
    }

    if (p.x >= TRACK_M) {
      const frac = p.x > x0 ? (TRACK_M - x0) / (p.x - x0) : 1;
      s.playerTime = t0 + frac * h;
      s.rivalTime = this.rivalTime;   // its curve crosses the line exactly then, before or after the player
      s.winner = s.playerTime <= s.rivalTime ? 'player' : 'rival';
      s.phase = 'finished';
      events.push({ type: 'finish', winner: s.winner });
      return;
    }

    // Limiter: the child can never get stuck, the sim shifts by itself.
    if (p.gear < GEARS && p.rpm >= 1) {
      this.limiterT += h;
      if (this.limiterT >= LIMITER_AUTO_S) this.doShift('late', events);
    } else {
      this.limiterT = 0;
    }
  }

  private refreshShiftReady(): void {
    const s = this.state;
    const p = s.player;
    s.shiftReady = s.phase === 'running' && this.launched && p.gear < GEARS
      && p.rpm >= GREEN_LO && p.rpm <= GREEN_HI;
  }
}
