/**
 * Keep both depth and possession. If a foreground jersey would hide the oval,
 * soften its ink only in the small area directly in front of the ball. The
 * ball itself is still drawn once by the holder, contact layer or live flight.
 */
export interface Sight { x: number; y: number; depth: number }
export interface Surface extends Sight {
  visible: boolean;
  flipX: boolean;
  width: number;
  height: number;
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
}

const outer = 5.5, inner = 3.4;
export type Cutout = { x: number; y: number; scale: number };

export function inFront(s: Surface, ball: Sight): Cutout | undefined {
  if (!s.visible || s.depth <= ball.depth) return;
  let x = (ball.x - s.x) / s.scaleX + s.width * s.originX;
  const y = (ball.y - s.y) / s.scaleY + s.height * s.originY;
  if (s.flipX) x = s.width - x;
  const scale = 1 / s.scaleX, radius = outer * scale;
  if (x < -radius || y < -radius || x > s.width + radius || y > s.height + radius) return;
  // The lab's scale is 1 or 1/2. Half a texture pixel is the finest sampling.
  return { x: Math.round(2 * x) / 2, y: Math.round(2 * y) / 2, scale };
}

/** Leave the original upload and its cache entry intact. Use one scratch surface for all players. */
export function soften(source: Uint8ClampedArray, out: Uint8ClampedArray, width: number, a: Cutout): boolean {
  const r = outer * a.scale, h = source.length / (width * 4);
  const x0 = Math.max(0, Math.floor(a.x - r)), x1 = Math.min(width, Math.ceil(a.x + r));
  const y0 = Math.max(0, Math.floor(a.y - r)), y1 = Math.min(h, Math.ceil(a.y + r));
  let changed = false;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (width * y + x) * 4 + 3;
    if (!source[i]) continue;
    const d = Math.hypot(x + .5 - a.x, y + .5 - a.y) / a.scale;
    if (d >= outer) continue;
    if (!changed) { out.set(source); changed = true; }
    const t = Math.max(0, (d - inner) / (outer - inner));
    out[i] = Math.round(source[i] * (.06 + .94 * t * t * (3 - 2 * t)));
  }
  return changed;
}
