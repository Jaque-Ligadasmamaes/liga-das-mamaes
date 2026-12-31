// Synthesized race sound (Web Audio): a layered engine, tyres, wind, nitro, pops and beeps. Nothing is
// sampled. Sound is optional everywhere: with no AudioContext, a blocked autoplay or any node error,
// the race runs silently.
//
// The engine voice (one per race) is built once and only retuned per frame:
//   two oscillators with custom harmonic tables (a low-rev wave and a high-rev wave, crossfaded with the
//   revs), a half-order sub that also beats the loudness (the V8 lope), a detuned copy and a slow wobble
//   for roughness, all through a saturator driven by the throttle and a low-pass that opens with load;
//   exhaust noise pulsed at the firing rate; a turbo/nitro whine, a nitro roar; wind and tyre roar that
//   grow with road speed. Events add one-shots: a torque dip and a blow-off hiss on a gear change, pops
//   on a lift at high revs, a doppler pass-by when a rival goes past.
import { ENGINE_SPECS, type EngineCharacter, type EngineSpec } from './characters';

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0); // NaN -> 0

export interface EngineVoice {
  fire: number;      // firing frequency, Hz
  low: number;       // gain of the low-rev wave
  high: number;      // gain of the high-rev wave
  sub: number;       // gain of the half-order sine
  lump: number;      // depth of the loudness beat at the half order
  exhaust: number;   // pulsed exhaust noise
  exhaustHz: number;
  cutoff: number;    // low-pass, Hz
  drive: number;     // saturation pre-gain, 1 = clean-ish
  level: number;     // engine loudness
  whine: number;     // turbo whistle / nitro whine
  whineHz: number;
  roar: number;      // nitro roar (noise)
  wind: number;
  road: number;      // tyre roar on the asphalt
  roadHz: number;
}

export function newEngineVoice(): EngineVoice {
  return {
    fire: 0, low: 0, high: 0, sub: 0, lump: 0, exhaust: 0, exhaustHz: 0, cutoff: 0, drive: 1, level: 0,
    whine: 0, whineHz: 0, roar: 0, wind: 0, road: 0, roadHz: 0,
  };
}

/**
 * Every number the engine synth needs, from the revs (0..1), the gear, the nitro, the throttle (0..1,
 * the load) and the road speed (0..1 of the car's top). Pure; writes into `out` so a frame allocates
 * nothing.
 */
export function engineVoice(
  spec: EngineSpec, turbo: boolean, rpm: number, gear: number, nitro: boolean, throttle: number, speed: number,
  out: EngineVoice = newEngineVoice(),
): EngineVoice {
  const r = clamp01(rpm);
  const th = clamp01(throttle);
  const sp = clamp01(speed);
  const g = Number.isFinite(gear) ? Math.min(6, Math.max(1, Math.floor(gear))) : 1;
  const n = nitro ? 1 : 0;
  out.fire = spec.idleHz + (spec.redlineHz - spec.idleHz) * r;
  out.low = 0.5 * (1 - 0.5 * r);
  out.high = 0.1 + 0.42 * r * (0.55 + 0.45 * th);
  out.sub = spec.sub * 0.6 * (1 - 0.45 * r);
  out.exhaust = spec.exhaust * (0.3 + 0.7 * th) * (0.45 + 0.55 * r);
  out.exhaustHz = spec.exhaustHz[0] + (spec.exhaustHz[1] - spec.exhaustHz[0]) * r;
  // higher gears pull harder (more load): a touch brighter
  const load = th * (0.9 + 0.02 * g);
  out.cutoff = spec.bright[0] + (spec.bright[1] - spec.bright[0]) * (0.2 + 0.8 * r) * (0.3 + 0.7 * load) + 900 * n;
  out.drive = 1 + spec.drive * th * (0.45 + 0.55 * r) + 0.6 * n;
  out.level = 0.2 + 0.14 * r + 0.06 * th + 0.04 * n;
  out.lump = Math.min(out.level, spec.lump * out.level * (1 - 0.55 * r));
  out.whine = (turbo ? 0.02 * th * r * r : 0) + 0.04 * n;
  out.whineHz = 1300 + 2600 * r + 800 * n;
  out.roar = n * (0.07 + 0.05 * r);
  out.wind = 0.15 * sp * sp;
  out.road = sp > 0.01 ? 0.03 + 0.08 * sp : 0;
  out.roadHz = 150 + 450 * sp;
  return out;
}

