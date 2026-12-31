// Which engine each car of the catalogue has, and what each kind of engine sounds like. Pure data:
// the synthesis that reads it lives in engine.ts. Nothing is sampled or copied: each character is a
// recipe of harmonics, noise and roughness written for this game.

export const ENGINE_CHARACTERS = ['four', 'turbo6', 'v8', 'flat4', 'kart'] as const;
export type EngineCharacter = typeof ENGINE_CHARACTERS[number];

export interface EngineSpec {
  /** Firing frequency (Hz) at idle and at the redline: the pitch the ear follows. */
  idleHz: number;
  redlineHz: number;
  /** Harmonic amplitudes (1st, 2nd, ...) of the low-rev wave and of the high-rev wave; the voice crossfades. */
  low: readonly number[];
  high: readonly number[];
  /** Half-order rumble (a sine an octave under the firing note), 0..1. */
  sub: number;
  /** How much that half-order beats the whole engine's loudness (the V8's lope), 0..1. */
  lump: number;
  /** Exhaust/intake noise pulsed at the firing rate, 0..1, and its band (Hz) from idle to redline. */
  exhaust: number;
  exhaustHz: readonly [number, number];
  /** Cents of slow wobble: an old engine is rougher. */
  rough: number;
  /** Low-pass cutoff (Hz) range: off-throttle at idle to full throttle at the redline. */
  bright: readonly [number, number];
  /** How hard full throttle drives the saturation, 0..3. */
  drive: number;
  /** Exhaust pops on a lift at high revs, 0..1. */
  crackle: number;
}

export const ENGINE_SPECS: Readonly<Record<EngineCharacter, EngineSpec>> = {
  // small revvy four: buzzy upper harmonics, high redline, a light rasp
  four: {
    idleHz: 30, redlineHz: 260,
    low: [1, 0.55, 0.32, 0.42, 0.18, 0.22, 0.1, 0.12],
    high: [0.35, 0.55, 0.6, 0.72, 0.6, 0.52, 0.46, 0.4, 0.34, 0.3, 0.24, 0.2],
    sub: 0.18, lump: 0.05, exhaust: 0.5, exhaustHz: [500, 2100], rough: 6,
    bright: [700, 5200], drive: 1.8, crackle: 0.6,
  },
  // smooth straight six: strong third order gives the rising howl, very little lope
  turbo6: {
    idleHz: 40, redlineHz: 330,
    low: [1, 0.28, 0.62, 0.2, 0.36, 0.14, 0.2],
    high: [0.45, 0.3, 0.75, 0.3, 0.62, 0.25, 0.5, 0.2, 0.38, 0.16],
    sub: 0.22, lump: 0.04, exhaust: 0.38, exhaustHz: [420, 1700], rough: 4,
    bright: [650, 4600], drive: 1.6, crackle: 0.45,
  },
  // big V8: deep, lumpy, lots of low harmonics and a heavy half-order burble
  v8: {
    idleHz: 36, redlineHz: 280,
    low: [1, 0.85, 0.55, 0.48, 0.32, 0.26, 0.16, 0.12],
    high: [0.65, 0.72, 0.62, 0.52, 0.42, 0.34, 0.26, 0.2, 0.16],
    sub: 0.55, lump: 0.45, exhaust: 0.55, exhaustHz: [260, 1200], rough: 9,
    bright: [450, 3400], drive: 2.4, crackle: 1,
  },
  // old air-cooled flat four: hollow odd harmonics, a clattery top, a low redline and a lot of rattle
  flat4: {
    idleHz: 32, redlineHz: 190,
    low: [1, 0.22, 0.72, 0.18, 0.5, 0.14, 0.36, 0.1],
    high: [0.5, 0.2, 0.62, 0.26, 0.55, 0.3, 0.48, 0.28, 0.4, 0.24],
    sub: 0.3, lump: 0.22, exhaust: 0.75, exhaustHz: [700, 2600], rough: 14,
    bright: [800, 3600], drive: 1.2, crackle: 0.3,
  },
  // the toy kart's little single cylinder: a high, light, buzzy two-stroke whine with a nasal rasp
  // (strong upper harmonics, almost no rumble or lope, a thin exhaust band and a sharp top)
  kart: {
    idleHz: 52, redlineHz: 340,
    low: [0.8, 0.7, 0.62, 0.55, 0.46, 0.4, 0.32, 0.28],
    high: [0.3, 0.42, 0.55, 0.62, 0.6, 0.56, 0.5, 0.44, 0.38, 0.32, 0.26, 0.22],
    sub: 0.05, lump: 0.02, exhaust: 0.42, exhaustHz: [900, 3200], rough: 10,
    bright: [1100, 6200], drive: 2, crackle: 0.15,
  },
};

const ENGINES: Readonly<Record<string, { character: EngineCharacter; turbo: boolean }>> = Object.freeze({
  // V8s (and the other big American and exotic engines, which share the deep lumpy voice)
  charger: { character: 'v8', turbo: false }, chevelle: { character: 'v8', turbo: false },
  mustang92: { character: 'v8', turbo: false }, mustanggt: { character: 'v8', turbo: false },
  corvette: { character: 'v8', turbo: false }, viper: { character: 'v8', turbo: false },
  fordgt: { character: 'v8', turbo: false }, f150: { character: 'v8', turbo: true }, slr: { character: 'v8', turbo: false },
  murcielago: { character: 'v8', turbo: false }, carreragt: { character: 'v8', turbo: false },
  m3gtr: { character: 'v8', turbo: false },
  // sixes: the turbo Japanese straight sixes and V6s, and the smooth European sixes
  supra: { character: 'turbo6', turbo: true }, r34: { character: 'turbo6', turbo: true },
  r34prata: { character: 'turbo6', turbo: true },
  r33: { character: 'turbo6', turbo: true }, r35: { character: 'turbo6', turbo: true },
  z350: { character: 'turbo6', turbo: false }, nsx: { character: 'turbo6', turbo: false },
  golf: { character: 'turbo6', turbo: false }, auditt: { character: 'turbo6', turbo: false },
  clio: { character: 'turbo6', turbo: false },
  // fours with a turbo
  eclipse95: { character: 'four', turbo: true }, evo7: { character: 'four', turbo: true },
  evo9: { character: 'four', turbo: true }, impreza: { character: 'four', turbo: true },
  s14: { character: 'four', turbo: true }, s15: { character: 'four', turbo: true },
  cobalt: { character: 'four', turbo: true },
  // old air-cooled Volkswagens
  fusca: { character: 'flat4', turbo: false }, kombi: { character: 'flat4', turbo: false },
  karmannghia: { character: 'flat4', turbo: false },
  // everything else (rx7, rx8, ae86, s2000, integra, the Brazilian hatches...) is a plain revvy four
});

const DEFAULT_ENGINE = Object.freeze({ character: 'four' as EngineCharacter, turbo: false });

/** The engine of a car of the catalogue; an unknown id gets a plain four. */
export function engineFor(carId: string): { character: EngineCharacter; turbo: boolean } {
  const e = typeof carId === 'string' && Object.hasOwn(ENGINES, carId) ? ENGINES[carId]! : DEFAULT_ENGINE;
  return { character: e.character, turbo: e.turbo };
}
