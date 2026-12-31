// Inline SVG icons, bold and filled (no <text>: nothing here may be readable). All use currentColor;
// holes are real holes (even-odd paths), so the button behind shows through on any colour.
const svg = (body: string): string =>
  `<svg viewBox="0 0 48 48" fill="currentColor" stroke="none" aria-hidden="true" focusable="false">${body}</svg>`;
/** Shapes drawn as thick strokes (arrows, roads, measures). */
const line = (body: string, w = 5): string =>
  `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

/** A circle as a sub-path (for even-odd holes). */
const ring = (cx: number, cy: number, r: number): string =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const hole = (d: string): string => `<path fill-rule="evenodd" d="${d}"/>`;

/** A cog with `teeth` teeth and a hole in the middle. */
function cog(teeth: number, rOut: number, rIn: number, rHole: number): string {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    const p = (ang: number, r: number): string => `${(24 + r * Math.cos(ang)).toFixed(1)} ${(24 + r * Math.sin(ang)).toFixed(1)}`;
    pts.push(p(a - step * 0.3, rIn), p(a - step * 0.17, rOut), p(a + step * 0.17, rOut), p(a + step * 0.3, rIn));
  }
  return hole(`M${pts.join('L')}z${ring(24, 24, rHole)}`);
}

// A car from the side: body with the windows cut out, then two wheels with their hubs cut out.
const CAR_BODY = 'M3 33v-7.5c0-1.6 1-2.6 2.6-3l6.4-1.6 7.4-8.2c1-1.1 2.2-1.7 3.7-1.7h11.6c1.5 0 2.8.6 3.8 1.7l6.6 7.6 4.2 1.1c1.7.5 2.7 1.6 2.7 3.4V33z';
const CAR_WINDOWS = 'M17 21l5.3-6h6v6zM31.4 15h4.2l5 6h-9.2z';
const WHEEL_AT = (x: number): string => hole(`${ring(x, 33, 6.4)}${ring(x, 33, 2.4)}`);
const CAR_SIDE = `${hole(CAR_BODY + CAR_WINDOWS)}${WHEEL_AT(13.5)}${WHEEL_AT(37.5)}`;
const CUE_CAR = '<path d="M3 32v-6l5-2 6-8h18l7 8 6 2v6z" fill="currentColor" fill-opacity=".45" stroke="none"/>';
// A wheel: tyre ring, five spokes and a hub
const WHEEL_SPOKES = [0, 72, 144, 216, 288].map(a => `<rect x="22.2" y="9.5" width="3.6" height="12" rx="1.6" transform="rotate(${a} 24 24)"/>`).join('');
const WHEEL = `${hole(`${ring(24, 24, 20)}${ring(24, 24, 14)}`)}${WHEEL_SPOKES}<circle cx="24" cy="24" r="5"/>`;
const REAR = '<path d="M4 42V31h38v11z" fill="currentColor" fill-opacity=".35"/>';

export const ICONS = {
  car: svg(CAR_SIDE),
  paint: svg(`${hole('M24 4C14 16 9.5 23 9.5 30.5a14.5 14.5 0 0 0 29 0C38.5 23 34 16 24 4zM15.5 31a8.5 8.5 0 0 0 8.5 8.5v-4a4.5 4.5 0 0 1-4.5-4.5z')}`),
  ride: svg('<path d="M24 2l13 13h-8v18h8L24 46 11 33h8V15h-8z"/>'),
  wheels: svg(WHEEL),
  body: svg(hole('M2 34v-8l8-3 7.5-9.5c.9-1.1 2.2-1.6 3.6-1.6h12.6c1.4 0 2.6.6 3.5 1.7l7.3 8.9 2.3.8c.8.3 1.2 1 1.2 1.8V34h-6.4a7 7 0 0 0-13.6 0H20a7 7 0 0 0-13.6 0zM18.5 22.5l4.6-6.8h5.3v6.8zM32.4 15.7h3.8l5.5 6.8h-9.3z')),
  wing: svg('<path d="M3 13h42l-5 9H8z"/><path d="M13 21h6v15h-6zM29 21h6v15h-6z"/><rect x="7" y="35" width="34" height="7" rx="3" opacity=".55"/>'),
  neon: svg(`<path d="M7 27l5.5-9.5C13.4 16 14.8 15 16.6 15h14.8c1.8 0 3.2 1 4.1 2.5L41 27z"/><rect x="2" y="32" width="44" height="7" rx="3.5" opacity=".95"/><rect x="0" y="40" width="48" height="5" rx="2.5" opacity=".4"/><path d="M24 2v7M11 5l3 5M37 5l-3 5" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>`),
  glass: svg(hole('M4 38L13.5 15c.6-1.4 2-2.3 3.5-2.3h16.6c1.4 0 2.7.8 3.4 2l10.5 23.3zM17 33l9-14h4l-9 14zM27 33l7-11h3.5l-7 11z')),
  home: svg(hole('M24 3.5L45 21.5c1 .9.4 2.5-1 2.5h-4.5v17.5c0 1.4-1.1 2.5-2.5 2.5H11c-1.4 0-2.5-1.1-2.5-2.5V24H4c-1.4 0-2-1.6-1-2.5zM19.5 44V31.5c0-1 .8-1.8 1.8-1.8h5.4c1 0 1.8.8 1.8 1.8V44z')),
  camera: svg(`${hole(`M8 13h7.5l3-5.5c.5-.9 1.4-1.5 2.4-1.5h6.2c1 0 1.9.6 2.4 1.5l3 5.5H40c2.8 0 5 2.2 5 5v19c0 2.8-2.2 5-5 5H8c-2.8 0-5-2.2-5-5V18c0-2.8 2.2-5 5-5z${ring(24, 27, 10.5)}`)}<circle cx="24" cy="27" r="6.5"/><circle cx="38.5" cy="19" r="2.4" fill-opacity=".001"/>`),
  gear: svg(cog(8, 21, 15.5, 6.5)),
  up: svg('<path d="M24 4L43 24H32v19H16V24H5z"/>'),
  down: svg('<path d="M24 44L43 24H32V5H16v19H5z"/>'),
  plus: svg('<path d="M18.5 5h11v13.5H43v11H29.5V43h-11V29.5H5v-11h13.5z"/>'),
  minus: svg('<rect x="5" y="18.5" width="38" height="11" rx="3"/>'),
  // Cues for the stepped controls: a small car side with one axle lit, a leaning wheel, wheel measures.
  axleFront: svg(`${CUE_CAR}<circle cx="36" cy="33" r="8"/><circle cx="12" cy="33" r="5" opacity=".45"/>`),
  axleRear: svg(`${CUE_CAR}<circle cx="12" cy="33" r="8"/><circle cx="36" cy="33" r="5" opacity=".45"/>`),
  camber: svg('<rect x="2" y="41" width="44" height="4" rx="2" opacity=".5"/><g transform="rotate(12 24 24)"><rect x="14" y="3" width="20" height="36" rx="6"/></g><path d="M24 4v34" stroke="#0a0f24" stroke-opacity=".5" stroke-width="2.5" stroke-dasharray="3 4"/>'),
  rimSize: line('<circle cx="24" cy="24" r="8" fill="currentColor"/><circle cx="24" cy="24" r="19" stroke-dasharray="5 5" stroke-width="4"/><path d="M27 21l10-10M29 10h8v8"/>'),
  rimWidth: svg('<rect x="16" y="5" width="16" height="38" rx="5"/><path d="M1 24l9-8v5h4v6h-4v5zM47 24l-9-8v5h-4v6h4v5z"/>'),
  offset: svg('<rect x="2" y="6" width="6" height="36" rx="3" opacity=".55"/><rect x="12" y="9" width="14" height="30" rx="5"/><path d="M47 24l-10-9v6h-8v6h8v6z"/>'),
  plate: svg(hole('M7 11h34c2.8 0 5 2.2 5 5v16c0 2.8-2.2 5-5 5H7c-2.8 0-5-2.2-5-5V16c0-2.8 2.2-5 5-5zM8 20v11h7V20zM18.5 20v11h7V20zM29 20v11h11V20z')),
  spinner: line('<path d="M24 5a19 19 0 1 0 19 19"/>', 7),
  off: line('<circle cx="24" cy="24" r="17"/><path d="M12 36L36 12"/>', 6),
  // Fallback glyphs shown behind catalog <img> icons that may not exist yet.
  glyphCar: svg(CAR_SIDE),
  glyphBody: svg(hole(CAR_BODY + CAR_WINDOWS)),
  glyphWheel: svg(WHEEL),
  wingLow: svg(`${REAR}<rect x="24" y="22" width="22" height="6" rx="2"/><rect x="29" y="27" width="4" height="5"/><rect x="38" y="27" width="4" height="5"/>`),
  wingHigh: svg(`${REAR}<rect x="28" y="12" width="4.5" height="20"/><rect x="38" y="12" width="4.5" height="20"/><rect x="20" y="7" width="27" height="7" rx="2.5"/>`),
  wingDucktail: svg('<path d="M3 42V31h25c7 0 11-5 17-13v24z"/>'),
  wingGt: svg(`${REAR}<path d="M30 32l2-14h4.5l-2 14zM39.5 32l2-14H46l-2 14z"/><rect x="19" y="12" width="28" height="6" rx="2.5"/><rect x="18" y="6" width="5" height="17" rx="2"/><rect x="43" y="6" width="5" height="17" rx="2"/>`),
  // Race HUD
  shift: svg('<path d="M24 4l19 18h-11L24 14.5 16 22H5zM24 22l19 18H32l-8-7.5L16 40H5z"/>'),
  nitro: svg(hole('M25 2c2.5 9.5 14 14.5 14 27.5a15 15 0 0 1-30 0c0-6.5 3-10 6.5-14 1 4 3 6.5 5.5 6.5 2-6.5.5-13 4-20zM24 44.5c-4.6 0-7-3.3-7-6.7 0-4.6 4.5-7 7-11.5 2.5 4.5 7 6.9 7 11.5 0 3.4-2.4 6.7-7 6.7z') + '<path d="M24 41c-2.4 0-3.6-1.6-3.6-3.3 0-2.4 2.3-3.6 3.6-6 1.3 2.4 3.6 3.6 3.6 6 0 1.7-1.2 3.3-3.6 3.3z"/>'),
  retry: svg('<path d="M24 5a19 19 0 1 1-18.4 23.8l7.6-2A11.2 11.2 0 1 0 15.6 15.2L21 20.6H5.2V4.8l4.8 4.8A18.9 18.9 0 0 1 24 5z"/>'),
  lights: `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="13" y="2" width="22" height="44" rx="7" fill="currentColor"/><circle cx="24" cy="12" r="5" fill="#ff3b30"/><circle cx="24" cy="24" r="5" fill="#ffcc00"/><circle cx="24" cy="36" r="5" fill="#34c759"/><circle cx="24" cy="12" r="5" fill="none" stroke="#0a0f24" stroke-opacity=".35" stroke-width="2"/><circle cx="24" cy="24" r="5" fill="none" stroke="#0a0f24" stroke-opacity=".35" stroke-width="2"/><circle cx="24" cy="36" r="5" fill="none" stroke="#0a0f24" stroke-opacity=".35" stroke-width="2"/></svg>`,
  // Drift HUD: a fat curved arrow each way, and the drift mode (a tyre trailing smoke)
  steerLeft: svg('<path d="M41 44h-9V29c0-5-3-8-8-8h-6v9L3 16 18 2v9h6c10.5 0 17 6.5 17 17z"/>'),
  steerRight: svg('<path d="M7 44h9V29c0-5 3-8 8-8h6v9l15-14L30 2v9h-6C13.5 11 7 17.5 7 28z"/>'),
  drift: svg(`${hole(`${ring(31, 29, 14)}${ring(31, 29, 5)}`)}<circle cx="12" cy="31" r="7" opacity=".55"/><circle cx="6" cy="24" r="5" opacity=".4"/><circle cx="14" cy="20" r="4.5" opacity=".45"/><circle cx="5" cy="35" r="4" opacity=".35"/>`),
  // Street race: a road bending away to a chequered flag; the wrong-way U-turn
  street: `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 45c2-11 8-15 16-17s12-6 12-14" stroke-width="12"/><path d="M6 45c2-11 8-15 16-17s12-6 12-14" stroke="#0a0f24" stroke-opacity=".55" stroke-width="2.5" stroke-dasharray="3 4"/><path d="M34 14V2.5" stroke-width="3"/><path d="M34 2.5h12v9H34z" fill="currentColor" stroke="none"/><path d="M34 2.5h4v4.5h-4zM42 2.5h4v4.5h-4zM38 7h4v4.5h-4z" fill="#0a0f24" fill-opacity=".6" stroke="none"/></svg>`,
  /** Destruction: a tower of blocks tumbling down, an impact burst where it was hit. */
  smash: svg('<rect x="4" y="33" width="12" height="12" rx="2" opacity=".6"/><rect x="17" y="33" width="12" height="12" rx="2"/><rect x="11" y="19" width="12" height="12" rx="2" transform="rotate(-20 17 25)" opacity=".75"/><rect x="21" y="5" width="11" height="11" rx="2" transform="rotate(32 26.5 10.5)"/><path d="M38 17l2.2 6.3 6.3-1.6-4 5.2 4.2 4.6-6.4.2-.6 6.4-4-5-5.3 3.4 1.5-6.2-5.7-3 6.3-1.6z"/>'),
  /** Kart: a go-kart from the side, big rear wheel, little front one, a helmeted driver at the wheel. */
  kart: svg('<path d="M3 31h37l5.5 4v2H3z"/><path d="M14.5 22.5c0-2 1.6-3.5 3.5-3.5h7c1.8 0 3.2 1.3 3.5 3l1.6 9H14z"/><path d="M27.5 23.5l9 6.5" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/><circle cx="21.5" cy="12.5" r="8.5"/><path d="M22.5 9.5h8.2c.7 0 1.1.5 1.1 1.1v4c0 .6-.5 1.1-1.1 1.1h-8.2z" fill="#0a0f24" fill-opacity=".6"/><circle cx="11.5" cy="37" r="8"/><circle cx="38.5" cy="38.5" r="6"/><circle cx="11.5" cy="37" r="3.2" fill="#0a0f24" fill-opacity=".5"/><circle cx="38.5" cy="38.5" r="2.4" fill="#0a0f24" fill-opacity=".5"/>'),
  /** A wooden block seen from a corner (the pieces knocked counter). */
  block: svg('<path d="M24 4l18 9-18 9-18-9z"/><path d="M6 15.5l16.5 8.3V44L6 35.6z" opacity=".55"/><path d="M42 15.5l-16.5 8.3V44L42 35.6z" opacity=".8"/>'),
  /** Loop-the-loop: a track that runs in, goes once round and out, a little car at the top. */
  loop: `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" aria-hidden="true" focusable="false"><path d="M2 42H21A14 14 0 1 1 27 42H46" stroke-width="7" stroke-linecap="round"/><rect x="18.5" y="14.5" width="11" height="6" rx="2.5" fill="currentColor" stroke="none"/><circle cx="21" cy="21" r="2.2" fill="currentColor" stroke="none"/><circle cx="27" cy="21" r="2.2" fill="currentColor" stroke="none"/></svg>`,
  /** Jump: a car springing up off a curved arrow. */
  jump: line('<path d="M7 41c6 0 10-2 13-8l4-9" stroke-width="7"/><path d="M15 22l9-11 8 12" stroke-width="7"/><path d="M31 41h13" stroke-width="5" opacity=".55"/>'),
  uturn: line('<path d="M14 43V20a10 10 0 0 1 20 0v11" stroke-width="8"/><path d="M23 29l11 13 11-13" stroke-width="8"/>'),
  trophy: svg('<path fill-rule="evenodd" d="M12 4h24v4h7v5c0 7-4 11-9.5 12-1.5 4-4 6.5-7 7.4V37h5v3h3v5H13v-5h3v-3h5v-4.6c-3-.9-5.5-3.4-7-7.4C8.5 24 5 20 5 13V8h7zM12 12H9v1c0 4 1.5 6.5 3.900 7.700A40 40 0 0 1 12 12zm24 0a40 40 0 0 1-.9 8.700C37.5 19.5 39 17 39 13v-1zM24 8.5l2 4 4.4.6-3.200 3.100.8 4.4-4-2.100-4 2.100.8-4.4-3.200-3.100 4.4-.6z"/>'),
  star: svg('<path d="M24 3l6.4 13 14.3 2.1-10.4 10.1 2.5 14.2L24 35.7 11.2 42.4l2.5-14.2L3.3 18.1 17.6 16z"/>'),
  // Menus
  /** Play: a fat arrow head with two speed bars behind it. */
  play: svg('<path d="M17 6.5c0-2 2.2-3.2 3.9-2.1l24 16.4c1.5 1 1.5 3.3 0 4.3l-24 16.4c-1.7 1.1-3.9-.1-3.9-2.1z"/><rect x="2" y="14" width="11" height="6" rx="3" opacity=".7"/><rect x="5" y="28" width="8" height="6" rx="3" opacity=".5"/>'),
  arrowLeft: svg('<path d="M30.5 4.5L11 24l19.5 19.5 6-6L23 24l13.5-13.5z"/>'),
  arrowRight: svg('<path d="M17.5 4.5L37 24 17.5 43.5l-6-6L25 24 11.5 10.5z"/>'),
  /** Back to the mode select: three cards fanned out. */
  menu: svg('<rect x="5" y="11" width="15" height="26" rx="3" transform="rotate(-14 12.5 24)" opacity=".55"/><rect x="28" y="11" width="15" height="26" rx="3" transform="rotate(14 35.5 24)" opacity=".55"/><rect x="15" y="6" width="18" height="32" rx="3.5"/><path d="M24 13l2 4.2 4.6.7-3.3 3.2.8 4.6-4.1-2.2-4.1 2.2.8-4.6-3.3-3.2 4.6-.7z" fill="#0a0f24" fill-opacity=".55"/>'),
  /** The garage (customise): a spray can with its mist. */
  spray: svg(`${hole('M14 18c0-2.2 1.8-4 4-4h10c2.2 0 4 1.8 4 4v24c0 2.2-1.8 4-4 4H18c-2.2 0-4-1.8-4-4zM18 24v14h10V24z')}<rect x="17" y="7" width="12" height="6" rx="2"/><rect x="21" y="3" width="6" height="5" rx="1.5"/><circle cx="36" cy="6" r="2.4"/><circle cx="41" cy="9" r="2"/><circle cx="37" cy="12" r="2.2"/><circle cx="44" cy="4" r="1.8"/><circle cx="43" cy="14" r="1.6"/>`),
} as const;

export type IconName = keyof typeof ICONS;
