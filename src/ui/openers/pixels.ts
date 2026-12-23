// src/ui/openers/pixels.ts — the openers' drawing in whole grid pixels: slabs, discs, beams, smoke, fire and
// confetti. Everything is filled row by row, so no edge is ever smoothed.
import { blend, easeIn, easeOut, INK, makeArt, scatter, type Stage } from './stage';

type Ctx = CanvasRenderingContext2D;

export function rect(g: Ctx, x: number, y: number, w: number, h: number, colour: string): void {
  g.fillStyle = colour;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** A slab whose ends lean one pixel in every `step` rows. */
export function slab(g: Ctx, x: number, y: number, w: number, h: number, colour: string, step = 4): void {
  g.fillStyle = colour;
  const l = Math.round(x); const t = Math.round(y); const wide = Math.round(w); const tall = Math.round(h);
  for (let r = 0; r < tall; r += step) g.fillRect(l + Math.floor((tall - r) / step), t + r, wide, Math.min(step, tall - r));
}

/** A slab with an ink edge and a lit top, for words to sit on. Returns its middle. */
export function board(g: Ctx, cx: number, cy: number, w: number, h: number, colour: string, edge = INK): void {
  const x = cx - w / 2 - h / 8; const y = cy - h / 2;
  slab(g, x - 2, y - 2, w + 4, h + 4, edge);
  slab(g, x, y, w, h, colour);
}

export function disc(g: Ctx, cx: number, cy: number, r: number, colour: string): void {
  g.fillStyle = colour;
  for (let y = -r; y <= r; y++) {
    const half = Math.round(Math.sqrt(r * r + r * 0.8 - y * y));
    if (half > 0) g.fillRect(Math.round(cx) - half, Math.round(cy) + y, half * 2, 1);
  }
}

/** A lit cone from (x0, top) to a pool at (x1, y1), in three hard steps of light. */
export function beam(g: Ctx, x0: number, x1: number, y1: number, half: number, colour: string, strength: number): void {
  if (strength <= 0) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = colour;
  // One shape a layer: hundreds of separate rows a frame is what a phone falls behind on.
  for (const [k, a] of [[1, 0.13], [0.72, 0.13], [0.42, 0.16]] as const) {
    g.globalAlpha = strength * a;
    g.beginPath();
    for (let y = -16; y < y1; y += 2) {
      const d = (y + 16) / (y1 + 16);
      const mid = x0 + (x1 - x0) * d; const w = Math.max(2, Math.round((3 + half * d) * k));
      g.rect(Math.round(mid) - w, y, w * 2, 2);
    }
    g.fill();
    const ry = Math.max(3, Math.round(half * 0.2 * k)); const rx = Math.round((3 + half) * k);
    g.globalAlpha = strength * a * 1.5;
    g.beginPath();
    for (let y = -ry; y <= ry; y++) {
      const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y / (ry + 0.5)) ** 2)));
      g.rect(Math.round(x1) - w, Math.round(y1) + y, w * 2, 1);
    }
    g.fill();
  }
  g.restore();
}

/** Puffs of smoke, drawn once a size, colour and shape: a knot of lobes, lit from the top left and shaded under. */
const clouds = new Map<string, HTMLCanvasElement>();
function cloud(r: number, colour: string, shape: number): HTMLCanvasElement {
  const key = `${colour}.${r}.${shape}`;
  const hit = clouds.get(key);
  if (hit) return hit;
  const g = makeArt(r * 4 + 4, r * 4 + 4); const c = r * 2 + 2;
  const lobes = Array.from({ length: 5 }, (_, i) => {
    const a = i * 1.257 + shape * 0.7; const own = 0.5 + 0.28 * scatter(i, shape + 20); const out = r * (1.05 - own * 0.5);
    return [Math.round(Math.cos(a) * out), Math.round(Math.sin(a) * out * 0.85), Math.max(1, Math.round(r * own))] as const;
  });
  const layer = (dy: number, shrink: number, tone: string): void => { for (const [x, y, size] of lobes) if (size - shrink > 0) disc(g, c + x, c + y + dy, size - shrink, tone); };
  if (r < 3) layer(0, 0, colour);
  else { layer(1, 0, blend(colour, INK, 0.3)); layer(0, 0, colour); disc(g, c, c, Math.round(r * 0.7), colour); disc(g, c - Math.round(r * 0.45), c - Math.round(r * 0.55), Math.max(1, Math.round(r * 0.35)), blend(colour, '#ffffff', 0.5)); }
  if (clouds.size > 240) clouds.clear();
  clouds.set(key, g.canvas);
  return g.canvas;
}

