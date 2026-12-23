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
  // Treat all four bytes as a single colour. The palette uses the same
  // byte order as the source, including RGB on pixels with zero alpha.
  const aligned = data.byteOffset % 4 === 0 ? data : data.slice();
  const pixels = new Uint32Array(aligned.buffer, aligned.byteOffset, width * height);
  const colours = new Map<number, number>();
  const palette: number[] = [];
  // Row-span encoding follows the original chibi-current study's packRows approach.
  let top = height, bottom = -1;
  for (let p = 0; p < pixels.length; p++) if (pixels[p]) { top = Math.floor(p / width); break; }
  for (let p = pixels.length - 1; p >= top * width; p--) if (pixels[p]) { bottom = Math.floor(p / width); break; }
  // The doubled contact picture is 352 pixels across. Use a second byte for
  // each row coordinate when needed, keeping the ordinary encoding unchanged.
  const wide = width > 255;
  const packed = new Uint8Array((width + (wide ? 4 : 2)) * Math.max(0, bottom - top + 1) + 2);
  let n = 0;
  if (bottom < 0) { packed[n++] = 0; packed[n++] = 0; }
  else {
    packed[n++] = top; packed[n++] = bottom - top + 1;
    for (let y = top; y <= bottom; y++) {
      const start = y * width;
      let left = 0, end = width;
      while (left < width && !pixels[start + left]) left++;
      while (end > left && !pixels[start + end - 1]) end--;
      packed[n++] = left; packed[n++] = end - left;
      if (wide) { packed[n++] = left >>> 8; packed[n++] = (end - left) >>> 8; }
      for (let x = left; x < end; x++) {
        const colour = pixels[start + x]!;
        if (colour === 0) { packed[n++] = 0; continue; }
        let index = colours.get(colour);
        if (index === undefined) {
          if (palette.length === 255) return raw(source);
          index = palette.push(colour);
          colours.set(colour, index);
        }
        packed[n++] = index;
      }
    }
  }
  const bytes = n + palette.length * 4;
  if (bytes >= data.byteLength) return raw(source);
  return { format: 'indexed', width, height, bytes, rows: packed.slice(0, n), palette: new Uint8Array(Uint32Array.from(palette).buffer) };
}

export function readFrame(frame: StoredFrame, target: PixelBuffer): void {
  if (target.w !== frame.width || target.h !== frame.height) throw new Error('Frame and target dimensions must match');
  if (frame.format === 'rgba') { target.data.set(frame.pixels); return; }
  const { data } = target;
  const aligned = data.byteOffset % 4 === 0;
  const pixels = aligned ? new Uint32Array(data.buffer, data.byteOffset, data.length / 4) : new Uint32Array(data.length / 4);
  if (aligned) pixels.fill(0);
  const { rows, width } = frame;
  const palette = new Uint32Array(frame.palette.buffer, frame.palette.byteOffset, frame.palette.byteLength / 4);
  let n = 2, pos = rows[0]! * width;
  for (let y = 0; y < rows[1]!; y++, pos += width) {
    let dst = pos + rows[n++]!, count = rows[n++]!;
    if (width > 255) { dst += rows[n++]! * 256; count += rows[n++]! * 256; }
    while (count-- > 0) {
      const index = rows[n++]!;
      if (index) pixels[dst] = palette[index - 1]!;
      dst++;
    }
  }
  if (!aligned) data.set(new Uint8Array(pixels.buffer));
}
