// The kart race's items: seven friendly toys a gift box can give. Pure data and small pure helpers; the
// sim (sim.ts) applies them. Nothing here is harsh: a hit costs about a second, never a place by itself.
//
//   turbo   - a fizzy rocket bottle: a short push forward
//   shield  - a soap bubble round the kart: the next hit of any kind just pops it
//   ball    - a bouncy ball rolled forward along the road: the first kart it reaches spins round once
//   soap    - a puddle of soap left behind: a kart that drives through it slides round once
//   mouse   - a wind-up mouse that scurries along the road, round everybody else, to whoever leads the race
//   balloon - a bunch of balloons that lifts the kart over everything for two seconds
//   jack    - a jack-in-the-box left behind: a kart that comes near is popped up into the air (and may do a trick there)

export const ITEM_KINDS = ['turbo', 'shield', 'ball', 'soap', 'mouse', 'balloon', 'jack'] as const;
export type ItemKind = typeof ITEM_KINDS[number];
export const isItemKind = (v: unknown): v is ItemKind => ITEM_KINDS.some((k) => k === v);

/** How long a turbo pushes (s). */
export const TURBO_S = 1.4;
/** How long a bubble lasts if nothing hits it (s). */
export const SHIELD_S = 8;
/** A rolled ball: its speed (units/s), how long it rolls, how close it must come to a kart. */
export const BALL = { speed: 34, life: 4.5, reach: 1.5, radius: 0.75 } as const;
/** A soap puddle: how long it lies on the road, how big it is. */
export const SOAP = { life: 14, reach: 1.5, behind: 3.2 } as const;
/** The wind-up mouse: its speed, how long its spring lasts, its reach, how fast it steers across the road. */
export const MOUSE = { speed: 35, life: 12, reach: 1.7, steer: 9, look: 9 } as const;
/** The balloons: how long they carry the kart, how high, and the little extra speed up there. */
export const BALLOON = { time: 2, lift: 2.5, rise: 7, extra: 4 } as const;
/** The jack-in-the-box: how long it waits, how near it goes off, how hard it throws, the speed kept, how long it stays up. */
export const JACK = { life: 16, reach: 1.9, behind: 3.4, up: 11.5, keep: 0.8, show: 1.1 } as const;
/** A hit (ball, soap or mouse): the kart spins round once in this long, slowed to this share of its speed. */
export const SPIN_S = 0.95;
export const SPIN_KEEP = 0.45;
/** A gift box comes back this long after it was taken (soon: eight karts share three rows). */
export const BOX_RESPAWN_S = 1.6;
/** A kart that took a box takes no other for this long (one of a row). */
export const BOX_COOL_S = 0.8;
/** The box shuffles its picture this long before the item is in hand. */
export const ROLL_S = 0.7;

/** Item odds by place (1..8): the front gets defence, the back gets speed and the strong toys. Each row sums to 1. */
const ODDS: ReadonlyArray<Readonly<Record<ItemKind, number>>> = [
  { turbo: 0.1, shield: 0.34, ball: 0, soap: 0.28, mouse: 0, balloon: 0, jack: 0.28 },
  { turbo: 0.2, shield: 0.22, ball: 0.22, soap: 0.18, mouse: 0, balloon: 0, jack: 0.18 },
  { turbo: 0.28, shield: 0.15, ball: 0.27, soap: 0.1, mouse: 0, balloon: 0.08, jack: 0.12 },
  { turbo: 0.32, shield: 0.1, ball: 0.26, soap: 0.05, mouse: 0.05, balloon: 0.14, jack: 0.08 },
  { turbo: 0.36, shield: 0.07, ball: 0.2, soap: 0, mouse: 0.12, balloon: 0.2, jack: 0.05 },
  { turbo: 0.38, shield: 0.05, ball: 0.13, soap: 0, mouse: 0.18, balloon: 0.26, jack: 0 },
  { turbo: 0.38, shield: 0, ball: 0.08, soap: 0, mouse: 0.22, balloon: 0.32, jack: 0 },
  { turbo: 0.4, shield: 0, ball: 0, soap: 0, mouse: 0.24, balloon: 0.36, jack: 0 },
];

/** The item a box gives a kart in `place`, for a random number r in [0, 1). */
export function rollItem(place: number, r: number): ItemKind {
  const last = ODDS.length;
  const row = ODDS[Math.min(last, Math.max(1, Math.round(Number.isFinite(place) ? place : last))) - 1]!;
  let x = Number.isFinite(r) ? Math.min(0.999999, Math.max(0, r)) : 0;
  for (const k of ITEM_KINDS) {
    if (x < row[k]) return k;
    x -= row[k];
  }
  return 'turbo';
}

/** A small seeded random generator (mulberry32): races repeat exactly for the tests and the screenshots. */
export function rng(seed: number): () => number {
  let a = (Number.isFinite(seed) ? Math.floor(seed) : 1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A thing on the road: where it is, how long it has been there and whose it was. */
export interface Thing { active: boolean; s: number; lateral: number; t: number; owner: number; x: number; z: number; y: number }
/** A ball rolling along the road. */
export interface Ball extends Thing { spin: number }
/** A soap puddle lying on the road. */
export type Puddle = Thing;
/** A wind-up mouse running for kart `target`, forwards (1) or back down the road (-1). */
export interface Mouse extends Thing { target: number; dir: 1 | -1 }
/** A jack-in-the-box: waiting (popT 0), or sprung this long ago. */
export interface Jack extends Thing { popT: number }

const thing = (): Thing => ({ active: false, s: 0, lateral: 0, t: 0, owner: -1, x: 0, z: 0, y: 0 });
export const newBall = (): Ball => ({ ...thing(), spin: 0 });
export const newPuddle = (): Puddle => thing();
export const newMouse = (): Mouse => ({ ...thing(), target: -1, dir: 1 });
export const newJack = (): Jack => ({ ...thing(), popT: 0 });
