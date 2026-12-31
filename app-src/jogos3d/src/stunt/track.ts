// The toy stunt track: one long ribbon laid by a "turtle" (heading, pitch, bank) through a giant
// bedroom. It starts on the bed, drops to the floor, goes round a vertical loop, jumps a gap, banks
// round a table leg, runs through a cardboard box, jumps through a hoop and finishes under an arch.
// Pure maths: no three.js. Units: the car is real size (about 4.5 long), so 1 unit is about 2 cm of
// the bedroom (a 1:50 die-cast car).

export interface Vec3 { x: number; y: number; z: number }
export interface Frame { pos: Vec3; fwd: Vec3; up: Vec3; right: Vec3 }

export type SectionKind = 'start' | 'flat' | 'drop' | 'loop' | 'ramp' | 'gap' | 'landing' | 'turn' | 'bank' | 'tunnel' | 'finish';
export interface Section { kind: SectionKind; s0: number; s1: number }

/** A jump: the ramp's lip, where the landing deck begins, and where a missed jump starts again. */
export interface Jump { lipS: number; landS: number; endS: number; resetS: number; hoop?: Vec3; hoopDir?: Vec3 }
/** The vertical loop: entry, exit, centre and radius; a car that slides back starts again at resetS. */
export interface Loop { s0: number; s1: number; resetS: number; radius: number }
export type ObstacleKind = 'block' | 'duck';
export interface Obstacle { s: number; kind: ObstacleKind }
/** A coin: where it floats, and the distance along the track it belongs to. */
export interface Coin { s: number; pos: Vec3 }

export const STEP = 0.25;           // sampling step along the track
export const TRACK_HALF = 1.9;      // half the deck width
export const RAIL_H = 0.55;         // side rails stand this far above the deck
export const FLOOR_Y = 0.6;         // the deck's height when it runs on the floor
export const BED_Y = 25;            // mattress top
export const LOOP_R = 8;
export const LOOP_SHIFT = 4.8;      // sideways offset of the loop's exit so it clears its entry
/** Flight: gravity in the air, the fastest launch a lip gives, the extra kick of a jump tapped on the ramp. */
export const G_AIR = 22;
export const LAUNCH_MAX = 26;
export const LIP_BONUS = 3.5;

const DEG = Math.PI / 180;

type Piece =
  | { t: 'straight'; len: number; kind: SectionKind }
  | { t: 'pitch'; to: number; len: number; kind: SectionKind }
  | { t: 'turn'; angle: number; radius: number; bank: number; kind: SectionKind }
  | { t: 'loop'; radius: number; shift: number }
  | { t: 'descend'; toY: number; angle: number; trans: number; kind: SectionKind }
  | { t: 'mark'; name: string };

const smooth = (t: number): number => t * t * (3 - 2 * t);

/**
 * The course. Numbers are lengths along the track; angles in degrees (turns: + is left).
 * `mark`s name positions used below for the features.
 */
