// One AudioContext for the whole game (music and race sound), made on demand:
//
//   music bus ─┐
//              ├─ volume ─ limiter ─ speakers
//   race bus  ─┘
//
// iOS Safari only lets a context make sound once it was resumed inside a user gesture: unlock() is
// called from the first pointerdown/keydown. A hidden page suspends the context (no sound, no CPU).
// With no Web Audio at all everything here is a silent no-op.
import { defaultContextClass, type SharedOutput } from './engine';

export interface AudioHub extends SharedOutput {
  /** Where the music plays (null without sound). */
  music(): AudioNode | null;
  /** Call inside a user gesture: makes the context if needed and wakes it. */
  unlock(): void;
  /** True once a gesture has woken the sound. */
  readonly unlocked: boolean;
  setVolume(v: number): void;
  /** Page hidden: the context sleeps; shown again: it wakes (only after a first gesture). */
  setHidden(hidden: boolean): void;
}

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);

interface Graph { ctx: BaseAudioContext; master: GainNode; music: GainNode; sfx: GainNode }

export function createAudioHub(
  volume: number, Ctx: typeof AudioContext | undefined = defaultContextClass(), opts: { context?: BaseAudioContext } = {},
): AudioHub {
  let level = clamp01(volume);
  let graph: Graph | null = null;
  let failed = false;
  let unlocked = false;
  let hidden = false;

  function make(): Graph | null {
    if (graph || failed) return graph;
    try {
      const ctx = opts.context ?? (typeof Ctx === 'function' ? new Ctx() : null);
      if (!ctx) { failed = true; return null; }
      const master = ctx.createGain();
      master.gain.value = level;
      // a fast, hard compressor as a safety limiter: music and engine together never clip
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.2;
      master.connect(limiter);
      limiter.connect(ctx.destination);
      const music = ctx.createGain();
      const sfx = ctx.createGain();
      music.connect(master);
      sfx.connect(master);
      graph = { ctx, master, music, sfx };
    } catch {
      failed = true;
      graph = null;
    }
    return graph;
  }

  const wake = (g: Graph): void => {
    const ac = g.ctx as AudioContext;
    try {
      if (typeof ac.resume === 'function') void Promise.resolve(ac.resume()).catch(() => {});
    } catch { /* closed: silent */ }
  };

  return {
    context: () => make()?.ctx ?? null,
    output: () => make()?.sfx ?? null,
    music: () => make()?.music ?? null,
    get unlocked() { return unlocked; },
    unlock() {
      const g = make();
      if (!g) return;
      unlocked = true;
      if (!hidden) wake(g);
    },
    setVolume(v) {
      level = clamp01(v);
      if (graph) graph.master.gain.setTargetAtTime(level, graph.ctx.currentTime, 0.02);
    },
    setHidden(h) {
      hidden = h;
      const g = graph;
      if (!g || opts.context) return;
      const ac = g.ctx as AudioContext;
      if (h) {
        try {
          if (typeof ac.suspend === 'function') void Promise.resolve(ac.suspend()).catch(() => {});
        } catch { /* closed */ }
      } else if (unlocked) {
        wake(g);
      }
    },
  };
}
