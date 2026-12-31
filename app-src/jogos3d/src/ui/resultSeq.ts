// When each part of the result arrives: the stars slam in one at a time, then the confetti.
// The buttons are there (and work) from the first frame; only the show is timed.

export interface StarBeat { at: number; on: boolean }
export interface StarSequence {
  /** One entry per star slot (always three); `at` in ms after the result shows. */
  stars: StarBeat[];
  /** When the confetti bursts (ms). */
  confettiAt: number;
  /** Three stars: the big party (more confetti, the family jumps). */
  big: boolean;
}

const FIRST_MS = 380;
const STEP_MS = 420;
const CONFETTI_AFTER_MS = 140;

export function starSequence(count: 1 | 2 | 3, reducedMotion: boolean): StarSequence {
  const stars = [0, 1, 2].map(i => ({ at: reducedMotion ? 0 : FIRST_MS + i * STEP_MS, on: i < count }));
  const lastOn = stars[count - 1]!.at;
  return { stars, confettiAt: reducedMotion ? 0 : lastOn + CONFETTI_AFTER_MS, big: count === 3 };
}
