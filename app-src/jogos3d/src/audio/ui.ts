// Menu and result sounds, synthesised on the shared context (no files): a tick when the carousel moves,
// a confirm on select, a back, a whoosh for the wipe, a slam for each result star and a fanfare for three.
// Each is rate-limited so a fast swipe or a held key never machine-guns.
import type { AudioHub } from './hub';

export type UiSoundName = 'tick' | 'confirm' | 'back' | 'whoosh' | 'star' | 'fanfare' | 'press';

/** True when `name` may play at `now` (ms): at least its own interval since it last played. */
export function createRateLimiter(minMs: Partial<Record<string, number>>, fallbackMs: number): (name: string, now: number) => boolean {
  const last = new Map<string, number>();
  return (name, now) => {
    const gap = minMs[name] ?? fallbackMs;
    const prev = last.get(name);
    if (prev !== undefined && now - prev < gap) return false;
    last.set(name, now);
    return true;
  };
}

const LIMITS: Record<UiSoundName, number> = { tick: 55, confirm: 180, back: 180, whoosh: 220, star: 120, fanfare: 800, press: 70 };

export interface UiSounds { play(name: UiSoundName): void }

export function createUiSounds(hub: AudioHub, now: () => number = () => performance.now()): UiSounds {
  const allow = createRateLimiter(LIMITS, 100);
  let noise: AudioBuffer | null = null;

  function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
    if (noise) return noise;
    const len = Math.floor(ctx.sampleRate * 0.5);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let seed = 7;
    for (let i = 0; i < len; i++) { seed = (seed * 16807) % 2147483647; d[i] = seed / 1073741823.5 - 1; }
    return noise;
  }

  /** One enveloped oscillator note. */
  function tone(ctx: BaseAudioContext, out: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, dur: number, peak: number): void {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.02);
  }

  /** A burst of filtered noise (whoosh, impact). */
  function hiss(ctx: BaseAudioContext, out: AudioNode, t: number, type: BiquadFilterType, f0: number, f1: number, dur: number, peak: number, q = 1): void {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    const f = ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(out);
    src.start(t); src.stop(t + dur + 0.02);
  }

  return {
    play(name) {
      if (!hub.unlocked || !allow(name, now())) return;
      const ctx = hub.context();
      const out = hub.output();
      if (!ctx || !out) return;
      try {
        const t = ctx.currentTime + 0.005;
        switch (name) {
          case 'tick': tone(ctx, out, t, 'square', 2200, 1600, 0.035, 0.07); break;
          case 'press': tone(ctx, out, t, 'triangle', 520, 380, 0.06, 0.12); break;
          case 'confirm':
            tone(ctx, out, t, 'sawtooth', 440, 660, 0.09, 0.09);
            tone(ctx, out, t + 0.07, 'square', 880, 1320, 0.16, 0.08);
            hiss(ctx, out, t, 'bandpass', 900, 4000, 0.18, 0.12, 0.8);
            break;
          case 'back':
            tone(ctx, out, t, 'triangle', 700, 330, 0.14, 0.14);
            break;
          case 'whoosh': hiss(ctx, out, t, 'bandpass', 500, 3200, 0.28, 0.16, 1.4); break;
          case 'star':
            tone(ctx, out, t, 'sine', 140, 45, 0.22, 0.5);          // the slam
            hiss(ctx, out, t, 'lowpass', 3000, 400, 0.12, 0.2);
            tone(ctx, out, t + 0.02, 'triangle', 1568, 1568, 0.35, 0.09); // a bright ring
            tone(ctx, out, t + 0.02, 'sine', 2349, 2349, 0.3, 0.05);
            break;
          case 'fanfare':
            [523, 659, 784, 1047].forEach((f, i) => tone(ctx, out, t + i * 0.09, 'square', f, f, 0.22, 0.07));
            tone(ctx, out, t + 0.36, 'sawtooth', 1047, 1047, 0.5, 0.06);
            break;
        }
      } catch { /* a closed context: silent */ }
    },
  };
}

// One instance for the whole game, set by main once the hub exists; silent until then (and in tests).
let current: UiSounds | null = null;
export function setUiSounds(s: UiSounds | null): void { current = s; }
export function uiSound(name: UiSoundName): void { current?.play(name); }
