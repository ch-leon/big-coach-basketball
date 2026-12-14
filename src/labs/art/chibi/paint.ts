import { PixelBuffer } from '../../../art/pixel';

/**
 * The lab paints a 176 × 168 master per new pose. Keep the game's blend,
 * stroke and pixel-centre rules. Specialise only the hot paths for flat ink.
 */
export class PaintBuffer extends PixelBuffer {
  override set(x: number, y: number, color: number, alpha = 1) {
    if (alpha !== 1) return super.set(x, y, color, alpha);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const k = (Math.floor(y) * this.w + Math.floor(x)) * 4;
    this.data[k] = (color >> 16) & 255;
    this.data[k + 1] = (color >> 8) & 255;
    this.data[k + 2] = color & 255;
    this.data[k + 3] = 255;
  }

  override fillPoly(pts: readonly { x: number; y: number }[], color: number, shade?: (x: number, y: number) => number) {
    if (shade) return super.fillPoly(pts, color, shade);
    if (pts.length < 3) return;
    let top = this.h, bottom = -1;
    for (const p of pts) {
      top = Math.min(top, p.y);
      bottom = Math.max(bottom, p.y);
    }
    const last = Math.min(this.h - 1, Math.floor(bottom - .5));
    const red = (color >> 16) & 255, green = (color >> 8) & 255, blue = color & 255;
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
        let k = (y * this.w + start) * 4;
        for (let x = start; x <= end; x++) {
          this.data[k++] = red;
          this.data[k++] = green;
          this.data[k++] = blue;
          this.data[k++] = 255;
        }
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
