// Who races and how each of them looks: the family's colours, the helmet emblems, the kart liveries; and
// the four rival toys (a teddy bear, a tin robot, a rubber duck, a little dinosaur: our own designs) that
// race against them. The child only ever drives as one of the family.
// Pure data (no three.js). No letters anywhere: the number plates carry a digit only.

export const DRIVER_IDS = ['raio', 'pipa', 'coroa', 'flor'] as const;
export type DriverId = typeof DRIVER_IDS[number];
/** The rival toys, built in code (toys.ts). */
export const TOY_IDS = ['bear', 'robot', 'duck', 'dino'] as const;
export type ToyId = typeof TOY_IDS[number];
export type RacerId = DriverId | ToyId;
export type Emblem = 'bolt' | 'star' | 'crown' | 'heart' | 'paw' | 'gear' | 'drop' | 'leaf';

/** A kart's livery and its marks: everybody has one. */
export interface KartLook {
  id: RacerId;
  stripe: string;      // helmet stripes and the little spoiler
  emblem: Emblem;
  emblemColor: string;
  kart: string;        // the kart's bodywork
  kartTrim: string;    // bumpers, side bars, stripes
  rim: string;         // wheel rims
  seat: string;
  number: number;      // the digit on the plate
  neon: string;        // the glow under the kart
  /** The colour of the racer's marker in the HUD (the helmet icon). */
  hud: string;
}

/** A person's look: the kart, and the racing suit and helmet of the stand-in. */
export interface Look extends KartLook {
  id: DriverId;
  /** Body size against an adult (1): the children are smaller, with a relatively bigger helmet. */
  size: number;
  suit: string;        // racing suit
  suitTrim: string;    // collar, cuffs, side stripes
  helmet: string;      // helmet shell
  visor: string;       // visor tint
  gloves: string;
  boots: string;
}

export const LOOKS: Readonly<Record<DriverId, Look>> = {
  raio: {
    id: 'raio', size: 0.82,
    suit: '#e42a2f', suitTrim: '#ffffff', helmet: '#e8262d', stripe: '#ffffff', visor: '#3a1408',
    emblem: 'bolt', emblemColor: '#ffd21f', gloves: '#ffffff', boots: '#22242b',
    kart: '#e8262d', kartTrim: '#ffffff', rim: '#ffd21f', seat: '#1d1f26', number: 1, neon: '#ff3030', hud: '#ff3b3b',
  },
  pipa: {
    id: 'pipa', size: 0.7,
    suit: '#2468f2', suitTrim: '#ffd21f', helmet: '#2a6ff5', stripe: '#ffd21f', visor: '#081c3a',
    emblem: 'star', emblemColor: '#ffd21f', gloves: '#ffd21f', boots: '#22242b',
    kart: '#2a6ff5', kartTrim: '#ffd21f', rim: '#ffffff', seat: '#1d1f26', number: 2, neon: '#3aa0ff', hud: '#2f7bff',
  },
  coroa: {
    id: 'coroa', size: 1,
    suit: '#1e2026', suitTrim: '#ff7a1a', helmet: '#16181d', stripe: '#ff7a1a', visor: '#2a1204',
    emblem: 'crown', emblemColor: '#ffc93a', gloves: '#ff7a1a', boots: '#111216',
    kart: '#1b1d22', kartTrim: '#ff7a1a', rim: '#ff7a1a', seat: '#2b2e36', number: 3, neon: '#ff8a1f', hud: '#3a3d46',
  },
  flor: {
    id: 'flor', size: 0.95,
    suit: '#efe3cc', suitTrim: '#e98aa0', helmet: '#f8f4ec', stripe: '#d8b48a', visor: '#3a1a22',
    emblem: 'heart', emblemColor: '#ec6f8e', gloves: '#e98aa0', boots: '#8a6a4c',
    kart: '#f6f0e4', kartTrim: '#d8b48a', rim: '#e98aa0', seat: '#7a5a40', number: 4, neon: '#ff6fa8', hud: '#e9c79a',
  },
};

export const TOY_LOOKS: Readonly<Record<ToyId, KartLook>> = {
  bear: {
    id: 'bear', stripe: '#ffd9a0', emblem: 'paw', emblemColor: '#ffe2b0',
    kart: '#7d46cf', kartTrim: '#ffd9a0', rim: '#ffd9a0', seat: '#3a2358', number: 5, neon: '#a866ff', hud: '#8f58e0',
  },
  robot: {
    id: 'robot', stripe: '#ff7a3a', emblem: 'gear', emblemColor: '#ff8a3a',
    kart: '#12a7a0', kartTrim: '#eef3f6', rim: '#ff8a3a', seat: '#123c44', number: 6, neon: '#20ffe0', hud: '#17bdb4',
  },
  duck: {
    id: 'duck', stripe: '#ffffff', emblem: 'drop', emblemColor: '#38b6ff',
    kart: '#ff5f9e', kartTrim: '#ffffff', rim: '#ffd21f', seat: '#7a2148', number: 7, neon: '#ffe23a', hud: '#ffcf1f',
  },
  dino: {
    id: 'dino', stripe: '#ff9a3d', emblem: 'leaf', emblemColor: '#c9f26a',
    kart: '#1f8f4a', kartTrim: '#ff9a3d', rim: '#c9f26a', seat: '#143d26', number: 8, neon: '#5dff6a', hud: '#5fcf52',
  },
};

/** All eight racers in the order the pictures and the set camera shots use: the family, then the toys. */
export const RACERS: readonly RacerId[] = [...DRIVER_IDS, ...TOY_IDS];

/** One of the family (the only ones the child can pick). */
export const isDriverId = (v: unknown): v is DriverId => DRIVER_IDS.some((id) => id === v);
export const isToyId = (v: unknown): v is ToyId => TOY_IDS.some((id) => id === v);

export const kartLook = (id: RacerId): KartLook => (isToyId(id) ? TOY_LOOKS[id] : LOOKS[id]);

/** Who sits in which kart when the child drives as `player`: kart 0 is always the player's, then the rest of the family, then the toys. */
export function kartOrder(player: DriverId = 'raio'): RacerId[] {
  return [player, ...DRIVER_IDS.filter((id) => id !== player), ...TOY_IDS];
}
