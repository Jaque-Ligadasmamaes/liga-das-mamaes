// Pure kart-race simulation: no three.js, no DOM, deterministic, fixed time step.
//
// Eight karts on the playroom circuit, all driven by the same arcade model: steering turns the nose at a
// rate that is quick when slow and calmer when fast; an engine/drag curve tops out at VTOP; boosts add
// speed on top. Low rails keep every kart on the deck: touching one turns the kart along it and costs a
// little speed, never a stop. The ball's island in the split is a rail too. Karts nudge each other
// softly. Over the hump bridge a fast kart leaves the deck for a moment (simple ballistics).
//
// Holding a steer button hard through a bend for a moment starts a drift (a little hop); the longer it
// is held the hotter the sparks (level 1, then 2); letting go of a hot drift gives a short mini-boost.
// Boost pads push, gift boxes give one of seven friendly items (items.ts), the stronger ones further back.
// Three small skills pay a boost too, each forgiving: a press near the green light (early presses cost
// nothing), a trick on any press while flying off a ramp, and a slipstream: a second close behind a kart.
//
// Car 0 is the player (whoever the child picked: the sim knows no names, only cars), driven by
// setInput()/press()/useItem(); with the assist (lite tier, touch) the kart accelerates by itself, eases off
// before tight bends and its nose is helped round. Cars 1..7 are the rivals: the autopilot drives them,
// each with a wish of its own for where to be against the player, a few metres ahead or behind, that
// swings to and fro (pack()). So the eight stay together and swap places all the race long. How far
// forward the pack runs depends on the player: a child who steers has it a little behind and usually
// finishes on the podium; one who never touches the steering sees it pull away. Nobody is ever stuck:
// stopped or backwards for two seconds puts a kart back on the road, and the race has a time limit.

import { autopilot, type PilotStyle } from './autopilot';
import { BOOST_V, VTOP, safeSpeed, steerRadius } from './handling';
import {
  BALL, BALLOON, BOX_COOL_S, BOX_RESPAWN_S, JACK, MOUSE, ROLL_S, SHIELD_S, SOAP, SPIN_KEEP, SPIN_S, TURBO_S, newBall, newJack, newMouse, newPuddle, rng, rollItem,
  type Ball, type ItemKind, type Jack, type Mouse, type Puddle, type Thing,
} from './items';
import {
  BOX_ROWS, EASE, LENGTH, PADS, curvatureAt, deltaS, edgeAt, hasCut, headingAt, inCut, islandAt, islandMid, leftAt, nearest, offsetPoint, surfaceY, wrapAngle, wrapS,
} from './track';

export const LAPS = 3;
export const KARTS = 8;
export const COUNTDOWN_S = 3;
export const FIXED_DT = 1 / 120;
export const MAX_DT_S = 0.1;
/** The race ends for the player this long after the green whatever happens (nobody plays for ever). */
export const MAX_RACE_S = 200;

export { BOOST_V, VTOP, safeSpeed, steerRadius };
const ACCEL = 15;
const BOOST_ACC = 22;
const BRAKE = 28;
const COAST = 3;
const STEER_RATE = 6;                   // 1/s: touch and the rivals' steering ramps at this rate
const DESK_STEER_RATE = 4;              // keys ramp a little slower: a tap is a nudge...
const DESK_BACK_RATE = 9;               // ...but let go or change side and the wheel is there at once
const ASSIST_K = 1.6;                   // 1/s: lite assist turns the nose towards the road ahead
const DESK_ASSIST_K = 1.2;              // 1/s: the desk's lighter hand
const ASSIST_STEER = 0.62;              // share of the steering authority a held touch button gives
const DESK_STEER = 0.55;                // ...and a held key: full lock at speed threw the kart across the road
const GOV_A = 34;                       // assist governor: cornering budget...
const GOV_BRAKE = 30;                   // ...and braking
export const KART_HALF_W = 1.0;
export const KART_R = 1.15;             // kart-kart contact radius
const RAIL_T = 0.25;
const CUT_AHEAD = 0.55;                 // the assist looks this much further along on a shortcut's lane
const RAIL_LOSS = 0.3;                  // fraction of speed lost per unit of sin(impact angle)
const RAIL_KEEP = 0.8;                  // a rail never keeps less than this share
const SCRAPE = 2.5;                     // units/s² lost while rubbing a rail
export const G = 34;                    // toy-scale gravity
const MAX_CLIMB = 10;                   // units/s: the most the deck can throw a kart up (a boost over the bridge)
const MAX_HEIGHT = 3.4;                 // over the deck: nothing throws a kart much higher than this
const STUCK_S = 2;
const WRONG_WAY = 1.9;

// drift
const DRIFT_STEER = 0.8;                // |steer| needed to start a drift...
const DRIFT_ARM_S = 0.28;               // ...held this long in a bend that goes that way...
const DRIFT_ARM_STRAIGHT_S = 0.8;       // ...or this long anywhere else (a long press on a straight is no drift)...
const DRIFT_BEND = 0.018;               // curvature that counts as a bend
const DRIFT_MIN_V = 11;                 // ...at least this fast
export const DRIFT_L1_S = 0.75;         // held this long: gold sparks, a mini-boost on release
export const DRIFT_L2_S = 1.6;          // and this long: pink sparks, a longer one
export const MINI_BOOST_S = [0, 0.55, 0.95] as const;
const DRIFT_ARC = 0.85;                 // share of the full lock a drift turns at (keys, pad, rivals)
const DRIFT_ARC_DESK = 0.5;             // ...by the player's own hand on the desk
const DRIFT_ARC_ASSIST = 0.3;           // ...and with the lite assist, which also follows the road
const HOP_V = 3.2;
const PAD_BOOST_S = 0.9;

// the start boost: a press this near the green (s) is a perfect start, or a good one; earlier ones are free
const START = { perfect: 0.28, good: 0.7, lite: 1.5, late: 0.7 } as const;
export const START_BOOST_S = [0, 0.6, 1.15] as const;
// the air trick
const TRICK_ARM_S = 0.1;                // off the deck this long before a trick starts (a real jump, not a bump)
const TRICK_EARLY_S = 0.3;              // a press this long before taking off still counts
const TRICK_KICK = 4.5;                 // units/s: a trick floats the kart a little, so there is time to finish it
const TRICK_AUTO = 0.6;                 // lite: this share of the jumps does a trick with no press at all
const TRICK_AI = 0.55;                  // ...and of the rivals' jumps
export const TRICK_BOOST_S = 0.8;
// the slipstream
export const DRAFT = { near: 2.4, far: 12, lat: 1.5, latLite: 2.1, time: 1, timeLite: 0.8, minV: 11, boost: 0.8, cool: 6, coolAi: 10 } as const;

// rivals: the pack round the player (metres along the road, positive: ahead of the player)
const PACK = {
  /** The middle of the pack: with a player who never steers, and with one who does. */
  idle: 17, active: { lite: 4, top: -1 },
  /** On the last stretch the middle slides back this far for a player who steers: the finish is there to be won. */
  last: { lite: 2.5, top: 9 }, lastM: 200,
  /** How far each rival's wish swings about it, and how long a swing takes (s): never in step. */
  swing: 11, period: [13, 17, 22, 15, 19, 25, 11.5],
  /** This far from its wish a rival is at its slowest (ahead) or fastest (behind). */
  reach: 16, slow: 0.36, fast: 0.32,
} as const;
const CORNER = 35;                      // the rivals' cornering budget, before the pack's push
const EFFORT_UP_S = 1.6;                // steering for about this long and the player counts as driving
const EFFORT_RAIL_S = 1.2;              // rubbing along a rail is not driving either
const EFFORT_DOWN_S = 9;                // hands off for about this long and no longer
export const DEFAULT_SKILLS: readonly number[] = [0.965, 0.94, 0.915, 0.955, 0.93, 0.945, 0.925];
/** How often a rival takes the shortcut, where there is one. */
const CUT_AI = 0.3;
const AI_ITEM_HOLD_S = 1.1;
const AI_ITEM_COOL_S = 4;
/** The rivals leave the player alone for this long after a hit (no pile-ons). */
const MERCY_S = 9;
/** Between two mice, whoever sends them (s). */
const MOUSE_GAP_S = 9;
/** After a spin: nothing can hit the kart for this long, and it gets a push to be back at pace at once. */
export const SAFE_S = 2.5;
const RECOVER_S = 0.55;

