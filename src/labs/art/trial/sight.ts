/**
 * Keep both depth and possession. If a foreground jersey would hide the oval,
 * soften its ink only in the small area directly in front of the ball. The
 * ball itself is still drawn once by the holder, contact layer or live flight.
 */
export interface Sight { x: number; y: number; depth: number; gathering?: true }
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
export type Cutout = { x: number; y: number; scale: number; gathering?: true };

export function inFront(s: Surface, ball: Sight): Cutout | undefined {
  if (!s.visible || s.depth <= ball.depth) return;
  let x = (ball.x - s.x) / s.scaleX + s.width * s.originX;
  const y = (ball.y - s.y) / s.scaleY + s.height * s.originY;
  if (s.flipX) x = s.width - x;
  const scale = 1 / s.scaleX, radius = (ball.gathering ? 10 : outer) * scale;
  if (x < -radius || y < -radius || x > s.width + radius || y > s.height + radius) return;
  // The lab's scale is 1 or 1/2. Half a texture pixel is the finest sampling.
  return { x: Math.round(2 * x) / 2, y: Math.round(2 * y) / 2, scale, ...(ball.gathering ? { gathering: true } : {}) };
}

/** Leave the original upload and its cache entry intact. Use one scratch surface for all players. */
export function soften(source: Uint8ClampedArray, out: Uint8ClampedArray, width: number, a: Cutout): boolean {
  // A teammate can run across both forearms at the instant of the tuck.
  // Feather a little further so the receiving hands stay readable too.
  const edge = a.gathering ? 10 : outer;
  const r = edge * a.scale, h = source.length / (width * 4);
  const x0 = Math.max(0, Math.floor(a.x - r)), x1 = Math.min(width, Math.ceil(a.x + r));
  const y0 = Math.max(0, Math.floor(a.y - r)), y1 = Math.min(h, Math.ceil(a.y + r));
  let changed = false;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (width * y + x) * 4 + 3;
    if (!source[i]) continue;
    const d = Math.hypot(x + .5 - a.x, y + .5 - a.y) / a.scale;
    if (d >= edge) continue;
    if (!changed) { out.set(source); changed = true; }
    const t = Math.max(0, (d - inner) / (edge - inner));
    out[i] = Math.round(source[i] * (.06 + .94 * t * t * (3 - 2 * t)));
  }
  return changed;
}

/** Both shirts have the same resolution. Map each foreground texel to a
 * texel of the active player, including independently mirrored kits.
 * At a ruck only the bodies standing over the mark are cleared. During
 * a score the dive and trailing defenders can use the full frame. */
export function overlap(near: Surface, player: Surface, scoring = false) {
  if (!near.visible || !player.visible || near.depth <= player.depth ||
      near.y < player.y || near.y - player.y > (scoring ? 42 : 8) ||
      Math.abs(near.x - player.x) > (scoring ? 50 : 15) ||
      near.width !== player.width || near.height !== player.height || near.scaleX !== player.scaleX) return;
  const w = near.width, h = near.height;
  const dx = Math.round((near.x - player.x) / near.scaleX + w * (player.originX - near.originX));
  const dy = Math.round((near.y - player.y) / near.scaleY + h * (player.originY - near.originY));
  if (Math.abs(dx) >= w || Math.abs(dy) >= h) return;
  const start = dx + (near.flipX ? w - 1 : 0);
  return { x: player.flipX ? w - 1 - start : start, y: dy, step: player.flipX === near.flipX ? 1 : -1 };
}

/** Clear only ink directly over the active player's silhouette. Neither
 * sprite changes depth, and the original texture remains ready for reuse. */
export function reveal(source: Uint8ClampedArray, out: Uint8ClampedArray, width: number,
  player: Uint8ClampedArray, at: NonNullable<ReturnType<typeof overlap>>, changed = false) {
  const height = player.length / (4 * width);
  for (let y = Math.max(0, -at.y); y < Math.min(height, height - at.y); y++) {
    for (let x = 0, px = at.x; x < width; x++, px += at.step) {
      if (px < 0 || px >= width) continue;
      const i = (y * width + x) * 4 + 3;
      if (!source[i]) continue;
      const opacity = player[((y + at.y) * width + px) * 4 + 3]!;
      if (!opacity) continue;
      if (!changed) { out.set(source); changed = true; }
      out[i] = Math.round(out[i]! * (255 - opacity) / 255);
    }
  }
  return changed;
}
