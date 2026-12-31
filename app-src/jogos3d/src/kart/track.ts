// The kart circuits: a closed centre-line spline of orange toy track with blue bases, one per place (the
// playroom, the garden, the beach, the blanket fort at night). Pure (no three.js, no DOM). World axes as in
// three.js seen from above: x and z on the floor, y up; 1 unit is about 2 cm, the same scale as the toy
// track's bedroom (src/stunt). A heading h faces (sin h, cos h); a positive heading change turns left. Karts
// drive towards increasing s; s = 0 is the start/finish line, under the arch on the start straight.
//
// `useTrack(id)` switches everything here (and so the sim, the autopilot and the scene built next) to that
// circuit; what each one is made of (its control points, wide places, shortcuts, ramps, pads, gift boxes) is
// data in tracks.ts. Built once per page and kept. The playroom is the one in use until told otherwise.
//
// Two kinds of wide road: a split round something in the middle (the playroom's ball), and a shortcut: a
// narrow lane inside a long bend, an island between it and the road. Being nearer the bend's centre the lane
// is simply shorter, so whoever takes it gains; whoever does not has an ordinary wide bend.

import { ROOM_BRIDGE, ROOM_SPLIT, TRACKS, type Bank, type KartTrackId, type Lay, type Rise, type Wide } from './tracks';

export type { KartTrackId } from './tracks';
export { TRACK_IDS, isKartTrackId } from './tracks';

export interface TrackPoint { x: number; z: number }
export interface Nearest { s: number; lateral: number }   // lateral > 0: left of the centre line

/** Half the deck's width where it is a plain road (a little over four karts side by side). */
export const HALF_WIDTH = 5;
/** The playroom's split: half its width at the widest (two roads and the ball between), and its island's. */
export const SPLIT_HALF = ROOM_SPLIT.half;
export const ISLAND_HALF = ROOM_SPLIT.island;
/** The deck's surface height over the floor (the track stands on blue feet). */
export const DECK_Y = 0.7;
/** Height of the low kerbs/rails along both edges. */
export const RAIL_H = 0.7;
/** The playroom's book bridge: its top above the deck, and its length. */
export const BRIDGE = ROOM_BRIDGE;

const STEP_M = 0.5;
const CURV_SPAN_M = 3;
const SMOOTH_M = 3;
/** A ramp's lip drops back to the road over this much. */
export const RAMP_DROP = 2.5;

function spline(pts: ReadonlyArray<readonly [number, number]>, per: number): TrackPoint[] {
  const n = pts.length;
  const out: TrackPoint[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!, p1 = pts[i]!, p2 = pts[(i + 1) % n]!, p3 = pts[(i + 2) % n]!;
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0[0], p1[0], p2[0], p3[0]), z: f(p0[1], p1[1], p2[1], p3[1]) });
    }
  }
  return out;
}

function polyLength(p: TrackPoint[]): number {
  let len = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!;
    len += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return len;
}

function resample(p: TrackPoint[], count: number): TrackPoint[] {
  const total = polyLength(p);
  const out: TrackPoint[] = [];
  const step = total / count;
  let i = 0, acc = 0;
  for (let k = 0; k < count; k++) {
    const want = k * step;
    for (;;) {
      const a = p[i % p.length]!, b = p[(i + 1) % p.length]!;
      const seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (acc + seg >= want || i >= p.length * 2) {
        const f = seg > 0 ? (want - acc) / seg : 0;
        out.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f });
        break;
      }
      acc += seg;
      i++;
    }
  }
  return out;
}

function smooth(p: TrackPoint[], half: number): TrackPoint[] {
  const n = p.length;
  return p.map((_, i) => {
    let sx = 0, sz = 0;
    for (let k = -half; k <= half; k++) {
      const q = p[(i + k + n) % n]!;
      sx += q.x;
      sz += q.z;
    }
    return { x: sx / (2 * half + 1), z: sz / (2 * half + 1) };
  });
}

function closestIndex(p: TrackPoint[], at: TrackPoint): number {
  let best = Infinity, bi = 0;
  p.forEach((q, i) => {
    const d = (q.x - at.x) ** 2 + (q.z - at.z) ** 2;
    if (d < best) { best = d; bi = i; }
  });
  return bi;
}

interface Centre { pts: TrackPoint[]; length: number }
function build(control: ReadonlyArray<readonly [number, number]>, start: TrackPoint): Centre {
  const raw = spline(control, 40);
  const even = resample(raw, Math.round(polyLength(raw) / STEP_M));
  const half = Math.round(SMOOTH_M / STEP_M);
  const soft = smooth(smooth(even, half), half);
  const pts = resample(soft, Math.round(polyLength(soft) / STEP_M));
  const k = closestIndex(pts, start);
  const rotated = [...pts.slice(k), ...pts.slice(0, k)];
  return { pts: rotated, length: polyLength(rotated) };
}

