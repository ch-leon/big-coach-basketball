import { ink, PixelBuffer } from './ink';

function colourDistance(data: Uint8ClampedArray, i: number, red: number, green: number, blue: number) {
  return (data[i] - red) ** 2 + 1.5 * (data[i + 1] - green) ** 2 + (data[i + 2] - blue) ** 2;
}

function reduceHalf(source: PixelBuffer, out: PixelBuffer, words: Uint32Array, target: Uint32Array) {
  const { data, w } = source;
  const stride = w * 4;
  for (let y = 0; y < out.h; y++) {
    for (let x = 0, i = 2 * y * stride; x < out.w; x++, i += 8) {
      const j = i + stride;
      const a = data[i + 3], b = data[i + 7], c = data[j + 3], d = data[j + 7];
      if (!(a | b | c | d)) continue;
      if (!(a && b && c && d)) {
        if (Number(!!a) + Number(!!b) + Number(!!c) + Number(!!d) >= 2) out.set(x, y, ink);
        continue;
      }
      const first = i / 4, next = first + w;
      const pixel = words[first];
      if (a === 255 && pixel === words[first + 1] && pixel === words[next] && pixel === words[next + 1]) {
        target[y * out.w + x] = pixel;
        continue;
      }
      const red = (data[i] + data[i + 4] + data[j] + data[j + 4]) * .25;
      const green = (data[i + 1] + data[i + 5] + data[j + 1] + data[j + 5]) * .25;
      const blue = (data[i + 2] + data[i + 6] + data[j + 2] + data[j + 6]) * .25;
      // Strict comparisons keep the first sample when the distances tie.
      let chosen = i, best = colourDistance(data, i, red, green, blue);
      const right = colourDistance(data, i + 4, red, green, blue);
      if (right < best) { chosen = i + 4; best = right; }
      const below = colourDistance(data, j, red, green, blue);
      if (below < best) { chosen = j; best = below; }
      if (colourDistance(data, j + 4, red, green, blue) < best) chosen = j + 4;
      if (data[chosen + 3] === 255) target[y * out.w + x] = words[chosen / 4];
      else out.set(x, y, (data[chosen] << 16) | (data[chosen + 1] << 8) | data[chosen + 2]);
    }
  }
}

/** Sample a block using the closest original colour. Keep edge clusters dark and opaque. */
export function reduce(source: PixelBuffer, step: 2 | 4): PixelBuffer {
  const out = new PixelBuffer(source.w / step, source.h / step);
  if (step === 2 && source.words && out.words && source.w % 2 === 0 && source.h % 2 === 0) {
    reduceHalf(source, out, source.words, out.words);
    return out;
  }
  const stride = source.w * 4;
  const block = new Uint8ClampedArray(step * step * 3);
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) {
      const first = (y * stride + 4 * x) * step;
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