/** The grid behind the line: four rows of two, a little staggered. Slot 0 is pole. */
export const GRID: ReadonlyArray<{ s: number; lat: number }> = Array.from({ length: KARTS }, (_, i) => ({
  s: -4.5 - Math.floor(i / 2) * 5 - (i % 2) * 1.2, lat: i % 2 === 0 ? 2.3 : -2.3,
}));
/** The player starts at the back: the whole field is there to be overtaken. */
export const PLAYER_SLOT = KARTS - 1;

export type Phase = 'countdown' | 'running' | 'finished';
export interface KartInput { steer: number; throttle: number; brake: number }

export interface Kart {
  x: number; y: number; z: number;
  heading: number;
  speed: number;
  vy: number;
  air: boolean;
  steer: number;        // the steering actually applied, -1..1 (the wheels and the driver's arms)
  slip: number;         // visual: how far the body is turned out of its path in a drift (rad)
  yawRate: number;
  trackS: number;
  lateral: number;
  progress: number;     // metres along the road since the line (negative on the grid)
  lap: number;
  finished: boolean;
  finishT: number;
  place: number;
  drifting: boolean;
  driftDir: number;     // -1, 0, 1
  driftT: number;       // how long the current drift has been held
  driftLevel: 0 | 1 | 2;
  boostT: number;       // a push (pad, mini-boost, turbo) for this long
  spinT: number;        // spinning after a hit, this long left
  safeT: number;        // just hit: nothing can hit it again, this long left
  shieldT: number;      // a bubble round it, this long left
  floatT: number;       // hanging from its balloons, this long left
  trick: number;        // a trick in the air: how far through it is (0 none, up to 1)
  trickKind: 0 | 1 | 2; // a spin, a barrel roll, a back flip
  draftT: number;       // in another kart's slipstream for this long
  revT: number;         // on the grid: just revved (a press), this long left
  item: ItemKind | null;
  rollT: number;        // the box is still shuffling: the item is in hand when this reaches 0
  scraping: boolean;
  throttle: number;
  wrongWay: boolean;
}

export interface KartState {
  phase: Phase;
  t: number;
  lights: 0 | 1 | 2 | 3 | 4;
  karts: Kart[];
  order: number[];
  playerPlace: number;
  allFinished: boolean;
  lapTimes: number[];
  /** Each gift box: seconds until it is back (0 = there). */
  boxes: number[];
  balls: Ball[];
  puddles: Puddle[];
  mice: Mouse[];
  jacks: Jack[];
  /** What is heading for the player (null: nothing), how near (0..1), from behind (1) or ahead (-1), and on which side (-1..1, left positive). */
  threat: { kind: 'ball' | 'mouse' | null; near: number; from: 1 | -1; side: number };
}

export type SpinCause = 'ball' | 'soap' | 'mouse';
export type KartEvent =
  | { type: 'light'; n: 1 | 2 | 3 } | { type: 'go' }
  | { type: 'lap'; car: number; lap: number }
  | { type: 'finish'; car: number; place: number }
  | { type: 'place'; place: number }
  | { type: 'rail'; car: number; power: number; x: number; z: number }
  | { type: 'bump'; car: number; other: number }
  | { type: 'hop'; car: number }
  | { type: 'land'; car: number; power: number }
  | { type: 'miniboost'; car: number; level: 1 | 2 }
  | { type: 'pad'; car: number }
  | { type: 'box'; car: number; box: number }
  | { type: 'item'; car: number; item: ItemKind }
  | { type: 'use'; car: number; item: ItemKind }
  | { type: 'spin'; car: number; by: SpinCause }
  | { type: 'popup'; car: number }
  | { type: 'start'; car: number; level: 1 | 2 }
  | { type: 'trick'; car: number; kind: 0 | 1 | 2 }
  | { type: 'trickland'; car: number }
  | { type: 'slipstream'; car: number }
  | { type: 'lead'; car: number }
  | { type: 'fizzle'; x: number; y: number; z: number }
  | { type: 'pop'; car: number }
  | { type: 'reset'; car: number };

export interface SimOptions {
  /** Lite tier/touch: the player's kart accelerates by itself and its nose is helped round. */
  assist: boolean;
  skills?: readonly number[];
  seed?: number;
  /** Turns the elastic off (tests). */
  noBand?: boolean;
  /** The rivals never use items (tests). */
  noAiItems?: boolean;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const finite = (v: number, d = 0): number => (Number.isFinite(v) ? v : d);

/** Stars for a finishing place among eight: 1st = 3, 2nd and 3rd = 2, else 1. */
export function starsForPlace(place: number): 1 | 2 | 3 {
  return place === 1 ? 3 : place === 2 || place === 3 ? 2 : 1;
}

interface Brain { style: PilotStyle; itemHeld: number; itemCool: number; phase: number; lap: number; corner: number }

const zeros = (): number[] => new Array<number>(KARTS).fill(0);

export class KartSim {
  readonly state: KartState;
  private readonly input: KartInput = { steer: 0, throttle: 0, brake: 0 };
  private readonly steerNow = zeros();
  private readonly holdT = zeros();
  private readonly stuckT = zeros();
  private readonly wrongT = zeros();
  private readonly airT = zeros();
  private readonly padCool = zeros();
  private readonly railCool = zeros();
  private readonly boxCool = zeros();
  private readonly draftCool = zeros();
  /** In the air from a drift's little hop (no trick there). */
  private readonly hopping: boolean[] = zeros().map(() => false);
  /** This jump's trick was decided (one try a jump). */
  private readonly trickTried: boolean[] = zeros().map(() => false);
  private readonly trickRate = zeros();
  private pressAt = -9;           // when the player last pressed anything (sim time)
  private startBest = 0;          // the best start boost earned so far...
  private startPaid = 0;          // ...and the one already given
  private leader = -1;
  private leadCool = 5;
  private mouseCool = 0;
  private readonly brains: Brain[];
  private readonly skills: readonly number[];
  private readonly random: () => number;
  private acc = 0;
  private lastPlace = 0;
  private lapStart = 0;
  private finishedCount = 0;
  private wantItem = false;
  /** 0..1: how much the player has been steering lately (the pack waits for one who does). */
  private effort = 0;
  private mercyT = 0;
  private readonly aiIn: KartInput = { steer: 0, throttle: 0, brake: 0 };