/** The foot came off at high revs: time for a few exhaust pops. */
export function isLiftOff(prevThrottle: number, throttle: number, rpm: number): boolean {
  return prevThrottle >= 0.6 && throttle <= 0.25 && rpm >= 0.55;
}

/**
 * A rival crossing the line through the player (along: metres ahead of the player, before and after;
 * lateral: metres to the left). Returns the side it went past on (1 left, -1 right), or 0.
 */
export function passBySide(prevAlong: number, along: number, lateral: number): -1 | 0 | 1 {
  if (!Number.isFinite(prevAlong) || !Number.isFinite(along) || !Number.isFinite(lateral)) return 0;
  if (Math.sign(prevAlong) === Math.sign(along) || Math.abs(prevAlong - along) > 20 || Math.abs(lateral) > 12) return 0;
  return lateral >= 0 ? 1 : -1;
}

export type BeepKind = 'light' | 'go' | 'perfect' | 'star';
export type KnockKind = 'wood' | 'pin' | 'card' | 'plastic';
/** At most KNOCK_MAX knocks start within any KNOCK_WINDOW_S. */
export const KNOCK_MAX = 4;
export const KNOCK_WINDOW_S = 0.12;

export interface RaceAudio {
  start(): void;
  /** Ends the sound for good: call once, when the race is disposed. An own context is closed. */
  stop(): void;
  /** Pause: the sound sleeps and can wake again with resume(). */
  suspend(): void;
  /** Wakes a suspended sound; also unlocks the sound when called inside a tap (iOS). */
  resume(): void;
  /**
   * Engine state each frame: revs 0..1, gear, nitro, and optionally the throttle 0..1 (the load:
   * brightness, pops on a lift; default 1) and the road speed 0..1 of the car's top (wind, tyres; default 0).
   */
  update(rpm: number, gear: number, nitro: boolean, throttle?: number, speed?: number): void;
  beep(kind: BeepKind): void;
  setVolume(v: number): void; // 0..1
  /** Tyre squeal (drift): filtered noise whose loudness follows `amount` 0..1. Optional; silent without sound. */
  squeal?(amount: number): void;
  /** Nitro lighting up: a rising rush of noise. Optional; silent without sound. */
  whoosh?(): void;
  /** A knock against a barrier, `power` 0..1. Optional; silent without sound. */
  thud?(power: number): void;
  /** A rival going past on `side` (1 left, -1 right), `strength` 0..1 how fast/close. Optional. */
  passBy?(side: number, strength: number, character?: EngineCharacter): void;
  /** A coin picked up: a bright two-note blip. Optional. */
  blip?(): void;
  /** A jump: a springy rising "boing". Optional. */
  boing?(): void;
  /** Something is coming at the player, `near` 0..1: a short two-note call, higher as it gets closer. Optional. */
  alarm?(near: number): void;
  /** A wind-up toy mouse let go: a quick run of squeaks. Optional. */
  squeak?(): void;
  /**
   * A toy piece knocked over, `power` 0..1: a wooden clack, a bowling pin's strike, a cardboard thump or
   * a plastic tick. Rate-limited: a hundred pieces falling at once make a handful of voices. Optional.
   */
  knock?(kind: KnockKind, power: number): void;
  /** Persistent nodes of the engine voice (for the budget check); 0 before start. Optional. */
  nodeCount?(): number;
}

/** A context owned by someone else (the shared music+race context): plays into `output()`, never closes it. */
export interface SharedOutput {
  context(): BaseAudioContext | null;
  output(): AudioNode | null;
}

export interface RaceAudioOptions {
  engine?: { character: EngineCharacter; turbo: boolean };
  shared?: SharedOutput;
  /** Lite tier: fewer nodes (no detuned copy, no wobble, no oversampling). */
  lite?: boolean;
}

/** Gear tops (m/s) of the street car's six-speed box. */
const GEAR_TOPS = [13, 22, 31, 40, 49, 62] as const;