const COURSE: Piece[] = [
  { t: 'straight', len: 26, kind: 'start' },
  { t: 'mark', name: 'dropStart' },
  { t: 'descend', toY: FLOOR_Y, angle: -42, trans: 11, kind: 'drop' },
  { t: 'mark', name: 'floor' },
  { t: 'straight', len: 12, kind: 'flat' },
  { t: 'turn', angle: 90, radius: 18, bank: 14, kind: 'turn' },
  { t: 'mark', name: 'runUp' },
  { t: 'straight', len: 34, kind: 'flat' },
  { t: 'mark', name: 'loop' },
  { t: 'loop', radius: LOOP_R, shift: LOOP_SHIFT },
  { t: 'mark', name: 'loopEnd' },
  { t: 'straight', len: 16, kind: 'flat' },
  { t: 'mark', name: 'jump1Run' },
  { t: 'straight', len: 16, kind: 'flat' },
  { t: 'pitch', to: 22, len: 10, kind: 'ramp' },
  { t: 'straight', len: 10, kind: 'ramp' },
  { t: 'mark', name: 'lip1' },
  { t: 'pitch', to: -28, len: 17, kind: 'gap' },
  { t: 'mark', name: 'land1' },
  { t: 'straight', len: 4, kind: 'landing' },
  { t: 'descend', toY: FLOOR_Y, angle: -22, trans: 8, kind: 'landing' },
  { t: 'mark', name: 'land1End' },
  { t: 'straight', len: 6, kind: 'flat' },
  { t: 'mark', name: 'bank' },
  { t: 'turn', angle: 180, radius: 17, bank: 38, kind: 'bank' },
  { t: 'mark', name: 'bankEnd' },
  { t: 'straight', len: 12, kind: 'flat' },
  { t: 'mark', name: 'tunnel' },
  { t: 'straight', len: 30, kind: 'tunnel' },
  { t: 'mark', name: 'tunnelEnd' },
  { t: 'straight', len: 6, kind: 'flat' },
  { t: 'turn', angle: -90, radius: 18, bank: 15, kind: 'turn' },
  { t: 'mark', name: 'jump2Run' },
  { t: 'straight', len: 14, kind: 'flat' },
  { t: 'pitch', to: 22, len: 10, kind: 'ramp' },
  { t: 'straight', len: 10, kind: 'ramp' },
  { t: 'mark', name: 'lip2' },
  { t: 'pitch', to: -28, len: 17, kind: 'gap' },
  { t: 'mark', name: 'land2' },
  { t: 'straight', len: 4, kind: 'landing' },
  { t: 'descend', toY: FLOOR_Y, angle: -22, trans: 8, kind: 'landing' },
  { t: 'mark', name: 'finishRun' },
  { t: 'straight', len: 24, kind: 'flat' },
  { t: 'mark', name: 'finish' },
  { t: 'straight', len: 34, kind: 'finish' },
];

/** Where the track starts: on the bed, heading +z. */
export const START: Vec3 = { x: -60, y: BED_Y + 0.9, z: -72 };

export class Track {
  readonly length: number;
  readonly sections: Section[] = [];
  readonly marks: Record<string, number> = {};
  readonly loop: Loop;
  readonly loopCenter!: Vec3;
  readonly loopAxis!: Vec3;
  readonly jumps: Jump[];
  readonly boosters: number[];
  readonly obstacles: Obstacle[];
  readonly coins: Coin[];
  readonly finishS: number;
  // sample arrays, 3 numbers per sample
  private readonly P: number[] = [];
  private readonly F: number[] = [];
  private readonly U: number[] = [];
  private readonly R: number[] = [];
  private readonly n: number;