  constructor(private readonly opts: SimOptions) {
    this.skills = opts.skills ?? DEFAULT_SKILLS;
    this.random = rng(opts.seed ?? 7);
    const karts: Kart[] = [];
    const rivalSlots = GRID.map((_, i) => i).filter((i) => i !== PLAYER_SLOT);
    // the family and the toys mixed along the grid
    const mixed = [0, 3, 4, 1, 2, 5, 6];
    for (let i = 0; i < KARTS; i++) {
      const slot = GRID[i === 0 ? PLAYER_SLOT : rivalSlots[mixed.indexOf(i - 1)]!]!;
      const p = offsetPoint(slot.s, slot.lat);
      const y = surfaceY(slot.s, slot.lat);
      karts.push({
        x: p.x, y, z: p.z, heading: headingAt(slot.s), speed: 0, vy: 0, air: false, steer: 0, slip: 0, yawRate: 0,
        trackS: wrapS(slot.s), lateral: slot.lat, progress: slot.s, lap: 0, finished: false, finishT: 0, place: 0,
        drifting: false, driftDir: 0, driftT: 0, driftLevel: 0, boostT: 0, spinT: 0, safeT: 0, shieldT: 0, floatT: 0, trick: 0, trickKind: 0, draftT: 0, revT: 0, item: null, rollT: 0,
        scraping: false, throttle: 0, wrongWay: false,
      });
    }
    this.brains = Array.from({ length: KARTS - 1 }, (_, n) => n + 1).map((i) => ({
      style: { corner: CORNER, bias: [1.4, -1.4, 0.3, -2.2, 2.2, -0.7, 0.9][i - 1]!, drift: true },
      itemHeld: 0, itemCool: 2 + i, phase: this.random() * Math.PI * 2, lap: 0, corner: CORNER,
    }));
    if (hasCut()) for (const b of this.brains) b.style.cut = this.random() < CUT_AI;
    this.state = {
      phase: 'countdown', t: 0, lights: 0, karts, order: karts.map((_, i) => i), playerPlace: KARTS, allFinished: false, lapTimes: [],
      boxes: BOX_ROWS.map(() => 0),
      balls: Array.from({ length: 8 }, newBall),
      puddles: Array.from({ length: 10 }, newPuddle),
      mice: Array.from({ length: 2 }, newMouse),
      jacks: Array.from({ length: 8 }, newJack),
      threat: { kind: null, near: 0, from: 1, side: 0 },
    };
    this.rank();
    this.lastPlace = this.state.playerPlace;
  }

  get player(): Kart { return this.state.karts[0]!; }

  /** The player's controls; anything out of range is clamped, NaN is 0. */
  setInput(input: Partial<KartInput>): void {
    const i = this.input;
    if (input.steer !== undefined) i.steer = clamp(finite(input.steer), -1, 1);
    if (input.throttle !== undefined) i.throttle = clamp(finite(input.throttle), 0, 1);
    if (input.brake !== undefined) i.brake = clamp(finite(input.brake), 0, 1);
  }

  /** The item button: uses the item in hand at the next step (nothing in hand: nothing happens). */
  useItem(): void {
    this.wantItem = true;
  }

  /**
   * The player pressed something (any steering button, the item button, a key): near the green it is a
   * start boost, in the air a trick. Pressing at any other time costs nothing.
   */
  press(): void {
    const s = this.state, k = this.player;
    this.pressAt = s.t;
    if (s.phase === 'countdown') k.revT = 0.35;
    const off = s.t - COUNTDOWN_S;
    if (off > START.late || k.finished) return;
    const level = Math.abs(off) <= START.perfect ? 2 : Math.abs(off) <= (this.opts.assist ? START.lite : START.good) ? 1 : 0;
    this.startBest = Math.max(this.startBest, level);
  }

  /** Advances by dt seconds in fixed steps; returns what happened. */
  step(dt: number): KartEvent[] {
    const h = Number.isFinite(dt) && dt > 0 ? Math.min(dt, MAX_DT_S) : 0;
    const events: KartEvent[] = [];
    this.acc += h;
    while (this.acc >= FIXED_DT - 1e-9) {
      this.acc -= FIXED_DT;
      this.tick(FIXED_DT, events);
    }
    return events;
  }

  private tick(h: number, events: KartEvent[]): void {
    const s = this.state;
    s.t += h;
    if (s.phase === 'countdown') {
      const on = Math.min(3, Math.floor(s.t) + 1) as 1 | 2 | 3;
      for (let n = s.lights + 1; n <= on; n++) events.push({ type: 'light', n: n as 1 | 2 | 3 });
      s.lights = on;
      for (const k of s.karts) k.revT = Math.max(0, k.revT - h);
      if (s.t < COUNTDOWN_S) return;
      s.phase = 'running';
      s.lights = 4;
      events.push({ type: 'go' });
      // on lite a child still holding a button at the green gets the small one too
      if (this.opts.assist && Math.abs(this.input.steer) > 0.3) this.startBest = Math.max(this.startBest, 1);
      // two or three of the rivals get away well
      if (!this.opts.noAiItems) for (let i = 1; i < KARTS; i++) if (this.random() < 0.35) this.startBoost(i, 1, events);
    }
    const raceT = s.t - COUNTDOWN_S;
    if (this.startBest > this.startPaid) {
      // (a press just after the green can still turn a good start into a perfect one)
      this.startPaid = this.startBest;
      this.startBoost(0, this.startBest as 1 | 2, events);
    }
    for (let i = 0; i < KARTS; i++) {
      const k = s.karts[i]!;
      let inp: KartInput;
      let assist = false;
      if (i === 0 && !k.finished) {
        inp = this.input;
        assist = this.opts.assist;
      } else {
        // rivals, and the player's kart once home: the autopilot (with the elastic on the rivals)
        if (i > 0) this.newLine(i, k);
        inp = autopilot(k, raceT, i === 0 ? { corner: 26, drift: false } : this.brains[i - 1]!.style, this.aiIn, this.dodge(i, k));
      }
      this.drive(i, k, inp, assist, h, events);
    }
    if (s.phase === 'running') {
      const on = Math.abs(this.input.steer) > 0.15, rub = this.player.scraping;
      this.effort += ((on && !rub ? 1 : 0) - this.effort) * h / (rub ? EFFORT_RAIL_S : on ? EFFORT_UP_S : EFFORT_DOWN_S);
      this.mercyT = Math.max(0, this.mercyT - h);
    }
    this.slipstreams(h, events);
    this.items(h, events);
    this.watch();
    this.collide(events);
    for (let i = 0; i < KARTS; i++) this.checkLine(i, events);
    this.rank();
    this.leadCool = Math.max(0, this.leadCool - h);
    if (s.order[0] !== this.leader) {
      if (this.leadCool === 0 && !s.karts[s.order[0]!]!.finished) { events.push({ type: 'lead', car: s.order[0]! }); this.leadCool = 2.5; }
      this.leader = s.order[0]!;
    }
    if (!this.player.finished && raceT > MAX_RACE_S) this.finishKart(0, events);
    if (!this.player.finished && s.playerPlace !== this.lastPlace) {
      this.lastPlace = s.playerPlace;
      events.push({ type: 'place', place: s.playerPlace });
    }
  }

  // ---- the three small skills -----------------------------------------------------------------

  private startBoost(i: number, level: 1 | 2, events: KartEvent[]): void {
    const k = this.state.karts[i]!;
    k.boostT = Math.max(k.boostT, START_BOOST_S[level]);
    k.speed = Math.max(k.speed, 3 * level);
    events.push({ type: 'start', car: i, level });
  }