// what is in use now (see useTrack)
let CURRENT: KartTrackId | null = null;
let PTS: TrackPoint[] = [];
let N = 1;
let DS = 1;
/** Length of the centre line. */
export let LENGTH = 1;
let WIDES: readonly Wide[] = [];
let RISES: readonly Rise[] = [];
let BANKS: readonly Bank[] = [];
let ROOFS: readonly Section[] = [];
/** How far the pack is held back for the player here. */
export let EASE: { readonly lite: number; readonly top: number } = { lite: 0, top: 0 };
/** Boost pads printed on the deck: a kart running over one gets a short push. */
export let PADS: readonly Pad[] = [];
/** Rows of item boxes across the road, in pairs. */
export let BOX_ROWS: readonly BoxSpot[] = [];

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** s wrapped into [0, LENGTH). Non-finite values count as 0. */
export function wrapS(s: number): number {
  if (!Number.isFinite(s)) return 0;
  const r = s % LENGTH;
  return r < 0 ? r + LENGTH : r;
}

/** Angle wrapped into (-π, π]. */
export function wrapAngle(a: number): number {
  if (!Number.isFinite(a)) return 0;
  let r = a % (2 * Math.PI);
  if (r > Math.PI) r -= 2 * Math.PI;
  else if (r <= -Math.PI) r += 2 * Math.PI;
  return r;
}

/** Shortest signed distance along the loop from a to b. */
export function deltaS(a: number, b: number): number {
  let d = wrapS(b) - wrapS(a);
  if (d > LENGTH / 2) d -= LENGTH;
  else if (d <= -LENGTH / 2) d += LENGTH;
  return d;
}

