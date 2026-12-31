// The UI kit's behaviour: every `.fv-btn` in the game gets the same press (it sinks, then springs back)
// and the same press sound, through one delegated listener on #app. Buttons still act on their own
// events at once; nothing here delays or filters a tap.
import { ICONS, type IconName } from '../garage/icons';
import { uiSound, type UiSoundName } from '../audio/ui';

export function kitIcon(name: IconName, cls = 'fv-ico'): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = cls;
  s.innerHTML = ICONS[name];
  return s;
}

export interface KitButtonOpts {
  label: string;            // Portuguese, for the screen reader (never shown)
  icon: IconName;
  cls?: string;             // e.g. 'fv-btn--go fv-play'
  sound?: UiSoundName | 'none';
  attrs?: Record<string, string>;
}

/** A chunky kit button with an icon and no text. The caller adds its own click/pointer handler. */
export function kitButton(o: KitButtonOpts): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `fv-btn ${o.cls ?? ''}`.trim();
  b.setAttribute('aria-label', o.label);
  if (o.sound) b.dataset.sound = o.sound;
  for (const [k, v] of Object.entries(o.attrs ?? {})) b.setAttribute(k, v);
  b.append(kitIcon(o.icon));
  return b;
}

/** Installs the shared press feedback (class + sound) for every `.fv-btn` under `root`. */
export function installKit(root: HTMLElement): void {
  const pressed = new Set<HTMLElement>();
  const release = (): void => { for (const b of pressed) b.classList.remove('is-pressed'); pressed.clear(); };
  root.addEventListener('pointerdown', (e) => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>('.fv-btn') : null;
    if (!b || (b as HTMLButtonElement).disabled) return;
    b.classList.add('is-pressed');
    pressed.add(b);
    const s = (b.dataset.sound ?? 'press') as UiSoundName | 'none';
    if (s !== 'none') uiSound(s);
  }, true);
  for (const ev of ['pointerup', 'pointercancel']) root.addEventListener(ev, release, true);
  root.ownerDocument.defaultView?.addEventListener('pointerup', release, true);
}