  /** In the air off a ramp (or thrown up by a jack-in-the-box): a trick, once a jump. */
  private tryTrick(i: number, k: Kart, h: number, events: KartEvent[]): void {
    if (k.trick > 0) { k.trick = Math.min(1, k.trick + this.trickRate[i]! * h); return; }
    if (this.hopping[i] || k.floatT > 0 || k.spinT > 0 || k.finished || this.airT[i]! < TRICK_ARM_S) return;
    let go = false;
    if (i === 0) {
      go = this.state.t - this.pressAt < this.airT[0]! + TRICK_EARLY_S || (this.opts.assist && Math.abs(this.input.steer) > 0.3);
    }
    if (!go && !this.trickTried[i]) {
      this.trickTried[i] = true;
      if (i > 0) go = !this.opts.noAiItems && this.random() < TRICK_AI;
      else if (this.opts.assist) go = this.random() < TRICK_AUTO;
    }
    if (!go) return;
    k.vy = Math.max(k.vy, TRICK_KICK);
    // the flourish lasts as long as the flight will
    let t = 0;
    const slope = surfaceY(k.trackS + 0.5, k.lateral) - surfaceY(k.trackS - 0.5, k.lateral);
    for (let y = k.y, v = k.vy; t < 0.95 && y > surfaceY(k.trackS, k.lateral) + slope * k.speed * t - 0.01; t += 0.05) { v -= G * 0.05; y += v * 0.05; }
    this.trickRate[i] = 1 / clamp(t - 0.04, 0.35, 0.9);
    k.trick = 1e-3;
    k.trickKind = Math.min(2, Math.floor(this.random() * 3)) as 0 | 1 | 2;
    events.push({ type: 'trick', car: i, kind: k.trickKind });
  }

  /** Close behind another kart for about a second: its slipstream gives a push. */
  private slipstreams(h: number, events: KartEvent[]): void {
    const ks = this.state.karts;
    if (this.state.phase === 'countdown') return;
    for (let i = 0; i < KARTS; i++) {
      const k = ks[i]!;
      this.draftCool[i] = Math.max(0, this.draftCool[i]! - h);
      const easy = i === 0 && this.opts.assist;
      let inIt = false;
      if (!k.finished && !k.air && k.spinT <= 0 && k.speed > DRAFT.minV && this.draftCool[i] === 0) {
        for (let j = 0; j < KARTS && !inIt; j++) {
          if (j === i) continue;
          const o = ks[j]!, ds = deltaS(k.trackS, o.trackS);
          inIt = ds > DRAFT.near && ds < DRAFT.far && o.speed > DRAFT.minV * 0.8 && Math.abs(o.lateral - k.lateral) < (easy ? DRAFT.latLite : DRAFT.lat);
        }
      }
      // it fades quicker than it builds, but a wobble out of line does not lose it
      k.draftT = inIt ? k.draftT + h : Math.max(0, k.draftT - 2 * h);
      if (k.draftT >= (easy ? DRAFT.timeLite : DRAFT.time)) {
        k.draftT = 0;
        this.draftCool[i] = i === 0 ? DRAFT.cool : DRAFT.coolAi;
        k.boostT = Math.max(k.boostT, DRAFT.boost);
        events.push({ type: 'slipstream', car: i });
      }
    }
  }

  // ---- driving --------------------------------------------------------------------------------

  /** A rival steps aside round a kart close ahead in its line (the player most of all, on lite). */
  private dodge(i: number, k: Kart): number {
    let best = Infinity, out = 0;
    for (let j = 0; j < KARTS; j++) {
      if (j === i) continue;
      const o = this.state.karts[j]!;
      const ds = deltaS(k.trackS, o.trackS);
      const dl = k.lateral - o.lateral;
      if (ds > -1.5 && ds < 9 && Math.abs(dl) < 2.4 && ds < best) {
        best = ds;
        out = (dl !== 0 ? Math.sign(dl) : (i % 2 ? 1 : -1)) * 2.6;
      }
    }
    // on lite, a rival just ahead of the player leaves the player's line open
    const me = this.player;
    if (this.opts.assist && !me.finished) {
      const ds = deltaS(me.trackS, k.trackS);
      if (ds > 0 && ds < 7 && Math.abs(k.lateral - me.lateral) < 2.6) out = (k.lateral >= me.lateral ? 1 : -1) * 3;
    }
    return out;
  }

  /** Every lap a rival tries another line and another corner speed: they pass each other in new places. */
  private newLine(i: number, k: Kart): void {
    const b = this.brains[i - 1]!;
    if (k.lap === b.lap || k.finished) return;
    b.lap = k.lap;
    b.style.bias = (this.random() * 2 - 1) * 2.2;
    b.corner = CORNER - 2 + this.random() * 5;
    // (not on a small child's last lap: the finish is theirs to win)
    if (hasCut()) b.style.cut = this.random() < CUT_AI && !(this.opts.assist && k.lap === LAPS - 1);
  }

  /** How hard rival i pushes, 1 being flat out: below 1 when it is further ahead than it wants to be, above when behind. */
  private pack(i: number, k: Kart): number {
    const me = this.player;
    if (this.opts.noBand || me.finished) return 1;
    const t = this.state.t - COUNTDOWN_S;
    const active = Math.min(1, this.effort * 1.6);
    const last = clamp((me.progress - (LAPS * LENGTH - PACK.lastM)) / PACK.lastM * 2, 0, 1);
    const tier = this.opts.assist ? 'lite' : 'top';
    const mid = PACK.idle + (PACK.active[tier] - PACK.idle - PACK.last[tier] * last - EASE[tier]) * active;
    const wish = mid + PACK.swing * (1 - 0.5 * last * active) * Math.sin((t * 2 * Math.PI) / PACK.period[i - 1]! + this.brains[i - 1]!.phase);
    const off = clamp((k.progress - me.progress - wish) / PACK.reach, -1, 1);
    return off > 0 ? 1 - PACK.slow * off : 1 - PACK.fast * off;
  }

  private vmaxOf(i: number, k: Kart): number {
    if (k.finished) return VTOP * 0.55;
    if (i === 0) return VTOP;
    const push = this.pack(i, k), b = this.brains[i - 1]!;
    b.style.corner = b.corner * push * push;   // the bends too, or a rival could never catch up in them
    return VTOP * (this.skills[(i - 1) % this.skills.length] ?? 0.9) * push;
  }

