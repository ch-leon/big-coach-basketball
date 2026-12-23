// src/art/appIcon.ts — the app icon's pixels (BAK-204, #363; Leon's pitch art, 18 Dec 2026).
// The art is src/art/appIcon.png: an isometric pitch with goalposts on a near-black field.
// scripts/gen-icons.mjs decodes it and these functions fit it to every icon and launch
// screen: the near-black is keyed out, the pitch is cropped to its edges and scaled into
// the size asked for, on the brand's app colour or on nothing. Nothing in the game imports
// this file. Pure: RGBA bytes in and out, no Node or DOM.

/** An RGBA image. */
export interface Rgba {
  width: number;
  height: number;
  rgba: Uint8Array;
}

/** '#rrggbb' → [r, g, b]. */
export function hexRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`icon colour must be #rrggbb, got ${hex}`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

/** The art's field is near-black (#010208, give or take the compression); nothing in the pitch is that dark. */
const FIELD_MAX = 24;

/**
 * The art with its near-black field made transparent, cropped to what is left. Icons then
 * lay it on the brand's own app colour, so the launcher, the launch screen and the
 * loading screen are one colour.
 */
export function keyArt(art: Rgba): Rgba {
  const { width, height, rgba } = art;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  const keep = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (rgba[i + 3]! === 0 || Math.max(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!) <= FIELD_MAX) continue;
      keep[y * width + x] = 1;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  if (x1 < 0) throw new Error('icon art is all field');
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!keep[(y + y0) * width + x + x0]) continue;
      const i = ((y + y0) * width + x + x0) * 4;
      out.set(rgba.subarray(i, i + 4), (y * w + x) * 4);
    }
  }
  return { width: w, height: h, rgba: out };
}

/**
 * A size × size icon: the keyed art scaled to `widthFrac` of the size and centred, over
 * `background` ('#rrggbb', opaque) or over nothing (transparent). Downscaling averages
 * each output pixel's whole box of source pixels, weighted by their alpha, so small
 * launcher sizes stay smooth.
 */
export function placeArt(art: Rgba, size: number, widthFrac: number, background: string | null): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const bg = background ? hexRgb(background) : null;
  if (bg) for (let i = 0; i < size * size; i++) out.set([bg[0], bg[1], bg[2], 255], i * 4);
  const scale = (size * widthFrac) / art.width;
  const w = art.width * scale, h = art.height * scale;
  const left = (size - w) / 2, top = (size - h) / 2;
  for (let y = Math.max(0, Math.floor(top)); y < Math.min(size, Math.ceil(top + h)); y++) {
    const sy0 = Math.max(0, Math.floor((y - top) / scale));
    const sy1 = Math.min(art.height, Math.max(sy0 + 1, Math.ceil((y + 1 - top) / scale)));
    for (let x = Math.max(0, Math.floor(left)); x < Math.min(size, Math.ceil(left + w)); x++) {
      const sx0 = Math.max(0, Math.floor((x - left) / scale));
      const sx1 = Math.min(art.width, Math.max(sx0 + 1, Math.ceil((x + 1 - left) / scale)));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          const i = (sy * art.width + sx) * 4;
          const al = art.rgba[i + 3]!;
          r += art.rgba[i]! * al; g += art.rgba[i + 1]! * al; b += art.rgba[i + 2]! * al; a += al; n++;
        }
      }
      if (a === 0) continue;
      const cover = a / (n * 255);
      const o = (y * size + x) * 4;
      const cr = r / a, cg = g / a, cb = b / a;
      if (bg) {
        out[o] = Math.round(cr * cover + bg[0] * (1 - cover));
        out[o + 1] = Math.round(cg * cover + bg[1] * (1 - cover));
        out[o + 2] = Math.round(cb * cover + bg[2] * (1 - cover));
      } else {
        out[o] = Math.round(cr); out[o + 1] = Math.round(cg); out[o + 2] = Math.round(cb);
        out[o + 3] = Math.round(cover * 255);
      }
    }
  }
  return out;
}
