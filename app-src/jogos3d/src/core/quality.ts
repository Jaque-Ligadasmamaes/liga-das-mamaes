export type Tier = 'lite' | 'top';

export interface DeviceHints {
  coarsePointer: boolean;
  maxTouchPoints: number;
  deviceMemoryGB?: number;
  screenShortSidePx: number;
}

export interface TierSettings {
  tier: Tier;
  modelSuffix: 'lite' | 'top';
  pixelRatioCap: number;
  liveReflections: boolean;
  bloom: boolean;
  shadowMapSize: number;
  targetFps: number;
  /** Garage floor reflection target, as a fraction of the drawing buffer (0 = plain floor). */
  floorReflection: number;
}

const SETTINGS: Record<Tier, TierSettings> = {
  lite: {
    tier: 'lite',
    modelSuffix: 'lite',
    pixelRatioCap: 1.5,
    liveReflections: false,
    bloom: false,
    shadowMapSize: 0,
    targetFps: 30,
    floorReflection: 0.4,
  },
  top: {
    tier: 'top',
    modelSuffix: 'top',
    pixelRatioCap: 2,
    liveReflections: true,
    bloom: true,
    shadowMapSize: 2048,
    targetFps: 60,
    floorReflection: 0.6,
  },
};

export function detectTier(h: DeviceHints): Tier {
  const lowMemory = h.deviceMemoryGB !== undefined && h.deviceMemoryGB < 8;
  const smallScreen = h.screenShortSidePx < 700;
  if (h.coarsePointer || h.maxTouchPoints > 1 || lowMemory || smallScreen) return 'lite';
  return 'top';
}

export function resolveTier(pref: 'auto' | Tier, h: DeviceHints): TierSettings {
  const tier = pref === 'auto' ? detectTier(h) : pref;
  return { ...SETTINGS[tier] };
}

export function readDeviceHints(win: Window = window): DeviceHints {
  const coarsePointer =
    typeof win.matchMedia === 'function' ? win.matchMedia('(pointer: coarse)').matches : false;
  const deviceMemory = (win.navigator as { deviceMemory?: unknown }).deviceMemory;
  const hints: DeviceHints = {
    coarsePointer,
    maxTouchPoints: win.navigator.maxTouchPoints ?? 0,
    screenShortSidePx: Math.min(win.screen.width, win.screen.height),
  };
  if (typeof deviceMemory === 'number') hints.deviceMemoryGB = deviceMemory;
  return hints;
}

/** How much camera motion to show (shake, roll, streaks, blur): a quarter for prefers-reduced-motion. */
export function motionFactor(reducedMotion: boolean): number {
  return reducedMotion ? 0.25 : 1;
}

/** True when the device asks for less motion. */
export function prefersReducedMotion(win: Window = window): boolean {
  return typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