  private drive(i: number, k: Kart, inp: KartInput, assist: boolean, h: number, events: KartEvent[]): void {
    const running = this.state.phase !== 'countdown';
    const spinning = k.spinT > 0;
    const want = spinning || !running ? 0 : inp.steer;
    const desk = i === 0 && !assist && !k.finished;
    const now = this.steerNow[i]!;
    const rate = !desk ? STEER_RATE : want * now < 0 || Math.abs(want) < Math.abs(now) ? DESK_BACK_RATE : DESK_STEER_RATE;
    this.steerNow[i]! += clamp(want - this.steerNow[i]!, -rate * h, rate * h);
    const u = this.steerNow[i]!;
    k.steer = u;
    const v = k.speed;
    const vmax = this.vmaxOf(i, k);

    // pedals: the assist drives them itself, easing off before tight bends
    let throttle = inp.throttle, brake = inp.brake;
    if (assist) {
      const vSafe = safeSpeed(k.trackS, GOV_A, GOV_BRAKE, VTOP + BOOST_V, 6 + (v * v) / (2 * GOV_BRAKE));
      throttle = v < vSafe ? 1 : 0;
      brake = v > vSafe + 2 ? clamp((v - vSafe - 2) / 6, 0, 0.6) : 0;
    }
    if (!running || spinning) { throttle = 0; brake = running ? 0 : 1; }
    k.throttle = throttle;

    // speed
    k.boostT = Math.max(0, k.boostT - h);
    k.revT = Math.max(0, k.revT - h);
    const boosting = k.boostT > 0;
    const top = boosting ? vmax + BOOST_V : k.floatT > 0 ? vmax + BALLOON.extra : vmax;
    let a = throttle * ACCEL * (1 - (v / Math.max(1, top)) ** 2) - brake * BRAKE - (throttle < 0.05 ? COAST : 0);
    if (boosting) a = Math.max(a, BOOST_ACC * clamp(1 - v / (vmax + BOOST_V), 0, 1));
    if (v > top && !boosting) a = Math.min(a, -6);   // back down after a boost, gently
    k.speed = Math.max(0, v + a * h);
    if (spinning) {
      k.spinT = Math.max(0, k.spinT - h);
      k.speed = Math.max(0, k.speed - 10 * h);
      if (k.spinT === 0) k.boostT = Math.max(k.boostT, RECOVER_S);   // and off again at once
    }

    // drift: a hard steer held through a bend, at speed, on the ground
    this.driftStep(i, k, u, h, events);

    // the nose
    const yawCap = k.speed / steerRadius(k.speed);
    // with the assist (touch buttons are all or nothing) a held button turns more gently
    let yaw = u * yawCap * (assist ? ASSIST_STEER : desk ? DESK_STEER : 1);
    // a drift carves its own arc the way it started; the stick (or holding on) only tightens it a little
    if (k.drifting) yaw = k.driftDir * yawCap * (assist ? DRIFT_ARC_ASSIST : desk ? DRIFT_ARC_DESK : DRIFT_ARC) * (0.75 + 0.25 * Math.abs(u));
    // a light hand on the wheel for keyboard and pad too (the lite assist is much firmer)
    if (running && (assist || desk)) {
      let ahead = k.trackS + 3 + k.speed * 0.35;
      // on a shortcut's lane the road goes by faster than the kart (it is the inside of the bend)
      if (inCut(k.trackS, k.lateral)) ahead += (3 + k.speed * 0.35) * CUT_AHEAD;
      const err = wrapAngle(headingAt(ahead) - k.heading);
      const lat = k.lateral, hw = edgeAt(k.trackS, lat) - KART_HALF_W;
      // towards the road ahead, and away from a rail it is drifting onto
      const kk = assist ? ASSIST_K : DESK_ASSIST_K * Math.min(1, k.speed / 5);   // (never turning on the spot)
      const give = k.drifting ? (assist ? 1 : 0.5) : 1 - (assist ? 0.35 : 0.6) * Math.abs(u);
      yaw += (kk * err - 0.08 * clamp((Math.abs(lat) - hw + 1.5), 0, 2) * Math.sign(lat)) * give;
    }
    k.yawRate = yaw;
    k.heading = wrapAngle(k.heading + yaw * h);
    const slipWant = k.drifting ? k.driftDir * 0.42 : 0;
    k.slip += (slipWant - k.slip) * clamp(h * 8, 0, 1);

    // move along the nose; find the kart on the road
    k.x += Math.sin(k.heading) * k.speed * h;
    k.z += Math.cos(k.heading) * k.speed * h;
    const near = nearest(k.x, k.z, k.trackS, 16);
    k.progress += deltaS(k.trackS, near.s);
    k.trackS = near.s;
    k.lateral = near.lateral;

    this.rails(i, k, h, events);
    this.height(i, k, h, events);
    this.pads(i, k, h, events);
    this.unstick(i, k, h, events);
  }

  private driftStep(i: number, k: Kart, u: number, h: number, events: KartEvent[]): void {
    const hard = Math.abs(u) >= DRIFT_STEER;
    if (!k.drifting) {
      this.holdT[i] = hard && k.speed > DRIFT_MIN_V && !k.air && k.spinT <= 0 ? this.holdT[i]! + h : 0;
      const bend = curvatureAt(k.trackS + 4) * Math.sign(u) > DRIFT_BEND;
      if (this.holdT[i]! >= (bend ? DRIFT_ARM_S : DRIFT_ARM_STRAIGHT_S)) {
        k.drifting = true;
        k.driftDir = Math.sign(u);
        k.driftT = 0;
        k.driftLevel = 0;
        k.vy = Math.max(k.vy, HOP_V);
        k.air = true;
        this.hopping[i] = true;
        events.push({ type: 'hop', car: i });
      }
      return;
    }
    const held = Math.abs(u) >= 0.45 && Math.sign(u) === k.driftDir;
    if (held && k.speed > DRIFT_MIN_V * 0.7 && k.spinT <= 0) {
      k.driftT += h;
      k.driftLevel = k.driftT >= DRIFT_L2_S ? 2 : k.driftT >= DRIFT_L1_S ? 1 : 0;
      return;
    }
    // let go: a hot drift pays out
    const level = k.spinT > 0 ? 0 : k.driftLevel;
    k.drifting = false;
    k.driftDir = 0;
    k.driftT = 0;
    k.driftLevel = 0;
    this.holdT[i] = 0;
    if (level > 0) {
      k.boostT = Math.max(k.boostT, MINI_BOOST_S[level]);
      events.push({ type: 'miniboost', car: i, level: level as 1 | 2 });
    }
  }

  private endDrift(i: number, k: Kart): void {
    k.drifting = false;
    k.driftDir = 0;
    k.driftT = 0;
    k.driftLevel = 0;
    this.holdT[i] = 0;
  }

  /** The low rails on both edges, and the ball's island in the split. */
  private rails(i: number, k: Kart, h: number, events: KartEvent[]): void {
    k.scraping = false;
    this.railCool[i] = Math.max(0, this.railCool[i]! - h);
    const wall = edgeAt(k.trackS, k.lateral) - KART_HALF_W - RAIL_T;
    const isl = islandAt(k.trackS), mid = islandMid(k.trackS);
    let side = 0, to = 0;
    if (Math.abs(k.lateral) > wall) { side = Math.sign(k.lateral); to = side * wall; }
    else if (isl > 0 && Math.abs(k.lateral - mid) < isl + KART_HALF_W) {
      // pushed out to the nearer branch; "side" is the direction the island pushes towards
      const out = k.lateral - mid >= 0 ? 1 : -1;
      side = -out;
      to = mid + out * (isl + KART_HALF_W);
    }
    if (side === 0) return;
    const along = headingAt(k.trackS);
    const rel = wrapAngle(k.heading - along);
    const into = side * rel > 0;   // a positive rel heads left: into a left rail
    const p = offsetPoint(k.trackS, to);
    k.x = p.x;
    k.z = p.z;
    k.lateral = to;
    k.scraping = true;
    let power = 0.05;
    if (into) {
      power = Math.abs(Math.sin(rel));
      k.speed *= Math.max(RAIL_KEEP, 1 - RAIL_LOSS * power);
      k.heading = wrapAngle(along + rel * 0.25);
      if (k.drifting && power > 0.5) this.endDrift(i, k);
    }
    k.speed = Math.max(0, k.speed - SCRAPE * h);
    if (this.railCool[i] === 0 || power > 0.2) {
      const n = leftAt(k.trackS);
      events.push({ type: 'rail', car: i, power, x: k.x + n.x * side * KART_HALF_W, z: k.z + n.z * side * KART_HALF_W });
      this.railCool[i] = 0.3;
    }
  }