  constructor() {
    let x = START.x, y = START.y, z = START.z;
    let yaw = 0, pitch = 0, bank = 0;
    let s = 0;
    const push = (): void => {
      const cp = Math.cos(pitch);
      const f = { x: cp * Math.sin(yaw), y: Math.sin(pitch), z: cp * Math.cos(yaw) };
      const r0 = { x: -Math.cos(yaw), y: 0, z: Math.sin(yaw) };
      const u0 = cross(r0, f);
      // bank: + tilts the deck's up toward the left (the inside of a left turn)
      const cb = Math.cos(bank), sb = Math.sin(bank);
      const u = { x: u0.x * cb - r0.x * sb, y: u0.y * cb - r0.y * sb, z: u0.z * cb - r0.z * sb };
      const r = cross(f, u);
      this.P.push(x, y, z);
      this.F.push(f.x, f.y, f.z);
      this.U.push(u.x, u.y, u.z);
      this.R.push(r.x, r.y, r.z);
    };
    /** Advances one step with the given orientation at the step's middle, plus a sideways nudge. */
    const step = (side = 0): void => {
      const cp = Math.cos(pitch);
      x += cp * Math.sin(yaw) * STEP + -Math.cos(yaw) * side;
      y += Math.sin(pitch) * STEP;
      z += cp * Math.cos(yaw) * STEP + Math.sin(yaw) * side;
      s += STEP;
      push();
    };
    const section = (kind: SectionKind, s0: number): void => {
      const last = this.sections[this.sections.length - 1];
      if (last && last.kind === kind && Math.abs(last.s1 - s0) < 1e-6) last.s1 = s;
      else this.sections.push({ kind, s0, s1: s });
    };
    const pitchRun = (to: number, len: number, kind: SectionKind): void => {
      const from = pitch, s0 = s, steps = Math.max(1, Math.round(len / STEP));
      for (let i = 0; i < steps; i++) { pitch = from + (to - from) * smooth((i + 0.5) / steps); step(); }
      pitch = to;
      section(kind, s0);
    };
    const straight = (len: number, kind: SectionKind): void => {
      const s0 = s, steps = Math.max(1, Math.round(len / STEP));
      for (let i = 0; i < steps; i++) step();
      section(kind, s0);
    };
    push();
    for (const p of COURSE) {
      if (p.t === 'mark') { this.marks[p.name] = s; continue; }
      if (p.t === 'straight') straight(p.len, p.kind);
      else if (p.t === 'pitch') pitchRun(p.to * DEG, p.len, p.kind);
      else if (p.t === 'descend') {
        // down at `angle`, then level out, landing exactly at toY: the straight part is solved for
        const trans = (from: number, to: number): number => { // height change of a smooth pitch change
          const steps = Math.round(p.trans / STEP);
          let dy = 0;
          for (let i = 0; i < steps; i++) dy += Math.sin(from + (to - from) * smooth((i + 0.5) / steps)) * STEP;
          return dy;
        };
        // a shallower slope when the drop is too short for the asked one
        let a = p.angle * DEG, dy = 0;
        for (let k = 0; k < 80; k++, a *= 0.95) {
          dy = p.toY - y - trans(pitch, a) - trans(a, 0);
          if (dy / Math.sin(a) >= 0) break;
        }
        const len = Math.max(0, dy / Math.sin(a));
        pitchRun(a, p.trans, p.kind);
        straight(len, p.kind);
        pitchRun(0, p.trans, p.kind);
        y = p.toY; // tiny rounding: the floor is the floor
      } else if (p.t === 'turn') {
        const len = Math.abs(p.angle * DEG) * p.radius, steps = Math.max(1, Math.round(len / STEP));
        const rate = (p.angle * DEG) / steps, s0 = s, sign = Math.sign(p.angle);
        for (let i = 0; i < steps; i++) {
          const t = (i + 0.5) / steps;
          bank = sign * p.bank * DEG * smooth(Math.min(1, Math.min(t, 1 - t) * 4)); // eases in and out over a quarter
          yaw += rate;
          step();
        }
        bank = 0;
        section(p.kind, s0);
      } else {
        // the loop: pitch goes once round while the track slides sideways so the exit clears the entry
        const len = 2 * Math.PI * p.radius, steps = Math.round(len / STEP), s0 = s;
        const loopStart = { x, y, z };
        let lastShift = 0;
        for (let i = 0; i < steps; i++) {
          pitch = (2 * Math.PI * (i + 0.5)) / steps;
          const shift = p.shift * smooth((i + 1) / steps);
          step(-(shift - lastShift)); // to the left of the direction of travel
          lastShift = shift;
        }
        pitch = 0;
        section('loop', s0);
        // the circle's centre is R above the entry, half the sideways slide to the left; its axis is the right vector
        this.loopCenter = { x: loopStart.x + Math.cos(yaw) * p.shift / 2, y: loopStart.y + p.radius, z: loopStart.z - Math.sin(yaw) * p.shift / 2 };
        this.loopAxis = { x: -Math.cos(yaw), y: 0, z: Math.sin(yaw) };
      }
    }
    this.n = this.P.length / 3;
    this.length = (this.n - 1) * STEP;
    const m = this.marks as Record<string, number>;
    this.loopCenter ??= { x: 0, y: 0, z: 0 };
    this.loopAxis ??= { x: 1, y: 0, z: 0 };
    this.loop = { s0: m.loop!, s1: m.loopEnd!, resetS: m.runUp! + 4, radius: LOOP_R };
    this.jumps = [
      { lipS: m.lip1!, landS: m.land1!, endS: m.land1End!, resetS: m.jump1Run! + 2 },
      { lipS: m.lip2!, landS: m.land2!, endS: m.finishRun!, resetS: m.jump2Run! + 2 },
    ];
    // the hoop of the second jump hangs where a good jump is at its highest
    const top = this.flight(this.jumps[1]!, true).reduce((a, b) => (b.y > a.y ? b : a));
    this.jumps[1]!.hoop = { x: top.x, y: top.y + 0.7, z: top.z };
    const lip2 = this.frame(m.lip2!);
    this.jumps[1]!.hoopDir = { x: lip2.fwd.x, y: 0, z: lip2.fwd.z };
    this.finishS = m.finish!;
    // boosters: pads that push the car and refill the nitro
    this.boosters = [m.floor! + 5, m.runUp! + 14, m.jump1Run! + 10, m.bankEnd! + 4, m.jump2Run! + 8];
    // things lying on the track: hop over them or bump into them
    this.obstacles = [
      { s: m.runUp! + 24, kind: 'block' },
      { s: m.loopEnd! + 16, kind: 'duck' },
      { s: m.tunnel! + 20, kind: 'block' },
      { s: m.finishRun! + 13, kind: 'duck' },
    ];
    this.coins = buildCoins(m, this);
  }

