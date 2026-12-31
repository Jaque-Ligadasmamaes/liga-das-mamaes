import '../drag/hud.css';
import '../drift/hud.css';
import './hud.css';
import type { IconName } from '../garage/icons';
import { buildResult, h, icon } from '../drag/result';
import type { ItemKind } from './items';
import { RACERS, kartLook, type RacerId } from './look';
import { viewSize } from '../ui/view';
import { COUNTDOWN_S, KARTS, LAPS, type KartState } from './sim';

/**
 * The kart race's HUD, icon only (digits allowed): the place as a big digit with the racers'
 * heads stacked in race order (all eight, or on a phone the four round the player), a warning when a toy
 * is heading for the player, the lap dots under a chequered flag, the item button (the item in
 * hand drawn on it, shuffling while a gift box decides), the two steering buttons and home.
 */
export type Side = 'left' | 'right';
export interface KartHudDeps {
  touch: boolean;
  /** Who sits in each kart, the player first (default: RACERS). */
  racers?: readonly RacerId[];
  onHold(side: Side, held: boolean): void;
  onItem(): void;
  onRetry(): void;
  onHome(): void;
}
export interface KartHud {
  update(s: KartState): void;
  showResult(stars: 1 | 2 | 3, won: boolean): void;
  hideResult(): void;
  /** Everything of the race away (the cup's points come over the picture). */
  hideRace(): void;
  releaseAll(): void;
  /** A racer's marker becomes their own helmeted head (a picture rendered from the 3D driver). */
  setFace(i: number, url: string): void;
  dispose(): void;
}

const LIGHTS_FADE_S = 1.5;
const svg = (body: string): string => `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">${body}</svg>`;

/** A racing helmet from the side, facing right, in a colour (the racers' markers; no faces, no photos). */
export function helmetSvg(color: string, stripe: string): string {
  return svg(
    `<path d="M7 31C7 17 16 8 27 8c10 0 17 7 17 17v6c0 3-2 5-5 5H12c-3 0-5-2-5-5z" fill="${color}" stroke="#fff" stroke-width="2.5"/>` +
    `<path d="M24 20h17c2 0 3 1.4 3 3v5H27c-2 0-3-1.4-3-3z" fill="#141826"/>` +
    `<path d="M28 22h9" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".8"/>` +
    `<path d="M10 22C12 14 19 10 27 10" fill="none" stroke="${stripe}" stroke-width="4" stroke-linecap="round"/>` +
    `<path d="M7 31h37" stroke="#141826" stroke-width="2" opacity=".35"/>`,
  );
}