  /** Riding the deck, or flying off the bridge's hump. */
  private height(i: number, k: Kart, h: number, events: KartEvent[]): void {
    const ground = surfaceY(k.trackS, k.lateral);
    // how fast the deck itself climbs under the kart, from its slope (never from the last step's height: a
    // shove sideways up the bank is no ramp)
    const slope = surfaceY(k.trackS + 0.5, k.lateral) - surfaceY(k.trackS - 0.5, k.lateral);
    const groundVy = clamp(slope * k.speed * Math.cos(wrapAngle(k.heading - headingAt(k.trackS))), -MAX_CLIMB, MAX_CLIMB);
    if (k.floatT > 0) {
      // hanging from the balloons: up over everybody, bobbing a little
      k.floatT = Math.max(0, k.floatT - h);
      const want = ground + BALLOON.lift + 0.15 * Math.sin(k.floatT * 6);
      k.vy = clamp((want - k.y) * 6, -BALLOON.rise, BALLOON.rise);
      k.y = Math.max(ground, k.y + k.vy * h);
      k.air = true;
      this.hopping[i] = false;
      this.trickTried[i] = false;
      this.airT[i] = 0;
      return;
    }
    if (!k.air) {
      // on the deck: it leaves it when the deck drops away faster than gravity can follow
      if (groundVy < k.vy - G * h) {
        k.air = true;
      } else {
        k.y = ground;
        k.vy = groundVy;
        return;
      }
    }
    if (k.y - ground > MAX_HEIGHT) k.vy = Math.min(k.vy, 0);
    k.vy -= G * h;
    k.y += k.vy * h;
    this.airT[i]! += h;
    this.tryTrick(i, k, h, events);
    if (k.y <= ground) {
      const power = clamp((groundVy - k.vy) / 12, 0, 1);
      k.y = ground;
      k.vy = groundVy;
      k.air = false;
      if (this.airT[i]! > 0.3) events.push({ type: 'land', car: i, power });
      if (k.trick > 0) {
        k.trick = 0;
        k.boostT = Math.max(k.boostT, TRICK_BOOST_S);
        events.push({ type: 'trickland', car: i });
      }
      this.airT[i] = 0;
      this.hopping[i] = false;
      this.trickTried[i] = false;
    }
  }

  private pads(i: number, k: Kart, h: number, events: KartEvent[]): void {
    this.padCool[i] = Math.max(0, this.padCool[i]! - h);
    if (k.air || this.padCool[i]! > 0) return;
    for (const p of PADS) {
      const d = deltaS(p.s, k.trackS);
      if (d >= 0 && d <= p.length && Math.abs(k.lateral - p.lateral) < p.half + 0.4) {
        k.boostT = Math.max(k.boostT, PAD_BOOST_S);
        this.padCool[i] = 0.6;
        events.push({ type: 'pad', car: i });
        return;
      }
    }
  }

  /** Two seconds stopped or facing backwards and the kart is put back on the road, facing forward. */
  private unstick(i: number, k: Kart, h: number, events: KartEvent[]): void {
    if (this.state.phase !== 'running' || k.finished) { k.wrongWay = false; return; }
    const dev = Math.abs(wrapAngle(k.heading - headingAt(k.trackS)));
    this.wrongT[i] = dev > WRONG_WAY ? this.wrongT[i]! + h : 0;
    // a player on the desk who is not on the throttle is not stuck
    const resting = i === 0 && !this.opts.assist && this.input.throttle < 0.1;
    this.stuckT[i] = k.speed < 1.5 && k.spinT <= 0 && !resting ? this.stuckT[i]! + h : 0;
    k.wrongWay = this.wrongT[i]! > 0.5;
    if (this.wrongT[i]! > STUCK_S || this.stuckT[i]! > STUCK_S) {
      const isl = islandAt(k.trackS), mid = islandMid(k.trackS);
      let lat = clamp(k.lateral, -edgeAt(k.trackS, -1) + 2, edgeAt(k.trackS, 1) - 2);
      if (isl > 0 && Math.abs(lat - mid) < isl + 1.6) lat = mid + (lat - mid >= 0 ? 1 : -1) * (isl + 1.6);
      const p = offsetPoint(k.trackS, lat);
      k.x = p.x; k.z = p.z; k.lateral = lat;
      k.heading = headingAt(k.trackS);
      k.speed = Math.max(k.speed, 8);
      k.wrongWay = false;
      this.endDrift(i, k);
      this.wrongT[i] = this.stuckT[i] = 0;
      events.push({ type: 'reset', car: i });
    }
  }

  // ---- items ----------------------------------------------------------------------------------

  private items(h: number, events: KartEvent[]): void {
    const st = this.state;
    if (st.phase === 'countdown') return;
    for (let b = 0; b < st.boxes.length; b++) st.boxes[b] = Math.max(0, st.boxes[b]! - h);
    for (let i = 0; i < KARTS; i++) {
      const k = st.karts[i]!;
      k.shieldT = Math.max(0, k.shieldT - h);
      k.safeT = Math.max(0, k.safeT - h);
      if (k.rollT > 0) k.rollT = Math.max(0, k.rollT - h);
      // gift boxes: drive through one (one of a row, not the two the kart is wide enough to touch; and a
      // rival with an item in hand leaves them: whoever comes last still finds a box there)
      this.boxCool[i] = Math.max(0, this.boxCool[i]! - h);
      if (!k.finished && this.boxCool[i] === 0 && (i === 0 || k.item === null)) {
        for (let b = 0; b < BOX_ROWS.length; b++) {
          if (st.boxes[b]! > 0) continue;
          const spot = BOX_ROWS[b]!;
          if (Math.abs(deltaS(spot.s, k.trackS)) < 1.4 && Math.abs(spot.lateral - k.lateral) < 1.5 && k.y < surfaceY(k.trackS, k.lateral) + 2.5) {
            st.boxes[b] = BOX_RESPAWN_S;
            this.boxCool[i] = BOX_COOL_S;
            events.push({ type: 'box', car: i, box: b });
            if (k.item === null) {
              const place = st.order.indexOf(i) + 1;
              k.item = rollItem(place, this.random());
              if (k.item === 'mouse' && this.mouseCool > 0) k.item = 'turbo';   // one mouse at a time
              k.rollT = ROLL_S;
              events.push({ type: 'item', car: i, item: k.item });
            }
            break;
          }
        }
      }
      // using one
      if (i === 0) {
        if (this.wantItem && !k.finished) this.use(0, events);
        this.wantItem = false;
      } else if (!this.opts.noAiItems) {
        this.aiItems(i, k, h, events);
      }
    }
    this.mouseCool = Math.max(0, this.mouseCool - h);
    this.moveBalls(h, events);
    this.moveMice(h, events);
    this.puddleHits(h, events);
    this.jackHits(h, events);
  }

  private use(i: number, events: KartEvent[]): void {
    const k = this.state.karts[i]!;
    if (k.item === null || k.rollT > 0 || this.state.phase !== 'running') return;
    const item = k.item;
    k.item = null;
    events.push({ type: 'use', car: i, item });
    if (item === 'turbo') {
      k.boostT = Math.max(k.boostT, TURBO_S);
    } else if (item === 'shield') {
      k.shieldT = SHIELD_S;
    } else if (item === 'ball') {
      const b = this.state.balls.find((x) => !x.active) ?? this.state.balls[0]!;
      b.active = true;
      b.s = wrapS(k.trackS + 2.4);
      b.lateral = k.lateral;
      b.t = 0;
      b.owner = i;
      b.spin = 0;
      this.placeBall(b);
    } else if (item === 'balloon') {
      k.floatT = BALLOON.time;
      k.air = true;
      this.endDrift(i, k);
    } else if (item === 'mouse') {
      this.sendMouse(i, k);
    } else if (item === 'soap') {
      this.drop(this.state.puddles.find((x) => !x.active) ?? this.state.puddles[0]!, i, k, SOAP.behind);
    } else {
      const j = this.state.jacks.find((x) => !x.active) ?? this.state.jacks[0]!;
      j.popT = 0;
      this.drop(j, i, k, JACK.behind);
    }
  }

