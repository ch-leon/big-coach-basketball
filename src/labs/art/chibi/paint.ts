import { PixelBuffer } from '../../../art/pixel';

// One native word per RGBA pixel. Keep the byte layout used by ImageData.
const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
function opaque(c: number) {
  return littleEndian
    ? 0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >>> 16) & 255)
    : (c << 8) | 255;
}

/**
 * The lab paints a 176 × 168 master per new pose. Keep the game's blend,
 * stroke and pixel-centre rules. Specialise only the hot paths for flat ink.
 */
export class PaintBuffer extends PixelBuffer {
  // PaintBuffer is also used for heads and overlays. A view shares the backing
  // store and remains valid when caller-supplied pixels have a nonzero offset.
  readonly words?: Uint32Array = this.data.byteOffset % 4 === 0
    ? new Uint32Array(this.data.buffer, this.data.byteOffset, this.w * this.h) : undefined;

  override set(x: number, y: number, color: number, alpha = 1) {
    if (alpha !== 1) return super.set(x, y, color, alpha);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    if (!this.words) return super.set(x, y, color);
    this.words[Math.floor(y) * this.w + Math.floor(x)] = opaque(color);
  }

  override blit(src: PixelBuffer, ox = 0, oy = 0) {
    if (!(src instanceof PaintBuffer) || !src.words || !this.words || !Number.isInteger(ox) || !Number.isInteger(oy)) {
      return super.blit(src, ox, oy);
    }
    const start = Math.max(0, -ox), end = Math.min(src.w, this.w - ox);
    const last = Math.min(src.h, this.h - oy);
    for (let y = Math.max(0, -oy); y < last; y++) {
      let i = y * src.w + start, j = (y + oy) * this.w + start + ox;
      for (let x = start; x < end; x++, i++, j++) {
        const alpha = src.data[4 * i + 3];
        if (alpha === 255) this.words[j] = src.words[i];
        else if (alpha) this.set(x + ox, y + oy, src.get(x, y).color, alpha / 255);
      }
    }
  }

  override fillPoly(pts: readonly { x: number; y: number }[], color: number, shade?: (x: number, y: number) => number) {
    if (shade || !this.words) return super.fillPoly(pts, color, shade);
    if (pts.length < 3) return;
    let top = this.h, bottom = -1;
    for (const p of pts) {
      top = Math.min(top, p.y);
      bottom = Math.max(bottom, p.y);
    }
    const last = Math.min(this.h - 1, Math.floor(bottom - .5));
    const pixel = opaque(color);
    // Reuse one short sorted list for all rows, usually just two crossings.
    const xs: number[] = [];
    for (let y = Math.max(0, Math.ceil(top - .5)); y <= last; y++) {
      const cy = y + .5;
      let n = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[i + 1 === pts.length ? 0 : i + 1];
        if ((a.y <= cy) === (b.y <= cy)) continue;
        const x = a.x + ((cy - a.y) / (b.y - a.y)) * (b.x - a.x);
        let j = n++;
        while (j > 0 && xs[j - 1] > x) {
          xs[j] = xs[j - 1];
          j--;
        }
        xs[j] = x;
      }
      for (let i = 0; i + 1 < n; i += 2) {
        const start = Math.max(0, Math.ceil(xs[i] - .5));
        const end = Math.min(this.w - 1, Math.floor(xs[i + 1] - .5));
        const row = y * this.w;
        for (let k = row + start; k <= row + end; k++) this.words[k] = pixel;
      }
    }
  }

  override outline(color: number) {
    // A silhouette is mostly empty space. Collect its outside neighbours from the
    // opaque side, then paint. Delaying writes prevents the edge growing twice.
    const { w, h, data } = this;
    const edge: number[] = [];
    const stride = 4 * w;
    for (let y = 0, i = 3; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4) {
        if (!data[i]) continue;
        if (x && !data[i - 4]) edge.push(i - 4);
        if (x + 1 < w && !data[i + 4]) edge.push(i + 4);
        if (y && !data[i - stride]) edge.push(i - stride);
        if (y + 1 < h && !data[i + stride]) edge.push(i + stride);
      }
    }
    const r = (color >> 16) & 255, g = (color >> 8) & 255, b = color & 255;
    for (const i of edge) {
      data[i - 3] = r;
      data[i - 2] = g;
      data[i - 1] = b;
      data[i] = 255;
    }
  }
}
