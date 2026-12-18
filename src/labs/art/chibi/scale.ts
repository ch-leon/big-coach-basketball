import { ink, PixelBuffer } from './ink';

/** Sample a block using the closest original colour. Keep edge clusters dark and opaque. */
export function reduce(source: PixelBuffer, step: 2 | 4): PixelBuffer {
  const out = new PixelBuffer(source.w / step, source.h / step);
  const stride = source.w * 4;
  const block = new Uint8ClampedArray(step * step * 3);
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) {
      // The 2×2 path sees many fully transparent blocks outside the figure.
      const first = (y * stride + 4 * x) * step;
      if (step === 2 && !(source.data[first + 3] | source.data[first + 7] |
          source.data[first + stride + 3] | source.data[first + stride + 7])) continue;
      // Flat kit and skin areas need no nearest-colour search. Preserve the
      // coverage and tie rules below for edges, shading and transparent pixels.
      if (step === 2 && source.words && out.words) {
        const i = first / 4, row = i + source.w;
        const pixel = source.words[i];
        if (source.data[first + 3] === 255 && pixel === source.words[i + 1] &&
            pixel === source.words[row] && pixel === source.words[row + 1]) {
          out.words[y * out.w + x] = pixel;
          continue;
        }
      }
      let n = 0, red = 0, green = 0, blue = 0;
      for (let j = 0; j < step; j++) {
        for (let i = 0; i < step; i++) {
          const k = first + stride * j + 4 * i;
          if (!source.data[k + 3]) continue;
          red += block[n++] = source.data[k];
          green += block[n++] = source.data[k + 1];
          blue += block[n++] = source.data[k + 2];
        }
      }
      // Keep 12 of 16 samples for native, or at least half for the double-size drawing.
      const covered = n / 3;
      if (covered < (step === 4 ? 12 : 2)) continue;
      if (step === 2 && covered < 4) {
        out.set(x, y, ink);
        continue;
      }
      const factor = 1 / covered;
      let best = Infinity, index = 0;
      for (let k = 0; k < n; k += 3) {
        const score = (block[k] - red * factor) ** 2
          + 1.5 * (block[k + 1] - green * factor) ** 2 + (block[k + 2] - blue * factor) ** 2;
        if (score < best) { best = score; index = k; }
      }
      out.set(x, y, (block[index] << 16) | (block[index + 1] << 8) | block[index + 2]);
    }
  }
  if (step === 4) out.outline(ink);
  return out;
}