  /** Leaves a thing on the road behind kart i. */
  private drop(p: Thing, i: number, k: Kart, behind: number): void {
    p.active = true;
    p.s = wrapS(k.trackS - behind);
    const isl = islandAt(p.s), mid = islandMid(p.s);
    let lat = clamp(k.lateral, -(edgeAt(p.s, -1) - 1.2), edgeAt(p.s, 1) - 1.2);
    if (isl > 0 && Math.abs(lat - mid) < isl + 1.2) lat = mid + (lat - mid >= 0 ? 1 : -1) * (isl + 1.2);
    p.lateral = lat;
    p.t = 0;
    p.owner = i;
    this.lay(p);
  }

  private lay(p: Thing): void {
    const pt = offsetPoint(p.s, p.lateral);
    p.x = pt.x; p.z = pt.z; p.y = surfaceY(p.s, p.lateral);
  }

  /** A mouse runs to whoever leads; sent by the leader, it runs back to the kart behind. */
  private sendMouse(i: number, k: Kart): void {
    const st = this.state;
    const racing = st.order.filter((j) => !st.karts[j]!.finished);
    const target = racing[0] === i ? racing[1] : racing[0];
    const m = st.mice.find((x) => !x.active) ?? st.mice[0]!;
    if (target === undefined) return;
    m.active = true;
    m.owner = i;
    m.target = target;
    m.dir = st.karts[target]!.progress >= k.progress ? 1 : -1;
    m.t = 0;
    m.s = wrapS(k.trackS + 2.4 * m.dir);
    m.lateral = k.lateral + (k.lateral > 0 ? -2.3 : 2.3);
    this.lay(m);
    this.mouseCool = MOUSE_GAP_S;
  }

  /** The rivals use their items gently: a turbo on a straight, the bubble soon, a ball only at a kart close ahead in line, soap and the jack-in-the-box only with someone close behind, the balloons in traffic, the mouse not at a player just hit. */
  private aiItems(i: number, k: Kart, h: number, events: KartEvent[]): void {
    const brain = this.brains[i - 1]!;
    brain.itemCool = Math.max(0, brain.itemCool - h);
    if (k.item === null || k.rollT > 0 || k.finished) { brain.itemHeld = 0; return; }
    brain.itemHeld += h;
    if (brain.itemHeld < AI_ITEM_HOLD_S || brain.itemCool > 0) return;
    const fair = (j: number): boolean => j !== i && !this.state.karts[j]!.finished && (j !== 0 || this.mercyT <= 0);
    let go = false;
    if (k.item === 'turbo') {
      go = Math.abs(curvatureAt(k.trackS + 10)) < 0.02 && Math.abs(curvatureAt(k.trackS + 25)) < 0.02;
    } else if (k.item === 'shield') {
      go = true;
    } else if (k.item === 'ball') {
      go = this.state.karts.some((o, j) => fair(j) && deltaS(k.trackS, o.trackS) > 4 && deltaS(k.trackS, o.trackS) < 26 && Math.abs(o.lateral - k.lateral) < 1.6);
    } else if (k.item === 'mouse') {
      const first = this.state.order[0]!;
      go = first !== i && fair(first) && this.mouseCool === 0 && deltaS(k.trackS, this.state.karts[first]!.trackS) > 8;
    } else if (k.item === 'balloon') {
      go = this.state.karts.some((o, j) => j !== i && deltaS(k.trackS, o.trackS) > 1.5 && deltaS(k.trackS, o.trackS) < 9);
    } else {
      go = this.state.karts.some((o, j) => fair(j) && deltaS(o.trackS, k.trackS) > 3 && deltaS(o.trackS, k.trackS) < 14 && Math.abs(o.lateral - k.lateral) < 1.4);
    }
    if (go || brain.itemHeld > 14) {
      this.use(i, events);
      brain.itemCool = AI_ITEM_COOL_S;
      brain.itemHeld = 0;
    }
  }

  private placeBall(b: Ball): void {
    const p = offsetPoint(b.s, b.lateral);
    b.x = p.x; b.z = p.z; b.y = surfaceY(b.s, b.lateral) + BALL.radius;
  }

  private moveBalls(h: number, events: KartEvent[]): void {
    for (const b of this.state.balls) {
      if (!b.active) continue;
      b.t += h;
      if (b.t > BALL.life) { b.active = false; continue; }
      b.s = wrapS(b.s + BALL.speed * h);
      b.spin += (BALL.speed * h) / BALL.radius;
      // it rolls along the road, bouncing off the rails and the island
      const isl = islandAt(b.s), mid = islandMid(b.s);
      b.lateral = clamp(b.lateral, -(edgeAt(b.s, -1) - BALL.radius - 0.2), edgeAt(b.s, 1) - BALL.radius - 0.2);
      if (isl > 0 && Math.abs(b.lateral - mid) < isl + BALL.radius) b.lateral = mid + (b.lateral - mid >= 0 ? 1 : -1) * (isl + BALL.radius);
      this.placeBall(b);
      for (let i = 0; i < KARTS; i++) {
        const k = this.state.karts[i]!;
        if (k.finished || (i === b.owner && b.t < 0.6)) continue;
        if (Math.hypot(k.x - b.x, k.z - b.z) < BALL.reach && Math.abs(k.y - b.y) < 2) {
          b.active = false;
          this.hit(i, 'ball', events);
          break;
        }
      }
    }
  }

  private moveMice(h: number, events: KartEvent[]): void {
    for (const m of this.state.mice) {
      if (!m.active) continue;
      m.t += h;
      const target = this.state.karts[m.target]!;
      // its spring runs down, or whoever it was after is home: a little puff and it is gone
      if (m.t > MOUSE.life || target.finished) {
        m.active = false;
        events.push({ type: 'fizzle', x: m.x, y: m.y + 0.6, z: m.z });
        continue;
      }
      m.s = wrapS(m.s + m.dir * MOUSE.speed * h);
      const gap = deltaS(m.s, target.trackS) * m.dir;
      // the line it wants: the target's when near, else the middle; and round any other kart in its way
      let want = gap < 16 ? target.lateral : m.t < 0.6 ? m.lateral : 0;   // (first straight past its owner, to be seen going)
      if (gap > 5) for (let j = 0; j < KARTS; j++) {
        if (j === m.target) continue;
        const o = this.state.karts[j]!, ds = deltaS(m.s, o.trackS) * m.dir;
        if (ds > -2 && ds < MOUSE.look && Math.abs(o.lateral - want) < 2.4) want = o.lateral + (o.lateral > 0 ? -2.6 : 2.6);
      }
      const isl = Math.max(islandAt(m.s), islandAt(m.s + 6 * m.dir)), mid = islandMid(m.s) || islandMid(m.s + 6 * m.dir);
      if (isl > 0 && Math.abs(want - mid) < isl + 0.8) want = mid + ((gap < 40 ? target.lateral : m.lateral) - mid >= 0 ? 1 : -1) * (isl + 1.6);
      m.lateral = clamp(m.lateral + clamp(want - m.lateral, -MOUSE.steer * h, MOUSE.steer * h), -(edgeAt(m.s, -1) - 0.8), edgeAt(m.s, 1) - 0.8);
      this.lay(m);
      if (gap < -4) { m.active = false; events.push({ type: 'fizzle', x: m.x, y: m.y + 0.6, z: m.z }); continue; }
      if (Math.hypot(target.x - m.x, target.z - m.z) < MOUSE.reach && Math.abs(target.y - m.y) < 1.6) {
        m.active = false;
        this.hit(m.target, 'mouse', events);
      }
    }
  }

