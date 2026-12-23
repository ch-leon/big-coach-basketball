// Pixel-centre sampled components. No subpixel transforms, filters, or file textures.
import { mix, shade } from '../../../art/pixel';
import { PaintBuffer as PixelBuffer } from './paint';
import { luminance, type Kit } from '../../../art/match/kit';
import type { Appearance } from '../../../art/prototype/player';

export { mix, PixelBuffer };
export type P = [x: number, y: number];
export type Ramp = [deep: number, shadow: number, base: number, light: number, glint: number];
export const ink = 0x191629,
  chalk = 0xfff6df;
export const cloth: Ramp = [0x6b5261, 0xbd9078, 0xf0d39f, 0xffebc8, 0xfffaed];
export const sum = (a: P, x: number, y: number): P => [a[0] + x, a[1] + y];
export function dye(c: number): Ramp {
  const dark = luminance(c) < 75;
  return [
    mix(shade(c, 0.47), 0x18132a, 0.48),
    mix(shade(c, 0.74), 0x21193e, 0.18),
    c,
    mix(c, 0xedeafa, dark ? 0.18 : 0.26),
    mix(c, 0xfff7e3, 0.58),
  ];
}
// The original band and boot detailing stay with the player when the jersey changes.
export const studyBand = dye(0xe43146);
export const studyPearl = 0xf6f5fd;
const bootStripe = dye(0x263f73)[1];

/** The skin and hair ramps, which need no kit. */
export function complexion(look: Pick<Appearance, 'skin' | 'hair' | 'head'>): { skin: Ramp; hair: Ramp } {
  const skins: Record<number, Ramp> = {
    0xf3c9a0: [0x74383a, 0xc66b56, 0xed946c, 0xffbc8f, 0xffdcaf],
    0xd59a68: [0x5d2a31, 0x9a4636, 0xc86c45, 0xec9863, 0xffbf89],
    0xb97a4e: [0x502536, 0x8d4033, 0xb85f3d, 0xd88250, 0xf4ae6d],
    0x8a5636: [0x401e2a, 0x6b322b, 0x91462f, 0xb66541, 0xe59760],
  };
  const skin = skins[look.skin] || dye(look.skin);
  const chocolate: Ramp = [0x241823, 0x472724, 0x713e28, 0xa55932, 0xe59452];
  const hair: Ramp =
    look.hair === 0x16141c
      ? [0x141425, 0x201c30, 0x342939, 0x54404a, 0x926450]
      : look.hair === 0x3a2416
        ? look.head === 'mullet'
          ? chocolate
          : [0x1c1520, 0x311e23, 0x4a2a26, 0x71412f, 0xa55c3b]
        : dye(look.hair);
  return { skin, hair };
}

export function palette(look: Appearance, kit: Kit, piping?: number, shorts?: number) {
  const { skin, hair } = complexion(look);
  const top = dye(kit.jersey);
  const trim = dye(kit.trim);
  const pants = dye(shorts ?? kit.shorts);
  // The catalogue has authored accents. Club designs keep the match resolver’s
  // existing shade, shorts and sock roles, with a highlight for the piping.
  if (piping === undefined) {
    top[1] = kit.jerseyShade;
    top[3] = kit.jerseyLight;
    trim[1] = kit.trimShade;
  }
  if (shorts === undefined) pants[1] = kit.shortsShade;
  const pipe = dye(piping ?? trim[3]);
  const sleeves = kit.pattern === 'sleeves';
  return {
    skin, hair, top, trim, pipe, pants,
    sleeve: sleeves ? trim : top,
    cuff: sleeves ? top : trim,
    sock: dye(kit.sock),
    hoop: dye(kit.sockHoop),
    pattern: kit.pattern,
    boot: dye(look.boots), bootStripe,
  };
}
export type Colour = ReturnType<typeof palette>;
type MapPoint = (x: number, y: number) => P;
export function tools(b: PixelBuffer, ox = 0, oy = 0, mapping?: MapPoint) {
  const pt = (x: number, y: number): P => {
    const v: P = mapping ? mapping(x, y) : [x, y];
    return [Math.round(ox + v[0]), Math.round(oy + v[1])];
  };
  const points = (v: number[]) => {
    const p: { x: number; y: number }[] = [];
    for (let i = 0; i < v.length; i += 2) {
      const [x, y] = pt(v[i], v[i + 1]);
      p.push({ x, y });
    }
    return p;
  };
  // Polygon coordinates are pixel centres, inclusive at both edges.
  function f(c: number, ...v: number[]) {
    const p = points(v);
    b.fillPoly(p, c);
    b.strokePoly(p, c);
  }
  function g(c: number, edge: number, ...v: number[]) {
    const p = points(v);
    b.fillPoly(p, c);
    b.strokePoly(p, edge);
  }
  function l(c: number, ...v: number[]) {
    for (let i = 0; i < v.length - 2; i += 2) b.line(...pt(v[i], v[i + 1]), ...pt(v[i + 2], v[i + 3]), c);
  }
  function r(c: number, x: number, y: number, w = 1, h = 1) {
    if (mapping) f(c, x, y, x + w - 1, y, x + w - 1, y + h - 1, x, y + h - 1);
    else b.fillRect(ox + x, oy + y, w, h, c);
  }
  function oval(c: number, x: number, y: number, rx: number, ry: number) {
    for (let j = -ry; j <= ry; j++) {
      const s = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j * j) / (ry + 0.27) ** 2)));
      b.line(...pt(x - s, y + j), ...pt(x + s, y + j), c);
    }
  }
  return { f, g, l, r, oval };
}
