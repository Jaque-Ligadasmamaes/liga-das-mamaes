import '../drag/hud.css';
import '../drift/hud.css';
import './hud.css';
import type { IconName } from '../garage/icons';
import { buildResult, h, icon } from '../drag/result';
import { ROUNDS } from './layout';
import { STAR_2, STAR_3, type SmashState } from './sim';

/**
 * The destruction HUD, icons only: home, the start lights, a bar that fills with the destruction
 * towards three star markers, a block with the number of pieces knocked (digits only), three round
 * dots, the two big steering buttons of the drift and street HUDs and a NITRO button to hold.
 */
export type Side = 'left' | 'right';
export interface SmashHudDeps {
  onHold(side: Side, held: boolean): void;
  onNitro(held: boolean): void;
  onRetry(): void;
  onHome(): void;
}
export interface SmashHud {
  update(s: SmashState): void;
  showResult(stars: 1 | 2 | 3): void;
  hideResult(): void;
  releaseAll(): void;
  dispose(): void;
}

/** The bar is full a little past the third star, so its marker is not at the very end. */
export const METER_FULL = STAR_3 * 1.15;

export function mountSmashHud(root: HTMLElement, deps: SmashHudDeps): SmashHud {
  let disposed = false;

  function button(cls: string, label: string, name: IconName, run: () => void): HTMLButtonElement {
    const b = h('button', cls, { type: 'button', 'aria-label': label });
    b.append(icon(name));
    b.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      if (disposed || b.disabled || b.closest('[hidden]')) return;
      run();
    });
    b.addEventListener('contextmenu', ev => ev.preventDefault());
    return b;
  }

  /** A button held while any finger is on it. */
  function holdButton(cls: string, label: string, name: IconName, onChange: (held: boolean) => void): HTMLButtonElement {
    const b = h('button', cls, { type: 'button', 'aria-label': label });
    b.append(icon(name));
    const fingers = new Set<number>();
    const set = (id: number, on: boolean): void => {
      const was = fingers.size > 0;
      if (on) fingers.add(id); else fingers.delete(id);
      const now = fingers.size > 0;
      b.classList.toggle('is-held', now);
      if (now !== was && !disposed) onChange(now);
    };
    b.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      if (disposed || b.closest('[hidden]')) return;
      try { b.setPointerCapture?.(ev.pointerId); } catch { /* not a real pointer */ }
      set(ev.pointerId ?? 0, true);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, ev => set((ev as PointerEvent).pointerId ?? 0, false));
    b.addEventListener('contextmenu', ev => ev.preventDefault());
    releasers.push(() => { const was = fingers.size > 0; fingers.clear(); b.classList.remove('is-held'); if (was && !disposed) onChange(false); });
    return b;
  }
  const releasers: Array<() => void> = [];

  const run = h('div', 'rc-race sm-run');
  const home = button('rc-home rc-btn fv-btn fv-btn--night', 'Voltar ao menu', 'home', () => deps.onHome());

  const lights = h('div', 'rc-lights sm-lights', { 'aria-hidden': 'true' });
  const lamps = [0, 1, 2].map(() => h('span', 'rc-light'));
  lights.append(...lamps);

  // destruction bar with three star markers
  const meter = h('div', 'sm-meter', { 'aria-hidden': 'true' });
  const fill = h('span', 'sm-meter-fill');
  const marks = [0, STAR_2, STAR_3].map((at) => {
    const m = icon('star', 'sm-mark');
    m.style.left = `${(at / METER_FULL) * 100}%`;
    return m;
  });
  marks[0]!.classList.add('is-on');
  meter.append(fill, ...marks);

  // pieces knocked: a block and its number
  const count = h('div', 'sm-count', { role: 'img', 'aria-label': '0' });
  const countN = h('span', 'sm-count-n');
  countN.textContent = '0';
  count.append(icon('block', 'sm-count-icon'), countN);

  // the three rounds as dots
  const rounds = h('div', 'sm-rounds', { 'aria-hidden': 'true' });
  const dots = Array.from({ length: ROUNDS }, () => h('span', 'sm-dot'));
  rounds.append(...dots);

  const left = holdButton('rc-btn dr-steer dr-left sm-steer', 'Virar para a esquerda', 'steerLeft', (on) => deps.onHold('left', on));
  const right = holdButton('rc-btn dr-steer dr-right sm-steer', 'Virar para a direita', 'steerRight', (on) => deps.onHold('right', on));
  const nitro = holdButton('rc-btn sm-nitro', 'Nitro', 'nitro', (on) => deps.onNitro(on));

  run.append(home, meter, rounds, count, lights, left, right, nitro);
  const result = buildResult(button, { onHome: () => deps.onHome(), onRetry: () => deps.onRetry() });
  root.classList.add('rc-root', 'sm-root');
  root.append(run, result.el);

  let lastLights = -1, lastFill = '', lastStars = 1, lastCount = -1, lastRound = '', lastNitro = false;
  let bumpTimer: ReturnType<typeof setTimeout> | null = null;

  function update(s: SmashState): void {
    if (disposed) return;
    if (s.lights !== lastLights) {
      lastLights = s.lights;
      lamps.forEach((l, i) => l.classList.toggle('is-on', s.lights === 4 || i < s.lights));
      lights.classList.toggle('is-go', s.lights === 4);
    }
    lights.classList.toggle('is-done', s.phase !== 'intro' && !(s.phase === 'runup' && s.phaseT < 0.8));

    const k = s.maxScore > 0 ? Math.min(1, s.score / (s.maxScore * METER_FULL)) : 0;
    const f = `${(k * 100).toFixed(1)}%`;
    if (f !== lastFill) { lastFill = f; fill.style.width = f; }
    if (s.stars !== lastStars) {
      lastStars = s.stars;
      marks.forEach((m, i) => m.classList.toggle('is-on', i < s.stars));
    }
    if (s.totalKnocked !== lastCount) {
      const grew = lastCount >= 0 && s.totalKnocked > lastCount;
      lastCount = s.totalKnocked;
      countN.textContent = String(s.totalKnocked);
      count.setAttribute('aria-label', String(s.totalKnocked));
      if (grew && !count.classList.contains('is-bump')) {
        count.classList.add('is-bump');
        bumpTimer = setTimeout(() => { bumpTimer = null; count.classList.remove('is-bump'); }, 140);
      }
    }
    const done = s.phase === 'roundEnd' || s.phase === 'finished';
    const r = `${s.round}:${done}`;
    if (r !== lastRound) {
      lastRound = r;
      dots.forEach((d, i) => {
        d.classList.toggle('is-done', i < s.round || (i === s.round && done));
        d.classList.toggle('is-now', i === s.round && !done);
      });
    }
    if (s.nitroOn !== lastNitro) { lastNitro = s.nitroOn; nitro.classList.toggle('is-active', s.nitroOn); }
  }

  function releaseAll(): void {
    for (const r of releasers) r();
  }

  function showResult(stars: 1 | 2 | 3): void {
    if (disposed) return;
    releaseAll();
    run.hidden = true;
    result.show(stars, true);
  }

  function hideResult(): void {
    if (disposed) return;
    result.el.hidden = true;
    run.hidden = false;
  }

  function dispose(): void {
    if (disposed) return;
    releaseAll();
    disposed = true;
    if (bumpTimer !== null) clearTimeout(bumpTimer);
    root.replaceChildren();
    root.classList.remove('rc-root', 'sm-root');
  }

  return { update, showResult, hideResult, releaseAll, dispose };
}
