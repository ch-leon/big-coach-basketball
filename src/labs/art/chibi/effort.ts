import { chalk, ink, tools, type Colour, type P, type PixelBuffer } from './ink';

export type Effort = 'tired' | 'spent' | 'exhale';

/** Paint on the mounted face so the same head can be reused on the next fresh frame. */
export function showEffort(out: PixelBuffer, at: P, c: Colour, facing: 'front' | 'side',
  effort: Effort, blink: boolean, native: boolean) {
  const side = facing === 'side', spent = effort !== 'tired';
  const { f, g, r, l } = tools(out, ...at);
  const mouth = 0x431c31, tongue = 0xe36465;
  if (native) {
    // Two rows for the mouth and one small glint by the temple at match size.
    const x = side ? 40 : 28;
    r(mouth, x, 48, side ? 12 : 20, 4);
    r(c.skin[2], x, 52, side ? 12 : 16, 4);
    if (spent) {
      r(mouth, x + 4, 52, 8, 4);
      if (effort === 'spent') r(tongue, x + 4, 52, 4, 4);
      r(0xb5efff, side ? 28 : 16, 36, 4, 8);
    } else r(chalk, x + 4, 48, side ? 4 : 12, 4);
    return;
  }
  // Pull the smile flat, then open the jaw as the player stops for breath.
  const x = side ? 45 : 36;
  if (spent) {
    const w = effort === 'exhale' ? 4 : 6;
    f(c.skin[2], x - (side ? 7 : 10), 48, x + (side ? 5 : 9), 48, x + 4, 55, x - 5, 55);
    g(mouth, ink, x - w, 51, x - 3, 48, x + 2, 48, x + w, 51, x + 3, 55, x - 3, 55);
    r(tongue, x - 2, 53, 5, 2);
    if (effort === 'spent') r(chalk, x - 3, 49, 6, 2);
    if (!blink) {
      // Heavy upper lids still leave a glint and a visible direction of gaze.
      for (const eye of side ? [36] : [21, 42]) {
        const width = side ? 11 : eye === 21 ? 10 : 7;
        r(c.skin[2], eye, 33, width, 3);
        r(ink, eye, 36, width, 2);
        r(chalk, eye + width - 4, 38, 2, 1);
      }
    }
    const temple = side ? 29 : 16;
    g(0x81c9e3, 0x334062, temple, 31, temple + 3, 38, temple + 2, 41, temple - 2, 41, temple - 3, 38);
    r(0xe5ffff, temple - 1, 36, 2, 4);
  } else {
    const w = side ? 6 : 9;
    f(c.skin[2], x - w, 48, x + w, 48, x + 4, 55, x - 5, 55);
    g(mouth, ink, x - w, 51, x - 3, 48, x + 3, 48, x + w, 51, x + 3, 52, x - 4, 52);
    l(chalk, x - 4, 50, x + 3, 50);
    l(chalk, x - 3, 49, x + 2, 49);
  }
}