  /**
   * Points of a launch off `jump`'s lip at the fastest speed (with the jump tapped on the ramp, or not),
   * every 1/30 s until it is back down at the landing deck's height.
   */
  flight(jump: Jump, tapped: boolean, speed = LAUNCH_MAX): Vec3[] {
    const lip = this.frame(jump.lipS);
    const kick = tapped ? LIP_BONUS : 0;
    const p = { ...lip.pos };
    const v = { x: lip.fwd.x * speed + lip.up.x * kick, y: lip.fwd.y * speed + lip.up.y * kick, z: lip.fwd.z * speed + lip.up.z * kick };
    const floor = this.frame(jump.landS).pos.y;
    const out: Vec3[] = [];
    const dt = 1 / 30;
    for (let i = 0; i < 300 && (p.y >= floor || v.y > 0); i++) {
      out.push({ ...p });
      v.y -= G_AIR * dt;
      p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    }
    return out;
  }

  /** Position and axes at distance `s` (clamped to the track). Writes into `out` when given. */
  frame(s: number, out?: Frame): Frame {
    const o = out ?? { pos: v0(), fwd: v0(), up: v0(), right: v0() };
    const u = Math.min(Math.max(Number.isFinite(s) ? s : 0, 0), this.length) / STEP;
    const i = Math.min(this.n - 2, Math.floor(u));
    const k = u - i;
    lerp3(this.P, i, k, o.pos);
    lerp3(this.F, i, k, o.fwd); norm(o.fwd);
    lerp3(this.U, i, k, o.up); norm(o.up);
    lerp3(this.R, i, k, o.right); norm(o.right);
    return o;
  }

  /** The kind of track at `s`. */
  kindAt(s: number): SectionKind {
    for (const sec of this.sections) if (s >= sec.s0 && s < sec.s1) return sec.kind;
    return s < 0 ? 'start' : 'finish';
  }

  /** The section that contains `s`. */
  sectionAt(s: number): Section {
    for (const sec of this.sections) if (s >= sec.s0 && s < sec.s1) return sec;
    return this.sections[s < 0 ? 0 : this.sections.length - 1]!;
  }

