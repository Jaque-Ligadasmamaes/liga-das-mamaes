// Keyboard and gamepad for the street race (the touch buttons live in its HUD). Keys are tracked while
// held; the pad is read every frame, analogue where it can be: stick steering, triggers as pedals.
import { hasShortcutModifier, stickToSteer } from './steer';

export type DriveAction = 'confirm' | 'home';
export interface DriveRead {
  steer: number;      // -1 (right) .. 1 (left)
  throttle: number;   // 0..1
  brake: number;      // 0..1
  nitro: boolean;
  handbrake: boolean;
  /** True when a key or the pad asked for throttle or brake this frame (a desk player drives the pedals). */
  pedals: boolean;
}

const KEYS = {
  left: new Set(['ArrowLeft', 'KeyA']),
  right: new Set(['ArrowRight', 'KeyD']),
  throttle: new Set(['ArrowUp', 'KeyW']),
  brake: new Set(['ArrowDown', 'KeyS']),
  nitro: new Set(['Space']),
  handbrake: new Set(['ShiftLeft', 'ShiftRight']),
} as const;
const ACTION_KEYS: ReadonlyMap<string, DriveAction> = new Map<string, DriveAction>([['Enter', 'confirm'], ['Escape', 'home']]);

// W3C "standard" mapping
const PAD = { a: 0, b: 1, lt: 6, rt: 7, back: 8, start: 9, left: 14, right: 15 } as const;
const PAD_ACTIONS: ReadonlyMap<number, DriveAction> = new Map<number, DriveAction>([[PAD.a, 'confirm'], [PAD.start, 'confirm'], [PAD.back, 'home']]);
const TRIGGER_DEADZONE = 0.06;

export function isDriveKey(code: string): boolean {
  return Object.values(KEYS).some((set) => set.has(code)) || ACTION_KEYS.has(code);
}

/** A trigger's travel past a small dead zone, rescaled to 0..1. */
export function triggerValue(b: { pressed?: boolean; value?: number } | null | undefined): number {
  if (!b) return 0;
  const v = typeof b.value === 'number' && Number.isFinite(b.value) ? b.value : b.pressed ? 1 : 0;
  if (v <= TRIGGER_DEADZONE) return b.pressed ? 1 : 0;
  return Math.min(1, (v - TRIGGER_DEADZONE) / (1 - TRIGGER_DEADZONE));
}

interface PadLike {
  axes?: ArrayLike<number> | null;
  buttons?: ArrayLike<{ pressed?: boolean; value?: number } | null | undefined> | null;
}
interface PadRead { steer: number; throttle: number; brake: number; buttons: boolean[]; connected: boolean }

function readPads(win: Window): PadRead {
  const out: PadRead = { steer: 0, throttle: 0, brake: 0, buttons: [], connected: false };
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
      if (buttons) for (let i = 0; i < buttons.length; i++) out.buttons[i] = Boolean(out.buttons[i]) || Boolean(buttons[i]?.pressed);
      let steer = stickToSteer(Number(pad.axes?.[0] ?? 0));
      const dl = Boolean(buttons?.[PAD.left]?.pressed), dr = Boolean(buttons?.[PAD.right]?.pressed);
      if (dl !== dr) steer = dl ? 1 : -1;
      if (Math.abs(steer) > Math.abs(out.steer)) out.steer = steer;
      out.throttle = Math.max(out.throttle, triggerValue(buttons?.[PAD.rt]));
      out.brake = Math.max(out.brake, triggerValue(buttons?.[PAD.lt]));
    }
  } catch {
    return { steer: 0, throttle: 0, brake: 0, buttons: [], connected: false };
  }
  for (let i = 0; i < out.buttons.length; i++) out.buttons[i] = Boolean(out.buttons[i]);
  return out;
}

export interface DriveInput {
  poll(): DriveRead;
  release(): void;
  dispose(): void;
  padConnected(): boolean;
}

export function bindDriveInput(win: Window, onAction: (a: DriveAction) => void): DriveInput {
  let disposed = false;
  const held = new Set<string>();
  let prev: boolean[] = [];
  const none = (): DriveRead => ({ steer: 0, throttle: 0, brake: 0, nitro: false, handbrake: false, pedals: false });

  const onKeyDown = (event: KeyboardEvent): void => {
    if (disposed || !isDriveKey(event.code) || hasShortcutModifier(event)) return;
    event.preventDefault();
    const action = ACTION_KEYS.get(event.code);
    if (action) { if (!event.repeat) onAction(action); return; }
    held.add(event.code);
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    if (disposed || !isDriveKey(event.code)) return;
    held.delete(event.code);
    if (!hasShortcutModifier(event)) event.preventDefault();
  };
  const onBlur = (): void => { held.clear(); };
  win.addEventListener('keydown', onKeyDown);
  win.addEventListener('keyup', onKeyUp);
  win.addEventListener('blur', onBlur);
  const any = (set: ReadonlySet<string>): boolean => [...set].some((k) => held.has(k));

  return {
    poll() {
      if (disposed) return none();
      const pad = readPads(win);
      for (let i = 0; i < pad.buttons.length; i++) {
        const action = PAD_ACTIONS.get(i);
        if (action && pad.buttons[i] && !prev[i]) onAction(action);
        if (disposed) return none();
      }
      prev = pad.buttons;
      const keys = (any(KEYS.left) ? 1 : 0) - (any(KEYS.right) ? 1 : 0);
      const keyThrottle = any(KEYS.throttle) ? 1 : 0, keyBrake = any(KEYS.brake) ? 1 : 0;
      const throttle = Math.max(keyThrottle, pad.throttle), brake = Math.max(keyBrake, pad.brake);
      return {
        steer: Math.max(-1, Math.min(1, keys + pad.steer)),
        throttle,
        brake,
        nitro: any(KEYS.nitro) || Boolean(pad.buttons[PAD.a]),
        handbrake: any(KEYS.handbrake) || Boolean(pad.buttons[PAD.b]),
        pedals: throttle > 0 || brake > 0,
      };
    },
    release() { held.clear(); },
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
