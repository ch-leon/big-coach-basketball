import type { PixelBuffer } from '../../../art/pixel';

export type StoredFrame =
  | { format: 'indexed'; width: number; height: number; bytes: number; rows: Uint8Array; palette: Uint8Array }
  | { format: 'rgba'; width: number; height: number; bytes: number; pixels: Uint8Array };

const raw = (source: PixelBuffer): StoredFrame => {
  const pixels = new Uint8Array(source.data);
  return { format: 'rgba', width: source.w, height: source.h, bytes: pixels.byteLength, pixels };
};

export function storeFrame(source: PixelBuffer): StoredFrame {
  const { w: width, h: height, data } = source;
  if (width > 65535 || height > 255 || width * height !== data.length / 4) return raw(source);
  const indices = new Uint8Array(width * height);
  const colours = new Map<number, number>();
  const palette: number[] = [];
  for (let p = 0; p < indices.length; p++) {
    const at = p * 4, r = data[at]!, g = data[at + 1]!, b = data[at + 2]!, a = data[at + 3]!;
    if ((r | g | b | a) === 0) continue;
    const key = (((r * 256 + g) * 256 + b) * 256 + a);
    let index = colours.get(key);
    if (index === undefined) {
      if (palette.length === 255 * 4) return raw(source);
      index = colours.size + 1;
      colours.set(key, index);
      palette.push(r, g, b, a);
    }
    indices[p] = index;
  }
  // Row-span encoding follows the original chibi-current study's packRows approach.
  let top = height, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (indices[y * width + x]) {
    top = Math.min(top, y); bottom = y; break;
  }
  // The doubled contact picture is 352 pixels across. Use a second byte for
  // each row coordinate when needed, keeping the ordinary encoding unchanged.
  const wide = width > 255;
  const packed = new Uint8Array(indices.length + (wide ? 4 : 2) * height + 2);
  let n = 0;
  if (bottom < 0) { packed[n++] = 0; packed[n++] = 0; }
  else {
    packed[n++] = top; packed[n++] = bottom - top + 1;
    for (let y = top; y <= bottom; y++) {
      const start = y * width;
      let left = 0, end = width;
      while (left < width && !indices[start + left]) left++;
      while (end > left && !indices[start + end - 1]) end--;
      packed[n++] = left; packed[n++] = end - left;
      if (wide) { packed[n++] = left >>> 8; packed[n++] = (end - left) >>> 8; }
      for (let x = left; x < end; x++) packed[n++] = indices[start + x]!;
    }
  }
  const rows = packed.slice(0, n), colors = Uint8Array.from(palette);
  if (rows.byteLength + colors.byteLength >= data.byteLength) return raw(source);
  return { format: 'indexed', width, height, bytes: rows.byteLength + colors.byteLength, rows, palette: colors };
}

export function readFrame(frame: StoredFrame, target: PixelBuffer): void {
  if (target.w !== frame.width || target.h !== frame.height) throw new Error('Frame and target dimensions must match');
  target.data.fill(0);
  if (frame.format === 'rgba') { target.data.set(frame.pixels); return; }
  let n = 2, pos = frame.rows[0]! * frame.width;
  for (let y = 0; y < frame.rows[1]!; y++, pos += frame.width) {
    let dst = pos + frame.rows[n++]!, count = frame.rows[n++]!;
    if (frame.width > 255) { dst += frame.rows[n++]! * 256; count += frame.rows[n++]! * 256; }
    while (count-- > 0) {
      const index = frame.rows[n++]!, to = dst++ * 4;
      if (!index) continue;
      const at = (index - 1) * 4;
      target.data[to] = frame.palette[at]!; target.data[to + 1] = frame.palette[at + 1]!;
      target.data[to + 2] = frame.palette[at + 2]!; target.data[to + 3] = frame.palette[at + 3]!;
    }
  }
}