/**
 * The street car's engine for a road speed: the gear it is in and how far up that gear's revs it is
 * (0..1), lifted a little by the throttle. The pitch falls at each change up, as in a real car.
 */
export function gearFor(speed: number, throttle: number): { gear: number; rpm: number } {
  const v = Math.max(0, Number.isFinite(speed) ? speed : 0);
  const t = clamp01(throttle);
  let gear = GEAR_TOPS.findIndex((top) => v < top) + 1;
  if (gear === 0) gear = GEAR_TOPS.length;
  const lo = gear === 1 ? 0 : GEAR_TOPS[gear - 2]!, hi = GEAR_TOPS[gear - 1]!;
  const within = clamp01((v - lo) / (hi - lo));
  return { gear, rpm: clamp01((0.32 + 0.6 * within) * (0.88 + 0.12 * t)) };
}

/** Squeal loudness and pitch for a smoke amount 0..1: silent below a whisper, never louder than the engine. */
export function squealParams(amount: number): { gain: number; freq: number } {
  const a = clamp01(amount);
  return { gain: a < 0.05 ? 0 : 0.32 * a ** 1.4, freq: 1500 + 900 * a };
}

const BEEP_HZ: Record<BeepKind, number> = { light: 440, go: 880, perfect: 1320, star: 1760 };
const BEEP_SECONDS = 0.16;
const TC = 0.03;          // smoothing of the per-frame targets
const CRACKLE_GAP_S = 1.1;
const PASS_GAP_S = 0.35;

const SILENT: RaceAudio = Object.freeze({
  start() {},
  stop() {},
  suspend() {},
  resume() {},
  update() {},
  beep() {},
  setVolume() {},
  squeal() {},
  whoosh() {},
  thud() {},
  passBy() {},
  blip() {},
  boing() {},
  alarm() {},
  squeak() {},
  knock() {},
  nodeCount: () => 0,
});

export function defaultContextClass(): typeof AudioContext | undefined {
  const g = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  return g.AudioContext ?? g.webkitAudioContext;
}

/** White noise from a fixed seed, `seconds` long, or null when the context cannot make buffers. */
export function makeNoise(ctx: BaseAudioContext, seconds: number, seed: number): AudioBuffer | null {
  try {
    const buffer = ctx.createBuffer(1, Math.max(1, Math.round(ctx.sampleRate * seconds)), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let s = seed | 0 || 1;
    for (let i = 0; i < data.length; i++) {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      data[i] = ((s >>> 0) / 4294967296) * 2 - 1;
    }
    return buffer;
  } catch {
    return null;
  }
}

/** A soft saturation curve (tanh), made once per voice. */
function saturationCurve(): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const k = 1.6, norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / norm;
  }
  return curve;
}

/** A periodic wave from harmonic amplitudes, or null when the context cannot make one. */
function harmonicWave(ctx: BaseAudioContext, amps: readonly number[]): PeriodicWave | null {
  try {
    const real = new Float32Array(amps.length + 1);
    const imag = new Float32Array(amps.length + 1);
    amps.forEach((a, i) => { imag[i + 1] = a; });
    return ctx.createPeriodicWave(real, imag);
  } catch {
    return null;
  }
}

interface Layer { filter: BiquadFilterNode; gain: GainNode }

interface Voice {
  ctx: BaseAudioContext;
  own: boolean;                     // our own context: closed on stop
  nodes: number;
  sources: AudioScheduledSourceNode[];
  master: GainNode;
  pre: GainNode;
  lowpass: BiquadFilterNode;
  shift: GainNode;
  engine: GainNode;
  oscLow: OscillatorNode; oscHigh: OscillatorNode; oscSub: OscillatorNode; oscDet: OscillatorNode | null;
  gLow: GainNode; gHigh: GainNode; gSub: GainNode; gLump: GainNode;
  exhaust: (Layer & { mod: GainNode }) | null;
  wind: Layer | null; road: Layer | null; roar: Layer | null;
  whine: { osc: OscillatorNode; gain: GainNode } | null;
  noise: AudioBuffer | null;
  waves: Map<EngineCharacter, PeriodicWave | null>;
  squeal?: { source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } | null; // null: unavailable
}

