// Where leaving a mode goes: the mode select (Home in the race, the result's menu button) or the
// garage (the result's garage button). The result asks for the garage here and then leaves the mode as
// Home would; main.ts reads the wish once when the mode has closed. No plumbing through every run.
export type ExitTo = 'menu' | 'garage';

let wish: ExitTo = 'menu';

export function requestExit(to: ExitTo): void { wish = to; }

/** The wish for this exit; it resets to the menu. */
export function takeExit(): ExitTo {
  const w = wish;
  wish = 'menu';
  return w;
}