  /** The distance in [from, to] whose point is nearest to (x, z) seen from above. */
  locate(x: number, z: number, from: number, to: number): number {
    const a = Math.max(0, Math.floor(from / STEP)), b = Math.min(this.n - 2, Math.ceil(to / STEP));
    let best = a, bestD = Infinity;
    for (let i = a; i <= b; i++) {
      const dx = this.P[i * 3]! - x, dz = this.P[i * 3 + 2]! - z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    // refine on the segment toward the nearer neighbour
    const seg = (i: number): number => {
      const ax = this.P[i * 3]!, az = this.P[i * 3 + 2]!, bx = this.P[i * 3 + 3]!, bz = this.P[i * 3 + 5]!;
      const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez;
      return l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
    };
    const fwd = seg(best);
    if (fwd > 0 || best === 0) return (best + fwd) * STEP;
    return (best - 1 + seg(best - 1)) * STEP;
  }

  /** Raw samples (positions, forward, up, right), for building meshes. */
  samples(): { P: readonly number[]; F: readonly number[]; U: readonly number[]; R: readonly number[]; count: number } {
    return { P: this.P, F: this.F, U: this.U, R: this.R, count: this.n };
  }
}

/** Coins: lines on the track, little arcs to hop for, and arcs in the air along a good jump. */
function buildCoins(m: Record<string, number>, track: Track): Coin[] {
  const out: Coin[] = [];
  const at = (s: number, lift: number): void => {
    const f = track.frame(s);
    out.push({ s, pos: { x: f.pos.x + f.up.x * lift, y: f.pos.y + f.up.y * lift, z: f.pos.z + f.up.z * lift } });
  };
  const line = (from: number, count: number, gap: number): void => {
    for (let i = 0; i < count; i++) at(from + i * gap, 1.1);
  };
  const hop = (s: number): void => { at(s - 1.8, 2.5); at(s, 2.9); at(s + 1.8, 2.5); };
  line(m.dropStart! - 14, 3, 4);                       // on the bed
  line(m.dropStart! + 12, 4, 6);                       // down the drop
  line(m.runUp! + 2, 3, 3.5);                          // the run-up
  hop(m.runUp! + 24);                                  // over the block
  line(m.loop! + 5, 7, (2 * Math.PI * LOOP_R - 10) / 6); // round the loop
  hop(m.loopEnd! + 16);                                // over the duck
  line(m.jump1Run! + 5, 3, 4);
  for (const j of track.jumps) {                       // through the air on a good jump
    const path = track.flight(j, true);
    for (let i = 1; i <= 5; i++) {
      const p = path[Math.round(((path.length - 1) * i) / 6)]!;
      out.push({ s: track.locate(p.x, p.z, j.lipS - 1, j.endS + 10), pos: { x: p.x, y: p.y + 0.7, z: p.z } });
    }
  }
  line(m.bank! + 6, 6, (Math.PI * 17 - 12) / 5);       // round the bank
  line(m.tunnel! + 3, 3, 4);
  hop(m.tunnel! + 20);                                 // over the block in the box
  line(m.jump2Run! + 1, 3, 4);
  hop(m.finishRun! + 13);                               // over the last duck
  return out.sort((a, b) => a.s - b.s);
}

const v0 = (): Vec3 => ({ x: 0, y: 0, z: 0 });
function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}
function lerp3(arr: readonly number[], i: number, k: number, o: Vec3): void {
  const a = i * 3, b = a + 3;
  o.x = arr[a]! + (arr[b]! - arr[a]!) * k;
  o.y = arr[a + 1]! + (arr[b + 1]! - arr[a + 1]!) * k;
  o.z = arr[a + 2]! + (arr[b + 2]! - arr[a + 2]!) * k;
}
function norm(v: Vec3): void {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  v.x /= l; v.y /= l; v.z /= l;
}

/** One shared track (it never changes). */
let shared: Track | null = null;
export function stuntTrack(): Track {
  shared ??= new Track();
  return shared;
}
