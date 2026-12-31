// Held steering for the drift run: keyboard and gamepad. The touch buttons live in the drift HUD and
// are combined with this by the run. Keys are tracked while held; the pad is read every frame.

export type SteerAction = 'confirm' | 'home';
export interface SteerInput {
  /** -1 (right) .. 1 (left) from the keys and the pad together. */
  steer: number;
  handbrake: boolean;
}

const LEFT_KEYS = new Set(['ArrowLeft', 'KeyA']);
const RIGHT_KEYS = new Set(['ArrowRight', 'KeyD']);
const HANDBRAKE_KEYS = new Set(['Space']);
const ACTION_KEYS: ReadonlyMap<string, SteerAction> = new Map<string, SteerAction>([['Enter', 'confirm'], ['Escape', 'home']]);

// Indices of the W3C "standard" gamepad mapping.
const PAD_A = 0;
const PAD_LEFT = 14;
const PAD_RIGHT = 15;
// A is the handbrake while driving; a fresh press of it is also 'confirm', which the run only acts on
// once the lap is over (retry on the result screen).
const PAD_ACTIONS: ReadonlyMap<number, SteerAction> = new Map<number, SteerAction>([[PAD_A, 'confirm'], [9, 'confirm'], [8, 'home']]);
export const STICK_DEADZONE = 0.25;

/** A key pressed with Cmd, Ctrl or Alt belongs to the browser (a shortcut), never to the game. */
export function hasShortcutModifier(event: { metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean }): boolean {
  return Boolean(event.metaKey || event.ctrlKey || event.altKey);
}

export function isSteerKey(code: string): boolean {
  return LEFT_KEYS.has(code) || RIGHT_KEYS.has(code) || HANDBRAKE_KEYS.has(code) || ACTION_KEYS.has(code);
}

/** The stick's x past the dead zone, rescaled so it still reaches 1; left is positive steering. */
export function stickToSteer(x: number): number {
  if (!Number.isFinite(x)) return 0;
  const a = Math.abs(x);
  if (a <= STICK_DEADZONE) return 0;
  const k = Math.min(1, (a - STICK_DEADZONE) / (1 - STICK_DEADZONE));
  return x < 0 ? k : -k;
}

interface PadLike {
  axes?: ArrayLike<number> | null;
  buttons?: ArrayLike<{ pressed?: boolean } | null | undefined> | null;
}
interface PadRead { steer: number; buttons: boolean[]; connected: boolean }

/** Every connected pad: the stick or d-pad with the largest deflection wins, buttons OR-ed. Never throws. */
function readPads(win: Window): PadRead {
  const out: PadRead = { steer: 0, buttons: [], connected: false };
  try {
    const nav = win.navigator as (Navigator & { getGamepads?: () => ArrayLike<PadLike | null> | null }) | undefined;
    if (!nav || typeof nav.getGamepads !== 'function') return out;
    const pads = nav.getGamepads();
    if (!pads) return out;
    for (let p = 0; p < pads.length; p++) {
      const pad = pads[p];
      if (!pad) continue;
      out.connected = true;
      const buttons = pad.buttons;
      if (buttons) {
        for (let i = 0; i < buttons.length; i++) out.buttons[i] = Boolean(out.buttons[i]) || Boolean(buttons[i]?.pressed);
      }
      let steer = stickToSteer(Number(pad.axes?.[0] ?? 0));
      const dl = Boolean(buttons?.[PAD_LEFT]?.pressed), dr = Boolean(buttons?.[PAD_RIGHT]?.pressed);
      if (dl !== dr) steer = dl ? 1 : -1;
      if (Math.abs(steer) > Math.abs(out.steer)) out.steer = steer;
    }
  } catch {
    return { steer: 0, buttons: [], connected: false }; // gamepad access can be denied: keys and touch still work
  }
  for (let i = 0; i < out.buttons.length; i++) out.buttons[i] = Boolean(out.buttons[i]);
  return out;
}

export function bindSteerInput(
  win: Window,
  onAction: (a: SteerAction) => void,
): { poll(): SteerInput; release(): void; dispose(): void; padConnected(): boolean } {
  let disposed = false;
  const held = new Set<string>();
  let prevButtons: boolean[] = [];

  const onKeyDown = (event: KeyboardEvent): void => {
    if (disposed || !isSteerKey(event.code) || hasShortcutModifier(event)) return;
    event.preventDefault(); // Space or Enter must not also click a focused button, arrows must not scroll
    const action = ACTION_KEYS.get(event.code);
    if (action) { if (!event.repeat) onAction(action); return; }
    held.add(event.code);
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    if (disposed || !isSteerKey(event.code)) return;
    held.delete(event.code);   // released even with a modifier down, so no key is left held
    if (!hasShortcutModifier(event)) event.preventDefault();
  };
  // A key released while the window had no focus never sends keyup: forget every held key.
  const onBlur = (): void => { held.clear(); };
  win.addEventListener('keydown', onKeyDown);
  win.addEventListener('keyup', onKeyUp);
  win.addEventListener('blur', onBlur);

  return {
    /** Call once per frame: the Gamepad API has no events. */
    poll() {
      if (disposed) return { steer: 0, handbrake: false };
      const pad = readPads(win);
      for (let i = 0; i < pad.buttons.length; i++) {
        const action = PAD_ACTIONS.get(i);
        if (action && pad.buttons[i] && !prevButtons[i]) onAction(action);
        if (disposed) return { steer: 0, handbrake: false };
      }
      prevButtons = pad.buttons;
      const keyLeft = [...LEFT_KEYS].some((k) => held.has(k));
      const keyRight = [...RIGHT_KEYS].some((k) => held.has(k));
      const keys = (keyLeft ? 1 : 0) - (keyRight ? 1 : 0);
      const steer = Math.max(-1, Math.min(1, keys + pad.steer));
      const handbrake = [...HANDBRAKE_KEYS].some((k) => held.has(k)) || Boolean(pad.buttons[PAD_A]);
      return { steer, handbrake };
    },
    release() { held.clear(); },
    /** True while any gamepad is connected (the run keeps reading it behind the result). */
    padConnected() { return !disposed && readPads(win).connected; },
    dispose() {
      if (disposed) return;
      disposed = true;
      held.clear();
      win.removeEventListener('keydown', onKeyDown);
      win.removeEventListener('keyup', onKeyUp);
      win.removeEventListener('blur', onBlur);
    },
  };
}