export function pointAt(s: number): TrackPoint {
  const f = wrapS(s) / DS;
  const i = Math.floor(f) % N;
  const t = f - Math.floor(f);
  const a = PTS[i]!, b = PTS[(i + 1) % N]!;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

export function tangentAt(s: number): TrackPoint {
  const a = pointAt(s - DS), b = pointAt(s + DS);
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  return { x: dx / len, z: dz / len };
}

export function headingAt(s: number): number {
  const t = tangentAt(s);
  return Math.atan2(t.x, t.z);
}

/** Signed curvature at s: positive for a left bend. */
export function curvatureAt(s: number): number {
  return wrapAngle(headingAt(s + CURV_SPAN_M) - headingAt(s - CURV_SPAN_M)) / (2 * CURV_SPAN_M);
}

/** Left normal at s. */
export function leftAt(s: number): TrackPoint {
  const t = tangentAt(s);
  return { x: t.z, z: -t.x };
}

export function offsetPoint(s: number, lateral: number): TrackPoint {
  const p = pointAt(s), n = leftAt(s);
  return { x: p.x + n.x * lateral, z: p.z + n.z * lateral };
}

/**
 * Closest centre-line position to (x, z). With `hint`, only ±`window` around it is searched, so a part
 * of the loop that passes near another can never make a kart jump across.
 */
export function nearest(x: number, z: number, hint?: number, window = 24): Nearest {
  const fx = Number.isFinite(x) ? x : 0, fz = Number.isFinite(z) ? z : 0;
  let from = 0, to = N;
  if (hint !== undefined && Number.isFinite(hint)) {
    const c = Math.round(wrapS(hint) / DS);
    const w = Math.ceil(window / DS);
    from = c - w;
    to = c + w + 1;
  }
  let best = Infinity, bi = 0;
  for (let k = from; k < to; k++) {
    const i = ((k % N) + N) % N;
    const p = PTS[i]!;
    const d = (p.x - fx) ** 2 + (p.z - fz) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  let bestS = bi * DS, bestD = Infinity, bestLat = 0;
  for (const i0 of [(bi - 1 + N) % N, bi]) {
    const a = PTS[i0]!, b = PTS[(i0 + 1) % N]!;
    const ex = b.x - a.x, ez = b.z - a.z;
    const len2 = ex * ex + ez * ez || 1;
    const t = Math.min(1, Math.max(0, ((fx - a.x) * ex + (fz - a.z) * ez) / len2));
    const px = a.x + ex * t, pz = a.z + ez * t;
    const d = (fx - px) ** 2 + (fz - pz) ** 2;
    if (d < bestD) {
      bestD = d;
      bestS = wrapS((i0 + t) * DS);
      const len = Math.sqrt(len2);
      bestLat = ((fx - px) * ez - (fz - pz) * ex) / len;
    }
  }
  return { s: bestS, lateral: bestLat };
}

/** Every `step` round the loop. */
export function samples(step: number): number[] {
  const out: number[] = [];
  for (let s = 0; s < LENGTH; s += step) out.push(s);
  return out;
}

// ---- the sections ---------------------------------------------------------------------------------

const sOf = (p: TrackPoint, hint?: number): number => nearest(p.x, p.z, hint).s;

export interface Section { from: number; to: number }
const between = (a: TrackPoint, b: TrackPoint): Section => {
  const s0 = sOf(a), s1 = sOf(b);
  return { from: s0, to: s1 >= s0 ? s1 : s1 + LENGTH };
};
const around = (c: number, half: number): Section => ({ from: c - half, to: c + half });

/** Signed distance from the start of a section to s, the loop's wrap taken care of. */
function into(sec: Section, s: number): number {
  let d = wrapS(s) - wrapS(sec.from);
  if (d < -LENGTH / 2) d += LENGTH;
  else if (d > LENGTH / 2) d -= LENGTH;
  return d;
}

/** True when s lies in the section. */
export function inSection(sec: Section, s: number): boolean {
  const d = into(sec, s);
  return d >= 0 && d <= sec.to - sec.from;
}

/** Where s is through the section, 0..1 (outside: below 0 or above 1). */
export function sectionT(sec: Section, s: number): number {
  return into(sec, s) / Math.max(1e-6, sec.to - sec.from);
}

// ---- the circuits ---------------------------------------------------------------------------------

interface Table { centre: Centre; wides: readonly Wide[]; rises: readonly Rise[]; banks: readonly Bank[]; roofs: readonly Section[]; pads: readonly Pad[]; boxes: readonly BoxSpot[]; places: Readonly<Record<string, Section>>; ease: { lite: number; top: number } }
const tables = new Map<KartTrackId, Table>();

function centreInUse(c: Centre): void {
  PTS = c.pts;
  N = PTS.length;
  LENGTH = c.length;
  DS = LENGTH / N;
}

/** Everything in this file, and what is built with it from now on, is circuit `id`. */
export function useTrack(id: KartTrackId): void {
  if (id === CURRENT) return;
  CURRENT = id;
  let t = tables.get(id);
  if (!t) {
    const def = TRACKS[id], centre = build(def.control, def.start);
    centreInUse(centre);
    const lay: Lay = { sOf, between, around, wrapS, curvatureAt, length: LENGTH };
    t = { centre, ...def.lay(lay) };
    tables.set(id, t);
  }
  centreInUse(t.centre);
  WIDES = t.wides;
  RISES = t.rises;
  BANKS = t.banks;
  ROOFS = t.roofs;
  EASE = t.ease;
  PADS = t.pads;
  BOX_ROWS = t.boxes;
}

/** The circuit in use. */
export function trackId(): KartTrackId { return CURRENT ?? 'room'; }

/** Runs `fn` with circuit `id` in use, then goes back to the one before. */
export function withTrack<T>(id: KartTrackId, fn: () => T): T {
  const was = trackId();
  useTrack(id);
  try { return fn(); } finally { useTrack(was); }
}

/** A named stretch of the circuit in use (tracks.ts names them). */
export function place(name: string): Section {
  const p = tables.get(trackId())!.places[name];
  if (!p) throw new Error(`no ${name} on ${trackId()}`);
  return p;
}

const HALF = (w: Wide): number => (w.sec.to - w.sec.from) / 2;

/** How far the deck reaches from the centre line on a side (1 left, -1 right). */
export function edgeAt(s: number, side: number): number {
  let r = HALF_WIDTH;
  for (let i = 0; i < WIDES.length; i++) {
    const w = WIDES[i]!, reach = side > 0 ? w.left : w.right;
    if (reach === HALF_WIDTH) continue;
    const d = Math.abs(into(w.sec, s) - HALF(w));
    const k = 1 - smoothstep(w.len / 2, w.len / 2 + w.fade, d);
    r = r + (reach - HALF_WIDTH) * k;
  }
  return r;
}

/** Half the road's width at s: the narrower side's (wider in a split). */
export function halfWidthAt(s: number): number {
  return Math.min(edgeAt(s, 1), edgeAt(s, -1));
}

/** Half the width of the island at s (0 where the road is whole). */
export function islandAt(s: number): number {
  for (let i = 0; i < WIDES.length; i++) {
    const w = WIDES[i]!, d = Math.abs(into(w.sec, s) - HALF(w)) / (w.len / 2);
    if (d < 1) return w.island * Math.sqrt(1 - d * d);
  }
  return 0;
}

/** Where the island's middle is across the road (0: the centre line, and where there is none). */
export function islandMid(s: number): number {
  for (let i = 0; i < WIDES.length; i++) {
    const w = WIDES[i]!;
    if (w.mid !== 0 && Math.abs(into(w.sec, s) - HALF(w)) < w.len / 2) return w.mid;
  }
  return 0;
}

/** The shortcut whose lane is at s, or opens within `before` ahead (null: none). */
export function cutNear(s: number, before = 0): Wide | null {
  for (let i = 0; i < WIDES.length; i++) {
    const w = WIDES[i]!;
    if (w.cut === 0) continue;
    const d = into(w.sec, s);
    if (d > -before && d < w.sec.to - w.sec.from) return w;
  }
  return null;
}

/** The circuit in use has a shortcut. */
export function hasCut(): boolean {
  for (let i = 0; i < WIDES.length; i++) if (WIDES[i]!.cut !== 0) return true;
  return false;
}

/** True on the shortcut's lane (the far side of its island). */
export function inCut(s: number, lateral: number): boolean {
  const w = cutNear(s);
  return w !== null && (lateral - w.mid) * w.cut > 0;
}

/** How much the deck rises over its ordinary height at s (bridges, ramps); a ramp may lie on one lane only. */
export function riseAt(s: number, lateral = 0): number {
  let y = 0;
  for (let i = 0; i < RISES.length; i++) {
    const r = RISES[i]!, t = sectionT(r.sec, s);
    if (t <= 0 || t >= 1) continue;
    if (r.lane && inCut(s, lateral) !== (r.lane === 'cut')) continue;
    if (r.kind === 'hump') y += r.height * (1 - Math.cos(2 * Math.PI * t)) / 2;
    else {
      const len = r.sec.to - r.sec.from, d = t * len;
      if (r.kind === 'ramp') {
        // up ever steeper to the lip, then the deck drops away
        const up = len - RAMP_DROP;
        y += d < up ? r.height * (d / up) ** 1.6 : r.height * (1 - smoothstep(up, len, d));
      } else y += r.height * smoothstep(0, r.fade ?? 30, d) * smoothstep(0, r.fade ?? 30, len - d);   // a bridge with a level top
    }
  }
  return y;
}
/** The deck hangs in the air at s (a bridge or a hump: something holds it up), rather than standing on its own sides. */
export function hangs(s: number): boolean {
  for (let i = 0; i < RISES.length; i++) if (RISES[i]!.kind !== 'ramp' && inSection(RISES[i]!.sec, s)) return riseAt(s) > 0.05;
  return false;
}
/** The ramps and the shortcuts of the circuit in use. */
export const ramps = (): Section[] => RISES.filter((r) => r.kind === 'ramp').map((r) => r.sec);
export const cuts = (): Wide[] => WIDES.filter((w) => w.cut !== 0);
/** The playroom's name for it. */
export const bridgeRise = (s: number): number => riseAt(s);

/** The deck's lean at s: radians, positive when the left edge is the high one (0 outside the banked bends). */
export function bankAt(s: number): number {
  for (let i = 0; i < BANKS.length; i++) {
    const b = BANKS[i]!, t = sectionT(b.sec, s);
    if (t <= -0.15 || t >= 1.15) continue;
    const k = smoothstep(-0.15, 0.15, t) * (1 - smoothstep(0.85, 1.15, t));
    // the outside of the bend is the high side: a left bend (curvature > 0) lifts the right edge. The side is
    // the bend's own, never the local curvature's: where the road wiggles in and out of the bend that one
    // changes sign, and the deck would have a step in it (it threw karts 200 units into the air)
    return b.lean * b.max * k;
  }
  return 0;
}

/** The deck's surface height at s, `lateral` left of the centre line. */
export function surfaceY(s: number, lateral: number): number {
  return DECK_Y + riseAt(s, lateral) + lateral * Math.tan(bankAt(s));
}

/** Something low over the road at s (a tunnel, a bridge): the chase camera stays under it. */
export function roofed(s: number, margin = 8): boolean {
  for (let i = 0; i < ROOFS.length; i++) { const r = ROOFS[i]!; if (inSection({ from: r.from - margin, to: r.to + margin }, s)) return true; }
  return false;
}

export interface Pad { s: number; lateral: number; half: number; length: number }
export interface BoxSpot { s: number; lateral: number }

/** The start arch stands here; the grid is behind it. */
export const START_S = 0;

useTrack('room');

// ---- the playroom's own places ----------------------------------------------------------------------

/** The long straight under the table. */
export const TABLE_S: Section = place('table');
/** The split round the ball: the island's extent. */
export const SPLIT_S: Section = place('split');
/** The banked hairpin round the toy box. */
export const HAIRPIN_S: Section = place('hairpin');
/** The hump bridge made of books. */
export const BRIDGE_S: Section = place('bridge');
/** The cardboard tunnel. */
export const TUNNEL_S: Section = place('tunnel');
/** The slalom between giant pencils and blocks. */
export const SLALOM_S: Section = place('slalom');
/** Where the playroom's giant ball stands: the middle of the split. */
export function ballAt(): TrackPoint {
  return pointAt((SPLIT_S.from + SPLIT_S.to) / 2);
}