/** The items as pictures for the button. */
export const ITEM_SVGS: Readonly<Record<ItemKind | 'box', string>> = {
  // a fizzy rocket bottle with fins and bubbles
  turbo: svg('<path d="M20 15c0-4 2-7 4-9 2 2 4 5 4 9v19h-8z" fill="#ff5a3c" stroke="#fff" stroke-width="2"/><path d="M20 26l-6 8v4l6-3zM28 26l6 8v4l-6-3z" fill="#2f7bff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><rect x="21" y="18" width="6" height="5" rx="1" fill="#fff"/><path d="M19 37h10l-2 6h-6z" fill="#ffd21f"/><circle cx="17" cy="44" r="2.2" fill="#bfe9ff"/><circle cx="31" cy="44.5" r="1.8" fill="#bfe9ff"/><circle cx="24" cy="46" r="1.6" fill="#fff"/>'),
  // a soap bubble with its shine
  shield: svg('<circle cx="24" cy="24" r="19" fill="#9fdcff" fill-opacity=".45" stroke="#fff" stroke-width="3"/><path d="M13 19a12 12 0 0 1 9-8" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><circle cx="31" cy="31" r="3" fill="#fff" fill-opacity=".8"/><path d="M33 13a13 13 0 0 1 4 4" fill="none" stroke="#ff9ad5" stroke-width="2.5" stroke-linecap="round"/>'),
  // a bouncy ball with curved stripes
  ball: svg('<circle cx="24" cy="24" r="18" fill="#ffd21f" stroke="#fff" stroke-width="2.5"/><path d="M24 6c-7 6-7 30 0 36" fill="none" stroke="#e8473c" stroke-width="5"/><path d="M8 18c9 4 23 4 32 0M8 30c9-4 23-4 32 0" fill="none" stroke="#2f7fe0" stroke-width="4"/><circle cx="17" cy="15" r="3" fill="#fff" fill-opacity=".7"/>'),
  // a puddle of soap with bubbles
  soap: svg('<path d="M5 33c0-5 7-7 12-6 4-4 14-4 18 0 5-1 9 2 9 6 0 5-8 7-19 7S5 38 5 33z" fill="#9fdcff" stroke="#fff" stroke-width="2.5"/><circle cx="17" cy="18" r="5" fill="#dff4ff" fill-opacity=".8" stroke="#fff" stroke-width="2"/><circle cx="29" cy="12" r="3.5" fill="#dff4ff" fill-opacity=".8" stroke="#fff" stroke-width="2"/><circle cx="34" cy="22" r="2.5" fill="#fff"/><path d="M14 16a3 3 0 0 1 3-2" fill="none" stroke="#fff" stroke-width="1.6"/>'),
  // a wind-up mouse on wheels, its key on its back
  mouse: svg('<path d="M9 31c-5 0-6-5-3-7" fill="none" stroke="#ff8fb4" stroke-width="3" stroke-linecap="round"/><path d="M8 35c0-11 8-17 18-17 9 0 15 7 18 14 .8 2-.5 4-3 4H11c-2 0-3-.4-3-1z" fill="#9d8be0" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/><circle cx="28" cy="17" r="7" fill="#9d8be0" stroke="#fff" stroke-width="2.2"/><circle cx="28.5" cy="17.5" r="3.8" fill="#ff8fb4"/><circle cx="35.5" cy="27" r="2.3" fill="#17120f"/><circle cx="36.2" cy="26.3" r=".8" fill="#fff"/><circle cx="44" cy="33" r="2.2" fill="#ff5f92"/><path d="M15 19v-6" stroke="#ffd21f" stroke-width="3"/><circle cx="11.6" cy="10" r="3.2" fill="none" stroke="#ffd21f" stroke-width="2.6"/><circle cx="18.4" cy="10" r="3.2" fill="none" stroke="#ffd21f" stroke-width="2.6"/><circle cx="16" cy="37.5" r="4.6" fill="#2a2438" stroke="#fff" stroke-width="2"/><circle cx="34" cy="37.5" r="4.6" fill="#2a2438" stroke="#fff" stroke-width="2"/>'),
  // three balloons on their strings
  balloon: svg('<path d="M13 25c2 8 8 10 11 20M24 22v23M35 25c-2 8-8 10-11 20" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="12.5" cy="16.5" rx="8" ry="9.5" fill="#ffd21f" stroke="#fff" stroke-width="2.2"/><ellipse cx="35.5" cy="16.5" rx="8" ry="9.5" fill="#2f9bff" stroke="#fff" stroke-width="2.2"/><ellipse cx="24" cy="13" rx="9" ry="10.8" fill="#ff3f5f" stroke="#fff" stroke-width="2.4"/><path d="M22 23.5h4l-2-2.6z" fill="#ff3f5f"/><path d="M19 11c.4-2.6 1.8-4 3.6-4.6" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><path d="M8.3 14c.4-1.7 1.2-2.7 2.4-3.2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>'),
  // a puppet on a spring out of its box
  jack: svg('<path d="M24 31c-5-1-5-3 0-4s5-3 0-4" fill="none" stroke="#dfe5ea" stroke-width="2.6" stroke-linecap="round"/><path d="M24 10c-3-6-10-6-13 0M24 10c3-6 10-6 13 0" fill="none" stroke-width="5" stroke-linecap="round" stroke="#7a4fe0"/><circle cx="10.5" cy="12" r="2.6" fill="#ffd21f"/><circle cx="37.5" cy="12" r="2.6" fill="#ffd21f"/><circle cx="24" cy="15.5" r="8" fill="#ffd9b0" stroke="#fff" stroke-width="2"/><circle cx="21" cy="14.5" r="1.4" fill="#17120f"/><circle cx="27" cy="14.5" r="1.4" fill="#17120f"/><circle cx="24" cy="17" r="1.7" fill="#ff3f4f"/><path d="M20.5 19c2 2.4 5 2.4 7 0" fill="none" stroke="#7a1a2a" stroke-width="1.8" stroke-linecap="round"/><rect x="11" y="30" width="26" height="15" rx="2.5" fill="#e5337e" stroke="#fff" stroke-width="2.4"/><path d="M10 31h28" stroke="#ffcf3f" stroke-width="4" stroke-linecap="round"/><path d="M24 34.2l1.3 2.7 3 .4-2.2 2.1.6 3-2.7-1.5-2.7 1.5.6-3-2.2-2.1 3-.4z" fill="#ffe9a8"/>'),
  // an empty slot: a gift box with a star
  box: svg('<rect x="8" y="17" width="32" height="25" rx="4" fill="currentColor" fill-opacity=".35" stroke="currentColor" stroke-width="2.5"/><rect x="6" y="12" width="36" height="8" rx="3" fill="currentColor" fill-opacity=".5"/><path d="M22 12h4v30h-4z" fill="currentColor" fill-opacity=".6"/><path d="M24 12c-3-6-10-6-9-1 1 3 6 2 9 1zM24 12c3-6 10-6 9-1-1 3-6 2-9 1z" fill="currentColor" fill-opacity=".7"/>'),
};
const ROLL_ORDER: readonly ItemKind[] = ['turbo', 'mouse', 'shield', 'balloon', 'ball', 'jack', 'soap'];
/** The heads shown at once when there is no room for all eight: two ahead of the player and one behind. */
const WINDOW = 4;
/** A game box lower than this shows the window (px). */
const TALL_ENOUGH = 540;