export interface Puffs { n: number; wide: number; up?: number; tall?: number; life?: number; size?: number; colours: readonly string[]; seed?: number }
/** Solid little clouds thrown out from (x, y). They shrink away rather than fade. */
export function puffs(g: Ctx, t: number, x: number, y: number, p: Puffs): void {
  const life = p.life ?? 0.6; const seed = p.seed ?? 1;
  if (t < 0 || t >= life) return;
  for (let i = 0; i < p.n; i++) {
    const own = life * (0.6 + 0.4 * scatter(i, seed)); if (t >= own) continue;
    const k = easeOut(t / own); const away = scatter(i, seed + 1) * 2 - 1;
    const size = (p.size ?? 9) * (0.45 + 0.55 * scatter(i, seed + 2)) * Math.min(1, 0.5 + t * 9) * (1 - (t / own) ** 2);
    puff(g, i, x + away * p.wide * k, y + (scatter(i, seed + 3) - 0.5) * (p.tall ?? 0) - scatter(i, seed + 4) * (p.up ?? 20) * k, size, p.colours[i % p.colours.length]!);
  }
}
function puff(g: Ctx, i: number, x: number, y: number, r: number, colour: string): void {
  if (r < 1) return;
  const c = cloud(Math.round(r * 0.8), colour, i % 5);
  g.drawImage(c, Math.round(x) - c.width / 2, Math.round(y) - c.height / 2);
}

/** From the outside in: colour, how much of the height it reaches, how much of the width it fills. */
const FLAME = [['#a81f12', 1, 1], ['#ec4a0c', 0.9, 0.86], ['#ff8a17', 0.74, 0.7], ['#ffc42e', 0.56, 0.52], ['#fff3b8', 0.36, 0.32]] as const;
const FLAME_LIFE = 1.15;
/** One jet of fire off the grass at (x, base), `t` seconds after it is lit: tongues that taper, lick and break off. */
function jet(g: Ctx, t: number, x: number, base: number, height: number, seed: number): void {
  if (t < 0 || t > FLAME_LIFE) return;
  const power = easeOut(t / 0.16) * (1 - easeIn((t - 0.45) / 0.7)); const tall = height * power;
  if (tall < 4) return;
  const wide = 15 * (0.6 + 0.4 * power);
  for (const [colour, reach, fill] of FLAME) {
    g.fillStyle = colour;
    const top = tall * reach * (0.93 + 0.07 * Math.sin(t * 31 + seed));
    for (let r = 0; r < top; r += 2) {
      const k = r / top;
      // Fat just off the ground, then to a point; two waves climb it and pull it from side to side.
      const body = (0.62 + 0.38 * Math.sin(Math.min(1, k * 3) * Math.PI / 2)) * (1 - k) ** 0.7;
      const lick = Math.sin(r * 0.16 - t * 26 + seed * 2) * 4 * k + Math.sin(r * 0.07 - t * 17 + seed) * 5 * k;
      const rough = Math.sin(r * 0.33 - t * 38 + seed * 5) * 2.4 * (0.3 + k);
      const half = Math.round(wide * fill * body + rough * fill);
      if (half > 0) g.fillRect(Math.round(x + lick) - half, Math.round(base) - r - 2, half * 2, 2);
    }
  }
  for (let i = 0; i < 7; i++) { // tongues off the top
    const k = (scatter(i, seed) + t * 2.1) % 1; const size = Math.round(5 * (1 - k) * power);
    if (size > 0) disc(g, x + (scatter(i, seed + 1) - 0.5) * 22 + Math.sin(t * 20 + i) * 3, base - tall * (0.8 + k * 0.45), size, k < 0.35 ? '#ff8a17' : k < 0.65 ? '#ec4a0c' : '#a81f12');
  }
  g.fillStyle = '#ffd84a';
  for (let i = 0; i < 16; i++) { // sparks
    const k = (scatter(i, seed + 6) + t * 1.5) % 1; const size = k < 0.55 ? 2 : 1;
    if (power > 0.2) g.fillRect(Math.round(x + (scatter(i, seed + 7) - 0.5) * 70 * k), Math.round(base - (0.3 + k) * height * 0.95), size, size);
  }
}

/** How long the fire and the confetti go on after the riff (s). */
export const FIREWORKS_S = 3.2;
/** The run-out's fire at both ends of the picture, twice, then confetti in both clubs' colours. */
export function fireworks(s: Stage, t: number, colours: readonly string[]): void {
  const { g, w, h } = s; const tall = h * 0.68;
  for (const [i, [x, at]] of ([[14, 0], [w - 14, 0], [58, 0.5], [w - 58, 0.5]] as const).entries()) {
    jet(g, t - at, x, h + 4, tall, i + 1);
    jet(g, t - at - 1.05, x, h + 4, tall * 0.72, i + 9);
  }
  if (t > FIREWORKS_S) return;
  for (let i = 0; i < 90; i++) {
    const side = i % 2; const d = 1.4; const glide = (1 - Math.exp(-d * t)) / d;
    const x = (side ? w + 4 : -4) + (60 + scatter(i, 1) * 210) * (side ? -1 : 1) * glide;
    const y = h * 0.8 - (120 + scatter(i, 2) * 165) * glide + 30 * t * t;
    if (y > h || t > FIREWORKS_S - 0.5 * scatter(i, 4)) continue;
    // A square of paper turning over: wide, edge on, wide.
    const turn = Math.abs(Math.cos(t * (5 + scatter(i, 3) * 5) + i));
    g.fillStyle = colours[i % colours.length]!;
    g.fillRect(Math.round(x), Math.round(y), 3, turn > 0.66 ? 3 : turn > 0.3 ? 2 : 1);
  }
}

/** A straight run of whole pixels. */
export function line(g: Ctx, x0: number, y0: number, x1: number, y1: number, colour: string, thick = 1): void {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  g.fillStyle = colour;
  for (let i = 0; i <= n; i++) g.fillRect(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), thick, thick);
}
