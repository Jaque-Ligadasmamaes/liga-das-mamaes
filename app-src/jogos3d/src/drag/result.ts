// Pieces shared by the race HUDs: tiny DOM helpers, the family's head pictures (taken from the 3D models)
// and the result screen every mode shows. The result: over the frozen, dimmed race the stars slam in
// one by one with a thud, confetti bursts, and the family, in 3D, stands in a row at the bottom cheering
// (jumping higher for three stars). Retry is the big button; the menu and the garage sit beside it.
// No text anywhere.
import { ICONS, type IconName } from '../garage/icons';
import { motionFactor, prefersReducedMotion } from '../core/quality';
import { familyStage, headPicture, type Framing } from '../family/studio';
import type { FamilyId } from '../family/characters';
import { uiSound } from '../audio/ui';
import { starSequence } from '../ui/resultSeq';
import { requestExit } from '../ui/exitIntent';

const CONFETTI = 36;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

export function icon(name: IconName, cls = 'rc-icon'): HTMLSpanElement {
  const s = h('span', cls);
  s.innerHTML = ICONS[name];
  return s;
}

/**
 * One of the family's heads, a picture taken from the 3D model on a clear background (no frame). Until it is
 * ready, and where it cannot be made, `standIn` shows instead (an icon in the racer's colour, or nothing).
 */
export function headOf(who: FamilyId, cls: string, standIn: HTMLElement | null = null, framing: Framing = 'head'): HTMLSpanElement {
  const el = h('span', `rc-head ${cls}`, { 'data-head': who });
  if (standIn) el.append(standIn);
  void headPicture(who, framing).then((src) => {
    if (!src) return;
    el.replaceChildren(h('img', '', { alt: '', src, draggable: 'false' }));
    el.classList.add('has-picture');
  });
  return el;
}

export type MakeButton = (cls: string, label: string, name: IconName, run: () => void) => HTMLButtonElement;

export interface ResultScreen {
  el: HTMLDivElement;
  show(stars: 1 | 2 | 3, won: boolean): void;
}

/** Deterministic scatter for the confetti pieces (no Math.random: screenshots repeat). */
function scatter(i: number): { dx: number; dy: number; r: number; d: number } {
  const a = (i * 137.508) % 360;
  const k = ((i * 7919) % 100) / 100;
  return {
    dx: Math.cos((a * Math.PI) / 180) * (20 + 30 * k),
    dy: -(18 + 26 * (((i * 31) % 17) / 17)),
    r: ((i * 53) % 720) - 360,
    d: (i % 6) * 0.03,
  };
}

/** The result layout, hidden until show(); its buttons come from the HUD's own `button` factory. */
export function buildResult(button: MakeButton, deps: { onHome(): void; onRetry(): void; retryLabel?: string }): ResultScreen {
  const el = h('div', 'rc-result');
  el.hidden = true;
  const dim = h('div', 'rc-result-dim', { 'aria-hidden': 'true' });
  const sweep = h('div', 'rc-result-sweep', { 'aria-hidden': 'true' });
  const rays = h('div', 'rc-rays', { 'aria-hidden': 'true' });
  const stars = h('div', 'rc-stars', { role: 'img' });
  const starEls = [0, 1, 2].map(() => {
    const s = h('span', 'rc-star');
    s.append(icon('star', 'rc-star-slot'), icon('star', 'rc-star-fill'));
    return s;
  });
  stars.append(...starEls);
  const confetti = h('div', 'rc-confetti', { 'aria-hidden': 'true' });
  for (let i = 0; i < CONFETTI; i++) {
    const p = h('i');
    const s = scatter(i);
    p.style.setProperty('--dx', `${s.dx.toFixed(1)}`);
    p.style.setProperty('--dy', `${s.dy.toFixed(1)}`);
    p.style.setProperty('--r', `${s.r}deg`);
    p.style.animationDelay = `${s.d}s`;
    confetti.append(p);
  }
  const family = h('div', 'rc-family', { role: 'img', 'aria-label': 'A família comemorando' });
  const stage = familyStage(family);
  const actions = h('div', 'rc-actions');
  const garage = button('rc-result-garage rc-btn fv-btn fv-btn--magenta', 'Ir para a garagem', 'spray', () => { requestExit('garage'); deps.onHome(); });
  const menu = button('rc-result-home rc-btn fv-btn fv-btn--night', 'Voltar ao menu', 'menu', () => { requestExit('menu'); deps.onHome(); });
  const retry = button('rc-retry rc-btn fv-btn fv-btn--go', deps.retryLabel ?? 'Correr de novo', 'retry', () => deps.onRetry());
  for (const b of [garage, menu]) b.dataset.sound = 'back';
  retry.dataset.sound = 'confirm';
  actions.append(garage, menu, retry);
  el.append(dim, sweep, rays, stars, confetti, family, actions);

  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const later = (ms: number, fn: () => void): void => {
    if (ms <= 0) { fn(); return; }
    timers.push(setTimeout(() => { if (!el.hidden && el.isConnected) fn(); }, ms));
  };

  return {
    el,
    show(count, won) {
      for (const t of timers) clearTimeout(t);
      timers.length = 0;
      const seq = starSequence(count, prefersReducedMotion());
      stars.setAttribute('aria-label', `${count} de 3 estrelas`);
      starEls.forEach((s, i) => { s.classList.toggle('is-on', i < count); s.classList.remove('is-hit'); });
      el.classList.toggle('is-win', won);
      el.classList.toggle('is-big', seq.big);
      el.classList.remove('is-burst', 'is-in');
      void el.offsetWidth;
      el.classList.add('is-in');
      el.hidden = false;
      stage.play(seq.big ? 1.7 : 0.8, motionFactor(prefersReducedMotion()));
      seq.stars.forEach((beat, i) => {
        if (!beat.on) return;
        later(beat.at, () => {
          starEls[i]!.classList.add('is-hit');
          stars.classList.remove('is-shake'); void stars.offsetWidth; stars.classList.add('is-shake');
          uiSound('star');
        });
      });
      later(seq.confettiAt, () => {
        el.classList.add('is-burst');
        if (seq.big) uiSound('fanfare');
      });
    },
  };
}