  private jackHits(h: number, events: KartEvent[]): void {
    for (const p of this.state.jacks) {
      if (!p.active) continue;
      p.t += h;
      if (p.popT > 0) {
        p.popT += h;
        if (p.popT > JACK.show) p.active = false;
        continue;
      }
      if (p.t > JACK.life) { p.active = false; continue; }
      for (let i = 0; i < KARTS; i++) {
        const k = this.state.karts[i]!;
        if (k.finished || k.air || (i === p.owner && p.t < 1)) continue;
        if (Math.hypot(k.x - p.x, k.z - p.z) >= JACK.reach || Math.abs(k.y - p.y) > 3) continue;   // (not on the bridge above)
        p.popT = h;
        if (this.blocked(i, k, events)) break;
        // up in the air, still pointing the right way: no spin, the steering never lost
        if (i === 0) this.mercyT = MERCY_S;
        k.safeT = SAFE_S;
        k.speed *= JACK.keep;
        k.vy = JACK.up;
        k.y += 0.05;
        k.air = true;
        this.airT[i] = 0;
        this.hopping[i] = false;
        this.trickTried[i] = false;
        this.endDrift(i, k);
        events.push({ type: 'popup', car: i });
        break;
      }
    }
  }

  /** The bubble takes the hit, or the kart was hit only just now. */
  private blocked(i: number, k: Kart, events: KartEvent[]): boolean {
    if (k.shieldT > 0) {
      k.shieldT = 0;
      events.push({ type: 'pop', car: i });
      return true;
    }
    return k.spinT > 0 || k.safeT > 0;
  }

  /** What is heading for the player: a ball rolling up behind in line, or a mouse sent after them. */
  private watch(): void {
    const st = this.state, th = st.threat, me = this.player;
    th.kind = null;
    th.near = 0;
    if (me.finished) return;
    for (const m of st.mice) {
      if (!m.active || m.target !== 0) continue;
      const gap = Math.max(0, deltaS(m.s, me.trackS) * m.dir);
      th.kind = 'mouse';
      th.near = clamp(1 - gap / 60, 0.05, 1);
      th.from = m.dir;
      th.side = clamp((m.lateral - me.lateral) / 4, -1, 1);
    }
    for (const b of st.balls) {
      if (!b.active || b.owner === 0) continue;
      const gap = deltaS(b.s, me.trackS);
      if (gap < 0 || gap > 30 || Math.abs(b.lateral - me.lateral) > 2.4) continue;
      const near = clamp(1 - gap / 34, 0.05, 1);
      if (near <= th.near) continue;
      th.kind = 'ball';
      th.near = near;
      th.from = 1;
      th.side = clamp((b.lateral - me.lateral) / 4, -1, 1);
    }
  }

  private puddleHits(h: number, events: KartEvent[]): void {
    for (const p of this.state.puddles) {
      if (!p.active) continue;
      p.t += h;
      if (p.t > SOAP.life) { p.active = false; continue; }
      for (let i = 0; i < KARTS; i++) {
        const k = this.state.karts[i]!;
        if (k.finished || k.air || (i === p.owner && p.t < 1)) continue;
        if (Math.hypot(k.x - p.x, k.z - p.z) < SOAP.reach && Math.abs(k.y - p.y) < 3) {
          p.active = false;
          this.hit(i, 'soap', events);
          break;
        }
      }
    }
  }

  /** A ball, a puddle or a mouse reached kart i: the bubble pops, or the kart spins round once. */
  private hit(i: number, by: SpinCause, events: KartEvent[]): void {
    const k = this.state.karts[i]!;
    if (this.blocked(i, k, events)) return;
    if (i === 0) this.mercyT = MERCY_S;
    k.spinT = SPIN_S;
    k.safeT = SPIN_S + SAFE_S;
    k.speed *= SPIN_KEEP;
    k.boostT = 0;
    this.endDrift(i, k);
    events.push({ type: 'spin', car: i, by });
  }

  // ---- karts touching -------------------------------------------------------------------------

  private collide(events: KartEvent[]): void {
    const ks = this.state.karts;
    for (let i = 0; i < KARTS; i++) {
      for (let j = i + 1; j < KARTS; j++) {
        const a = ks[i]!, b = ks[j]!;
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= 2 * KART_R || Math.abs(a.y - b.y) > 1.5) continue;
        const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
        const push = 2 * KART_R - d + 0.02;
        // on lite the child's kart is the heavy one: the rival is the one nudged aside
        const wa = this.opts.assist && i === 0 ? 0.15 : 0.5;
        a.x -= nx * push * wa; a.z -= nz * push * wa;
        b.x += nx * push * (1 - wa); b.z += nz * push * (1 - wa);
        // the one behind gives a little speed to the one in front: soft, never a stop
        const aBehind = deltaS(a.trackS, b.trackS) > 0;
        const back = aBehind ? a : b, front = aBehind ? b : a;
        if (back.speed > front.speed) {
          const dv = back.speed - front.speed;
          const heavy = this.opts.assist && back === this.player;
          back.speed -= dv * (heavy ? 0.08 : 0.35);
          front.speed += dv * 0.2;
        }
        for (const k of [a, b]) {
          const near = nearest(k.x, k.z, k.trackS, 16);
          k.progress += deltaS(k.trackS, near.s);
          k.trackS = near.s;
          k.lateral = near.lateral;
          const ground = surfaceY(k.trackS, k.lateral);
          if (!k.air || k.y < ground) k.y = ground;
        }
        if (i === 0 || j === 0) events.push({ type: 'bump', car: i, other: j });
      }
    }
  }

  // ---- laps, places ---------------------------------------------------------------------------

  private checkLine(i: number, events: KartEvent[]): void {
    const k = this.state.karts[i]!;
    if (k.finished) return;
    const laps = Math.floor(Math.max(0, k.progress) / LENGTH);
    if (laps <= k.lap) return;
    k.lap = laps;
    if (i === 0) {
      this.state.lapTimes.push(this.state.t - COUNTDOWN_S - this.lapStart);
      this.lapStart = this.state.t - COUNTDOWN_S;
    }
    if (k.lap >= LAPS) this.finishKart(i, events);
    else events.push({ type: 'lap', car: i, lap: k.lap });
  }

  private finishKart(i: number, events: KartEvent[]): void {
    const k = this.state.karts[i]!;
    if (k.finished) return;
    // a player stopped by the time limit takes the place they are in
    let place = ++this.finishedCount;
    if (i === 0 && k.lap < LAPS) place = Math.max(place, this.state.order.indexOf(0) + 1);
    k.finished = true;
    k.finishT = this.state.t;
    k.place = place;
    k.item = null;
    k.shieldT = 0;       // nothing between the camera and a waving driver
    events.push({ type: 'finish', car: i, place });
    if (i === 0) {
      this.state.phase = 'finished';
      this.state.playerPlace = place;
    }
    if (this.state.karts.every((c) => c.finished)) this.state.allFinished = true;
  }

  private rank(): void {
    const ks = this.state.karts;
    const o = this.state.order;
    // a < b when a is ahead (insertion sort in place: no allocation)
    const ahead = (a: number, b: number): boolean => {
      const ca = ks[a]!, cb = ks[b]!;
      if (ca.finished !== cb.finished) return ca.finished;
      if (ca.finished) return ca.place < cb.place;
      return ca.progress > cb.progress;
    };
    for (let r = 1; r < KARTS; r++) {
      const v = o[r]!;
      let q = r - 1;
      while (q >= 0 && ahead(v, o[q]!)) { o[q + 1] = o[q]!; q--; }
      o[q + 1] = v;
    }
    if (!this.player.finished) this.state.playerPlace = o.indexOf(0) + 1;
  }
}