export function mountKartHud(root: HTMLElement, deps: KartHudDeps): KartHud {
  let disposed = false;
  const doc = root.ownerDocument;

  function button(cls: string, label: string, name: IconName, run: () => void): HTMLButtonElement {
    const b = h('button', cls, { type: 'button', 'aria-label': label });
    b.append(icon(name));
    b.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (disposed || b.disabled || b.closest('[hidden]')) return;
      run();
    });
    b.addEventListener('contextmenu', (ev) => ev.preventDefault());
    return b;
  }

  // steering buttons, held while any finger is on them (a finger may slide from one to the other)
  const holding: Record<Side, Set<number>> = { left: new Set(), right: new Set() };
  const down = new Set<number>();
  function setHeld(side: Side, pointer: number, on: boolean): void {
    const set = holding[side];
    const was = set.size > 0;
    if (on) set.add(pointer); else set.delete(pointer);
    const now = set.size > 0;
    steer[side].classList.toggle('is-held', now);
    if (now !== was && !disposed) deps.onHold(side, now);
  }
  function steerButton(side: Side, label: string, name: IconName): HTMLButtonElement {
    const b = h('button', `rc-btn dr-steer dr-${side} kt-steer`, { type: 'button', 'aria-label': label });
    b.append(icon(name));
    b.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (disposed || b.closest('[hidden]')) return;
      try { b.setPointerCapture?.(ev.pointerId); } catch { /* not a real pointer */ }
      down.add(ev.pointerId ?? 0);
      setHeld(side, ev.pointerId ?? 0, true);
    });
    b.addEventListener('lostpointercapture', (ev) => {
      const id = (ev as PointerEvent).pointerId ?? 0;
      if (holding[side].has(id)) setHeld(side, id, false);
    });
    b.addEventListener('contextmenu', (ev) => ev.preventDefault());
    return b;
  }
  const sideAt = (x: number, y: number): Side | null => {
    if (typeof doc.elementFromPoint !== 'function') return null;
    const el = doc.elementFromPoint(x, y);
    const b = el instanceof Element ? el.closest('.kt-steer') : null;
    if (!b || !run.contains(b) || run.hidden) return null;
    return b === steer.left ? 'left' : b === steer.right ? 'right' : null;
  };
  const onDocDown = (ev: PointerEvent): void => { down.add(ev.pointerId ?? 0); };
  const onDocMove = (ev: PointerEvent): void => {
    const id = ev.pointerId ?? 0;
    if (disposed || run.hidden || !down.has(id)) return;
    const side = sideAt(ev.clientX, ev.clientY);
    for (const s of ['left', 'right'] as const) if (s !== side && holding[s].has(id)) setHeld(s, id, false);
    if (side && !holding[side].has(id)) setHeld(side, id, true);
  };
  const onDocUp = (ev: PointerEvent): void => {
    const id = ev.pointerId ?? 0;
    down.delete(id);
    for (const s of ['left', 'right'] as const) if (holding[s].has(id)) setHeld(s, id, false);
  };
  doc.addEventListener('pointerdown', onDocDown, true);
  doc.addEventListener('pointermove', onDocMove, true);
  doc.addEventListener('pointerup', onDocUp, true);
  doc.addEventListener('pointercancel', onDocUp, true);

  const run = h('div', 'rc-race kt-run');
  const home = button('rc-home rc-btn fv-btn fv-btn--night', 'Voltar ao menu', 'home', () => deps.onHome());
  const steer: Record<Side, HTMLButtonElement> = {
    left: steerButton('left', 'Virar para a esquerda', 'steerLeft'),
    right: steerButton('right', 'Virar para a direita', 'steerRight'),
  };
  steer.left.hidden = steer.right.hidden = !deps.touch;

  const lights = h('div', 'rc-lights kt-lights', { 'aria-hidden': 'true' });
  const lamps = [0, 1, 2].map(() => h('span', 'rc-light'));
  lights.append(...lamps);

  // the place: a big digit, and the racers' heads stacked in race order
  const place = h('div', 'kt-place', { role: 'img' });
  const digit = h('span', 'kt-digit');
  place.append(digit);
  const stack = h('div', 'kt-stack', { 'aria-hidden': 'true' });
  const helmets = (deps.racers ?? RACERS).map((id, i) => {
    const look = kartLook(id);
    const el = h('span', `kt-helmet${i === 0 ? ' is-me' : ''}`);
    el.innerHTML = helmetSvg(look.hud, look.stripe === '#ffffff' && i !== 0 ? '#ffffff' : look.stripe);
    el.style.setProperty('--hc', look.neon);
    el.dataset.driver = id;
    stack.append(el);
    return el;
  });

  // the laps: a chequered flag and a dot a lap
  const laps = h('div', 'kt-laps', { role: 'img' });
  const flag = h('span', 'kt-flag');
  const lapDots = Array.from({ length: LAPS }, () => h('span', 'kt-lap'));
  laps.append(flag, ...lapDots);

  // the item button: the item in hand, a gift box outline when empty
  const item = h('button', 'rc-btn kt-item', { type: 'button', 'aria-label': 'Usar o presente' });
  const pic = h('span', 'kt-item-pic');
  pic.innerHTML = ITEM_SVGS.box;
  item.append(pic);
  item.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    if (disposed || item.closest('[hidden]')) return;
    deps.onItem();
  });
  item.addEventListener('contextmenu', (ev) => ev.preventDefault());

  // the warning: what is coming, on a pulsing disc, with an arrow the way it is coming
  const warn = h('div', 'kt-warn', { 'aria-hidden': 'true' });
  const warnPic = h('span', 'kt-warn-pic');
  const warnArrow = h('span', 'kt-warn-arrow');
  warnArrow.innerHTML = svg('<path d="M24 5l17 20H31v17H17V25H7z" fill="#fff" stroke="#c4101c" stroke-width="4" stroke-linejoin="round"/>');
  warn.append(warnArrow, warnPic);

  const speed = h('div', 'kt-speed', { 'aria-hidden': 'true' });
  run.append(speed, home, place, stack, laps, lights, warn, steer.left, steer.right, item);
  const result = buildResult(button, { onHome: () => deps.onHome(), onRetry: () => deps.onRetry() });
  root.classList.add('rc-root', 'dr-root', 'kt-root');
  root.classList.toggle('kt-touch', deps.touch);
  root.append(run, result.el);

  let lastLights = -1, lastPlace = 0, lastOrder = '', lastLap = -1, lastPic = '', lastWarn = '', shown = 0, over = false;
  let bumpTimer: ReturnType<typeof setTimeout> | null = null;

  function update(s: KartState): void {
    if (disposed) return;
    if (s.lights !== lastLights) {
      lastLights = s.lights;
      lamps.forEach((l, i) => l.classList.toggle('is-on', s.lights === 4 || i < s.lights));
      lights.classList.toggle('is-go', s.lights === 4);
    }
    lights.classList.toggle('is-done', s.lights === 4 && s.t - COUNTDOWN_S > LIGHTS_FADE_S);
    const me = s.karts[0]!;

    // over the line: nothing left to press, the driver's cheer has the picture to itself
    if (me.finished !== over) {
      over = me.finished;
      steer.left.hidden = steer.right.hidden = over || !deps.touch;
      item.hidden = over;
    }
    speed.classList.toggle('is-on', me.boostT > 0 && !me.finished);
    const room = viewSize().h >= TALL_ENOUGH ? helmets.length : Math.min(WINDOW, helmets.length);
    const key = `${room}:${s.order.join('')}`;
    if (key !== lastOrder) {
      lastOrder = key;
      if (room !== shown) { shown = room; stack.style.setProperty('--kt-n', String(room)); }
      const first = Math.max(0, Math.min(s.order.length - room, s.order.indexOf(0) - 2));
      s.order.forEach((car, rank) => {
        const at = rank - first;
        helmets[car]!.style.setProperty('--rank', String(Math.max(-1, Math.min(room, at))));
        helmets[car]!.classList.toggle('is-out', at < 0 || at >= room);
      });
    }

    const th = me.finished ? null : s.threat;
    const w = th?.kind ? `${th.kind}:${th.from}` : '';
    if (w !== lastWarn) {
      lastWarn = w;
      warn.classList.toggle('is-on', w !== '');
      if (th?.kind) {
        warnPic.innerHTML = ITEM_SVGS[th.kind];
        warn.dataset.item = th.kind;
        warn.classList.toggle('is-ahead', th.from < 0);
      }
    }
    if (th?.kind) {
      warn.style.setProperty('--near', th.near.toFixed(2));
      warn.style.setProperty('--side', (-th.side).toFixed(2));   // (+ is the kart's left)
    }
    if (s.playerPlace !== lastPlace) {
      const better = lastPlace !== 0 && s.playerPlace < lastPlace;
      lastPlace = s.playerPlace;
      digit.textContent = String(s.playerPlace);
      place.setAttribute('aria-label', `Posição ${s.playerPlace} de ${KARTS}`);
      place.classList.toggle('is-first', s.playerPlace === 1);
      place.dataset.place = String(s.playerPlace);
      if (better) {
        place.classList.remove('is-bump');
        void place.offsetWidth;
        place.classList.add('is-bump');
        if (bumpTimer) clearTimeout(bumpTimer);
        bumpTimer = setTimeout(() => { place.classList.remove('is-bump'); bumpTimer = null; }, 700);
      }
    }

    const lapNow = Math.min(LAPS, me.lap);
    if (lapNow !== lastLap) {
      lastLap = lapNow;
      laps.setAttribute('aria-label', `Volta ${Math.min(LAPS, lapNow + 1)} de ${LAPS}`);
      lapDots.forEach((d, i) => {
        d.classList.toggle('is-done', i < lapNow);
        d.classList.toggle('is-now', i === lapNow && !me.finished);
      });
    }

    // the item: shuffling, in hand, or the empty box
    let want: ItemKind | 'box' = 'box';
    if (me.item && me.rollT > 0) want = ROLL_ORDER[Math.floor(s.t * 12) % ROLL_ORDER.length]!;
    else if (me.item) want = me.item;
    const state = me.item ? (me.rollT > 0 ? 'rolling' : 'ready') : 'empty';
    const k = `${want}:${state}`;
    if (k !== lastPic) {
      lastPic = k;
      pic.innerHTML = ITEM_SVGS[want];
      item.dataset.item = want;
      item.classList.toggle('is-ready', state === 'ready');
      item.classList.toggle('is-rolling', state === 'rolling');
      item.classList.toggle('is-empty', state === 'empty');
    }
  }

  function releaseAll(): void {
    for (const side of ['left', 'right'] as const) {
      const was = holding[side].size > 0;
      holding[side].clear();
      steer[side].classList.remove('is-held');
      if (was && !disposed) deps.onHold(side, false);
    }
  }

  function showResult(count: 1 | 2 | 3, won: boolean): void {
    if (disposed) return;
    releaseAll();
    run.hidden = true;
    result.show(count, won);
  }

  function hideRace(): void {
    if (disposed) return;
    releaseAll();
    run.hidden = true;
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
    if (bumpTimer) clearTimeout(bumpTimer);
    down.clear();
    doc.removeEventListener('pointerdown', onDocDown, true);
    doc.removeEventListener('pointermove', onDocMove, true);
    doc.removeEventListener('pointerup', onDocUp, true);
    doc.removeEventListener('pointercancel', onDocUp, true);
    root.replaceChildren();
    root.classList.remove('rc-root', 'dr-root', 'kt-root', 'kt-touch');
  }

  function setFace(i: number, url: string): void {
    const el = helmets[i];
    if (disposed || !el || !url) return;
    const img = document.createElement('img');
    img.className = 'kt-face';
    img.alt = '';
    img.decoding = 'async';
    img.src = url;
    el.replaceChildren(img);
    el.classList.add('has-face');
  }

  return {
    setFace, update, showResult, hideResult, hideRace, releaseAll, dispose };
}