export function createRaceAudio(
  volume: number, Ctx: typeof AudioContext | undefined = defaultContextClass(), opts: RaceAudioOptions = {},
): RaceAudio {
  const shared = opts.shared ?? null;
  if (!shared && typeof Ctx !== 'function') return SILENT;
  const ContextClass = Ctx;
  const engine = opts.engine ?? { character: 'four' as EngineCharacter, turbo: false };
  const spec = ENGINE_SPECS[engine.character] ?? ENGINE_SPECS.four;
  const lite = opts.lite ?? false;

  let level = clamp01(volume);
  let voice: Voice | null = null;
  let dead = false;      // stopped, or the context failed: every call is a no-op from here on
  let muted = false;     // shared context paused: our voice is silent, the context runs on
  const p = newEngineVoice();
  let lastGear = 0, lastThrottle = 0, lastRpm = 0, lastCrackle = -9, lastPass = -9;
  const knockTimes = new Float64Array(KNOCK_MAX);
  let knockAt = 0, knockCount = 0;
  let seed = 0x9e3779b9;
  const rnd = (): number => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

  // Any Web Audio failure turns the sound off for good instead of reaching the race loop.
  const safely = (fn: () => void): void => {
    try {
      fn();
    } catch {
      kill();
    }
  };

  function kill(): void {
    dead = true;
    const v = voice;
    voice = null;
    if (!v) return;
    for (const src of v.sources) {
      try { src.stop(); } catch { /* never started */ }
    }
    try { v.squeal?.source.stop(); } catch { /* never started */ }
    if (v.own) {
      try {
        void Promise.resolve((v.ctx as AudioContext).close()).catch(() => {});
      } catch { /* already closed */ }
    } else {
      try { v.master.disconnect(); } catch { /* already gone */ }
    }
  }

  function build(): Voice | null {
    let ctx: BaseAudioContext;
    let out: AudioNode;
    if (shared) {
      const c = shared.context(), o = shared.output();
      if (!c || !o) return null;   // no shared sound yet: try again at the next start
      ctx = c; out = o;
    } else {
      ctx = new ContextClass!();
      out = ctx.destination;
    }
    let nodes = 0;
    const count = <T>(node: T): T => { nodes++; return node; };
    const gain = (value: number): GainNode => { const g = count(ctx.createGain()); g.gain.value = value; return g; };
    const filter = (type: BiquadFilterType, freq: number, q: number): BiquadFilterNode => {
      const f = count(ctx.createBiquadFilter()); f.type = type; f.frequency.value = freq; f.Q.value = q; return f;
    };
    const v = { ctx, own: !shared, nodes: 0, sources: [] as AudioScheduledSourceNode[], waves: new Map() } as unknown as Voice;
    voice = v; // registered first, so a failure below still closes the context
    v.master = gain(level);
    v.master.connect(out);
    v.engine = gain(0);
    v.engine.connect(v.master);
    v.shift = gain(1);
    v.shift.connect(v.engine);
    v.lowpass = filter('lowpass', spec.bright[0], 0.9);
    v.lowpass.connect(v.shift);
    v.pre = gain(1);
    let shaper: WaveShaperNode | null = null;
    try {
      shaper = count(ctx.createWaveShaper());
      shaper.curve = saturationCurve();
      shaper.oversample = lite ? 'none' : '2x';
      v.pre.connect(shaper);
      shaper.connect(v.lowpass);
    } catch {
      v.pre.connect(v.lowpass); // no saturator: clean but still an engine
    }

    const lowWave = harmonicWave(ctx, spec.low), highWave = harmonicWave(ctx, spec.high);
    v.waves.set(engine.character, lowWave);
    const osc = (wave: PeriodicWave | null, fallback: OscillatorType, freq: number): OscillatorNode => {
      const o = count(ctx.createOscillator());
      if (wave) o.setPeriodicWave(wave); else o.type = fallback;
      o.frequency.value = freq;
      v.sources.push(o);
      return o;
    };
    engineVoice(spec, engine.turbo, 0, 1, false, 0, 0, p);
    v.gLow = gain(p.low); v.gHigh = gain(p.high); v.gSub = gain(p.sub); v.gLump = gain(p.lump);
    v.oscLow = osc(lowWave, 'sawtooth', p.fire);
    v.oscHigh = osc(highWave, 'square', p.fire);
    v.oscSub = osc(null, 'sine', p.fire / 2);
    v.oscLow.connect(v.gLow); v.oscHigh.connect(v.gHigh); v.oscSub.connect(v.gSub);
    v.gLow.connect(v.pre); v.gHigh.connect(v.pre); v.gSub.connect(v.pre);
    v.oscSub.connect(v.gLump);
    v.gLump.connect(v.engine.gain);   // the half order beats the loudness: the lope
    v.oscDet = null;
    if (!lite) {
      // a second bank, a few cents off, beats against the first; a slow wobble keeps it alive
      v.oscDet = osc(lowWave, 'sawtooth', p.fire);
      v.oscDet.detune.value = spec.rough * 1.5;
      v.oscDet.connect(v.gLow);
      const wobble = osc(null, 'triangle', 5.3);
      const depth = gain(spec.rough);
      wobble.connect(depth);
      depth.connect(v.oscLow.detune); depth.connect(v.oscHigh.detune); depth.connect(v.oscSub.detune);
    }
    v.engine.gain.value = p.level;

    // noise layers from one looping source
    v.exhaust = v.wind = v.road = v.roar = null;
    v.noise = makeNoise(ctx, 1, 0x2545f491);
    if (v.noise && typeof ctx.createBufferSource === 'function') {
      try {
        const src = count(ctx.createBufferSource());
        src.buffer = v.noise;
        src.loop = true;
        v.sources.push(src);
        const ex = { filter: filter('bandpass', p.exhaustHz, 1.1), gain: gain(0), mod: gain(0) };
        src.connect(ex.filter); ex.filter.connect(ex.gain); ex.gain.connect(v.shift);
        v.oscLow.connect(ex.mod); ex.mod.connect(ex.gain.gain);   // pulsed at the firing rate
        v.exhaust = ex;
        const layer = (type: BiquadFilterType, freq: number, q: number): Layer => {
          const l = { filter: filter(type, freq, q), gain: gain(0) };
          src.connect(l.filter); l.filter.connect(l.gain); l.gain.connect(v.master);
          return l;
        };
        v.wind = layer('bandpass', 900, 0.45);
        v.road = layer('lowpass', 150, 0.7);
        v.roar = layer('bandpass', 1300, 0.7);
      } catch { /* the engine goes on without its noise */ }
    }
    try {
      const w = osc(null, 'triangle', p.whineHz);
      const wg = gain(0);
      w.connect(wg); wg.connect(v.master);
      v.whine = { osc: w, gain: wg };
    } catch { v.whine = null; }

    for (const src of v.sources) src.start();
    v.nodes = nodes;
    return v;
  }

  /** The squeal voice, built on first use; a context without noise support just has no squeal. */
  function squealVoice(v: Voice): Voice['squeal'] {
    if (v.squeal !== undefined) return v.squeal;
    v.squeal = null;
    try {
      const ctx = v.ctx;
      const buffer = v.noise ?? makeNoise(ctx, 0.5, 0x2545f491);
      if (!buffer) return null;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = squealParams(0).freq;
      filter.Q.value = 7;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(v.master);
      source.start();
      v.squeal = { source, filter, gain };
    } catch {
      v.squeal = null;
    }
    return v.squeal;
  }

  function noiseOf(v: Voice): AudioBuffer | null {
    if (v.noise === undefined) v.noise = makeNoise(v.ctx, 1, 0x1b873593);
    return v.noise;
  }

  /** A one-shot burst of filtered noise starting `delay` seconds from now. */
  function burst(type: BiquadFilterType, from: number, to: number, peak: number, seconds: number, delay = 0): void {
    const v = voice;
    if (dead || !v || muted) return;
    const buffer = noiseOf(v);
    if (!buffer) return;
    try {
      const t = v.ctx.currentTime + delay;
      const src = v.ctx.createBufferSource();
      src.buffer = buffer;
      const filter = v.ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.setValueAtTime(from, t);
      filter.frequency.exponentialRampToValueAtTime(to, t + seconds);
      const env = v.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(peak, t + seconds * 0.25);
      env.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      src.connect(filter);
      filter.connect(env);
      env.connect(v.master);
      src.start(t, rnd() * 0.5);
      src.stop(t + seconds);
    } catch { /* polish only */ }
  }

  /** A short synth note gliding through `steps` ([Hz, at seconds]), optionally with a vibrato (Hz). */
  function tone(type: OscillatorType, steps: Array<[number, number]>, peak: number, seconds: number, wobble = 0): void {
    const v = voice;
    if (dead || !v || muted) return;
    try {
      const t = v.ctx.currentTime;
      const osc = v.ctx.createOscillator();
      osc.type = type;
      steps.forEach(([hz, at], i) => {
        if (i === 0) osc.frequency.setValueAtTime(hz, t + at);
        else osc.frequency.exponentialRampToValueAtTime(hz, t + at);
      });
      const env = v.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(peak, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      osc.connect(env);
      env.connect(v.master);
      let lfo: OscillatorNode | null = null;
      if (wobble > 0) {
        lfo = v.ctx.createOscillator();
        lfo.frequency.value = wobble;
        const depth = v.ctx.createGain();
        depth.gain.value = 40;
        lfo.connect(depth);
        depth.connect(osc.frequency);
        lfo.start(t);
        lfo.stop(t + seconds);
      }
      osc.start(t);
      osc.stop(t + seconds);
    } catch { /* polish only */ }
  }

  /** Exhaust pops: a few short dark cracks at random over the next half second. */
  function crackle(v: Voice, amount: number): void {
    const t = v.ctx.currentTime;
    if (amount <= 0 || t - lastCrackle < CRACKLE_GAP_S) return;
    lastCrackle = t;
    const pops = 2 + Math.round(amount * (2 + rnd() * 3));
    for (let i = 0; i < pops; i++) {
      burst('lowpass', 2400 + rnd() * 1800, 300, (0.16 + rnd() * 0.22) * amount, 0.035 + rnd() * 0.04, 0.04 + rnd() * 0.6);
    }
  }

  /** A gear change: the torque drops for a moment; a turbo vents with a hiss, anything else pops once. */
  function shiftUp(v: Voice): void {
    const t = v.ctx.currentTime;
    const g = v.shift.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(1, t);
    g.linearRampToValueAtTime(0.3, t + 0.045);
    g.linearRampToValueAtTime(1, t + 0.2);
    if (engine.turbo) {
      burst('highpass', 3400, 1300, 0.12, 0.38);   // blow-off "pssh"
      burst('bandpass', 5200, 2600, 0.05, 0.22, 0.03);
    } else if (spec.crackle > 0.4) {
      burst('lowpass', 2600, 400, 0.18 * spec.crackle, 0.05, 0.05);
    }
  }

  function retune(v: Voice, nitro: boolean): void {
    const t = v.ctx.currentTime;
    const set = (param: AudioParam, value: number, tc = TC): void => { param.setTargetAtTime(value, t, tc); };
    set(v.oscLow.frequency, p.fire);
    set(v.oscHigh.frequency, p.fire);
    set(v.oscSub.frequency, p.fire / 2);
    if (v.oscDet) set(v.oscDet.frequency, p.fire);
    set(v.gLow.gain, p.low, 0.05);
    set(v.gHigh.gain, p.high, 0.05);
    set(v.gSub.gain, p.sub, 0.05);
    set(v.gLump.gain, p.lump, 0.05);
    set(v.pre.gain, 0.45 * p.drive, 0.05);
    set(v.lowpass.frequency, p.cutoff, 0.05);
    set(v.engine.gain, p.level, 0.05);
    if (v.exhaust) {
      set(v.exhaust.filter.frequency, p.exhaustHz);
      set(v.exhaust.gain.gain, 0.9 * p.exhaust, 0.05);
      set(v.exhaust.mod.gain, 0.9 * p.exhaust, 0.05);
    }
    if (v.wind) set(v.wind.gain.gain, p.wind, 0.1);
    if (v.road) {
      set(v.road.gain.gain, p.road, 0.1);
      set(v.road.filter.frequency, p.roadHz, 0.1);
    }
    if (v.roar) set(v.roar.gain.gain, p.roar, nitro ? 0.08 : 0.25);
    if (v.whine) {
      set(v.whine.gain.gain, p.whine, nitro ? 0.12 : 0.3);
      set(v.whine.osc.frequency, p.whineHz, 0.25);   // spools up slowly
    }
  }

  return {
    start() {
      if (dead || voice) return;
      safely(() => {
        const v = build();
        if (!v) return;
        // Autoplay policy: outside a user gesture resume() rejects and the race stays silent.
        const ac = v.ctx as AudioContext;
        if (ac.state === 'suspended' && typeof ac.resume === 'function') void Promise.resolve(ac.resume()).catch(() => {});
      });
    },
    stop() {
      if (dead) return;
      kill();
    },
    suspend() {
      const v = voice;
      if (dead || !v) return;
      try {
        if (v.own) void Promise.resolve((v.ctx as AudioContext).suspend()).catch(() => {});
        else {
          muted = true;
          v.master.gain.setTargetAtTime(0, v.ctx.currentTime, 0.03);
        }
      } catch { /* a closed or odd context: the race just stays as it is */ }
    },
    resume() {
      const v = voice;
      if (dead || !v) return;
      try {
        if (!v.own && muted) {
          muted = false;
          v.master.gain.setTargetAtTime(level, v.ctx.currentTime, 0.03);
        }
        const ac = v.ctx as AudioContext;
        if (typeof ac.resume === 'function') void Promise.resolve(ac.resume()).catch(() => {});
      } catch { /* outside a gesture or closed: silent */ }
    },
    update(rpm, gear, nitro, throttle = 1, speed = 0) {
      const v = voice;
      if (dead || !v) return;
      safely(() => {
        engineVoice(spec, engine.turbo, rpm, gear, nitro, throttle, speed, p);
        const g = Number.isFinite(gear) ? Math.floor(gear) : 1;
        const th = clamp01(throttle), r = clamp01(rpm);
        if (!muted) {
          if (lastGear > 0 && g > lastGear) shiftUp(v);
          if (isLiftOff(lastThrottle, th, lastRpm)) crackle(v, spec.crackle);
        }
        lastGear = g; lastThrottle = th; lastRpm = r;
        retune(v, nitro);
      });
    },
    beep(kind) {
      const v = voice;
      if (dead || !v) return;
      safely(() => {
        const t = v.ctx.currentTime;
        const osc = v.ctx.createOscillator();
        const env = v.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = BEEP_HZ[kind];
        env.gain.setValueAtTime(0.5, t);
        env.gain.exponentialRampToValueAtTime(0.001, t + BEEP_SECONDS);
        osc.connect(env);
        env.connect(v.master);
        osc.start(t);
        osc.stop(t + BEEP_SECONDS);
      });
    },
    squeal(amount) {
      const v = voice;
      if (dead || !v) return;
      const { gain, freq } = squealParams(amount);
      if (gain === 0 && !v.squeal) return; // nothing to say yet: do not build the voice
      const sq = squealVoice(v);
      if (!sq) return;
      try {
        const t = v.ctx.currentTime;
        sq.gain.gain.setTargetAtTime(gain, t, 0.05);
        sq.filter.frequency.setTargetAtTime(freq, t, 0.05);
      } catch { /* the squeal is polish: the engine keeps going */ }
    },
    whoosh() {
      burst('bandpass', 400, 3200, 0.5, 0.9);
    },
    blip() {
      // two quick bright notes, a fifth apart
      tone('triangle', [[1318, 0], [1976, 0.06]], 0.22, 0.16);
    },
    boing() {
      // a spring: a pitch that leaps up with a wobble
      tone('sine', [[220, 0], [620, 0.12], [480, 0.2], [560, 0.28]], 0.3, 0.34, 18);
    },
    alarm(near) {
      const k = 1 + 0.35 * clamp01(near);
      tone('square', [[740 * k, 0], [740 * k, 0.07], [988 * k, 0.08]], 0.07 + 0.05 * clamp01(near), 0.17);
    },
    squeak() {
      tone('triangle', [[1500, 0], [2300, 0.05], [1600, 0.1], [2500, 0.16], [1700, 0.22], [2600, 0.28]], 0.16, 0.34);
    },
    thud(power) {
      const pw = clamp01(power);
      if (pw <= 0) return;
      burst('lowpass', 900, 120, 0.25 + 0.5 * pw, 0.25);
    },
    knock(kind, power) {
      const v = voice;
      if (dead || !v || muted) return;
      const pw = clamp01(power);
      if (pw <= 0) return;
      const t = v.ctx.currentTime;
      // a ring of the last few start times: a collapse is a rattle of a few voices, not a hundred
      if (knockCount >= KNOCK_MAX && t - knockTimes[knockAt]! < KNOCK_WINDOW_S) return;
      knockTimes[knockAt] = t;
      knockAt = (knockAt + 1) % KNOCK_MAX;
      knockCount++;
      const j = 0.92 + rnd() * 0.16; // no two clacks the same
      switch (kind) {
        case 'wood': // a hollow block-on-block clack
          tone('triangle', [[(760 + 360 * pw) * j, 0], [520 * j, 0.05]], 0.16 + 0.2 * pw, 0.08);
          burst('bandpass', 2600 * j, 1300, 0.1 + 0.18 * pw, 0.05);
          break;
        case 'pin': // a bright ringing strike
          tone('sine', [[1480 * j, 0], [1180 * j, 0.18]], 0.16 + 0.16 * pw, 0.24);
          burst('highpass', 3200, 1800, 0.1 + 0.15 * pw, 0.07);
          break;
        case 'card': // a dull cardboard thump
          burst('lowpass', 760 * j, 150, 0.25 + 0.3 * pw, 0.16);
          break;
        default: // a light plastic tick
          tone('triangle', [[2100 * j, 0], [1600 * j, 0.04]], 0.08 + 0.1 * pw, 0.05);
      }
    },
    passBy(side, strength, character) {
      const v = voice;
      if (dead || !v || muted) return;
      const t = v.ctx.currentTime;
      if (t - lastPass < PASS_GAP_S) return;
      lastPass = t;
      const k = clamp01(strength);
      const c = character && ENGINE_SPECS[character] ? character : engine.character;
      const s = ENGINE_SPECS[c];
      try {
        let wave = v.waves.get(c);
        if (wave === undefined) { wave = harmonicWave(v.ctx, s.low); v.waves.set(c, wave); }
        const f = s.idleHz + (s.redlineHz - s.idleHz) * (0.6 + 0.25 * rnd());
        const shift = 0.06 + 0.1 * k;   // doppler: higher coming, lower going
        const dur = 0.9;
        const osc = v.ctx.createOscillator();
        if (wave) osc.setPeriodicWave(wave); else osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f * (1 + shift), t);
        osc.frequency.setValueAtTime(f * (1 + shift), t + 0.22);
        osc.frequency.exponentialRampToValueAtTime(f * (1 - shift), t + 0.42);
        const lp = v.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(2600, t);
        lp.frequency.exponentialRampToValueAtTime(700, t + dur);
        const env = v.ctx.createGain();
        env.gain.setValueAtTime(0.0001, t);
        env.gain.exponentialRampToValueAtTime(0.12 + 0.16 * k, t + 0.28);
        env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(lp);
        lp.connect(env);
        let tail: AudioNode = env;
        if (typeof v.ctx.createStereoPanner === 'function') {
          const pan = v.ctx.createStereoPanner();
          pan.pan.setValueAtTime(0.7 * Math.sign(side || 1), t);
          pan.pan.linearRampToValueAtTime(0.25 * Math.sign(side || 1), t + dur);
          env.connect(pan);
          tail = pan;
        }
        tail.connect(v.master);
        osc.start(t);
        osc.stop(t + dur);
      } catch { /* polish only */ }
      burst('bandpass', 1800, 500, 0.1 + 0.12 * k, 0.6, 0.12);
    },
    nodeCount() {
      return voice?.nodes ?? 0;
    },
    setVolume(next) {
      level = clamp01(next);
      const v = voice;
      if (dead || !v) return;
      safely(() => {
        if (!muted) v.master.gain.value = level;
      });
    },
  };
}
