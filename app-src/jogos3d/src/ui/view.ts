// The game is always laid out in landscape. On a screen held in portrait (rotation lock, an
// installed app that will not turn) the whole `#app` box is rotated a quarter turn with CSS, so
// its top edge lies along the screen's right side. Everything that reads the window size or a
// pointer position goes through here to get it in the game's own (landscape) axes.

export interface ViewSize { w: number; h: number; rotated: boolean }

let screenW = 0;
let rotated = false;

/** Size of the game's layout box for a window of `sw` x `sh` CSS pixels. */
export function viewFor(sw: number, sh: number): ViewSize {
  return sh > sw ? { w: sh, h: sw, rotated: true } : { w: sw, h: sh, rotated: false };
}

/** Measures the window, sizes and turns `app`, and publishes `--vw`/`--vh` (1% of the game box). */
export function applyView(app: HTMLElement, win: Window = window): ViewSize {
  const v = viewFor(win.innerWidth, win.innerHeight);
  screenW = win.innerWidth;
  rotated = v.rotated;
  const root = app.ownerDocument.documentElement;
  root.style.setProperty('--vw', `${v.w / 100}px`);
  root.style.setProperty('--vh', `${v.h / 100}px`);
  root.classList.toggle('is-rotated', v.rotated);
  app.style.width = `${v.w}px`;
  app.style.height = `${v.h}px`;
  app.style.transform = v.rotated ? `translateX(${screenW}px) rotate(90deg)` : '';
  return v;
}

/** Current game box size (call `applyView` first). */
export function viewSize(win: Window = window): ViewSize {
  return viewFor(win.innerWidth, win.innerHeight);
}

/** A pointer position (clientX, clientY) in the game's own axes. */
export function localPoint(x: number, y: number): { x: number; y: number } {
  return rotated ? { x: y, y: screenW - x } : { x, y };
}

/** `getBoundingClientRect` of `el` in the game's own axes. */
export function localRect(el: Element): { left: number; top: number; width: number; height: number } {
  const r = el.getBoundingClientRect();
  return rotated
    ? { left: r.top, top: screenW - r.right, width: r.height, height: r.width }
    : { left: r.left, top: r.top, width: r.width, height: r.height };
}

export const isRotated = (): boolean => rotated;

/**
 * Native touch scrolling follows the screen's axes, not a rotated box's. While rotated, strips
 * matching `selector` are dragged by hand along the game's x axis; a drag does not click.
 */
export function dragScrollWhenRotated(root: HTMLElement, selector: string): void {
  let strip: HTMLElement | null = null;
  let id = -1;
  let lastX = 0;
  let moved = 0;
  root.addEventListener('pointerdown', (e) => {
    if (!rotated) return;
    const t = e.target instanceof Element ? e.target.closest<HTMLElement>(selector) : null;
    if (!t || t.scrollWidth <= t.clientWidth) return;
    strip = t; id = e.pointerId; lastX = localPoint(e.clientX, e.clientY).x; moved = 0;
  }, true);
  root.addEventListener('pointermove', (e) => {
    if (!strip || e.pointerId !== id) return;
    const x = localPoint(e.clientX, e.clientY).x;
    moved += Math.abs(x - lastX);
    strip.scrollLeft -= x - lastX;
    lastX = x;
  }, true);
  const end = (e: PointerEvent): void => { if (e.pointerId === id) strip = null; };
  root.addEventListener('pointerup', end, true);
  root.addEventListener('pointercancel', end, true);
  root.addEventListener('click', (e) => {
    if (moved > 10) { e.stopPropagation(); e.preventDefault(); }
    moved = 0;
  }, true);
}
