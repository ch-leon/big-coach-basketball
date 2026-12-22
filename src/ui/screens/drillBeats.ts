import { DRILL_SCENE_WIDTH as WIDTH, rect } from './drillSet';

export const DRILL_DURATION_MS = 3300;
export const clamp = (t: number) => Math.max(0, Math.min(1, t));
export function smooth(t: number): number {
  t = clamp(t);
  return t * t * (3 - 2 * t);
}
export const frame = (progress: number) => Math.round(clamp(progress) * 8);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const station = (i: number, count: number, spacing = 105) => WIDTH / 2 + (i - (count - 1) / 2) * spacing;

export function dust(ctx: CanvasRenderingContext2D, x: number, y: number, elapsed: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const life = ((elapsed + i * 67) % 340) / 340;
    const size = i % 3 + 2;
    rect(ctx, life < .5 ? '#dfcf8dcc' : '#dbc8866e', x - life * (22 + i * 4), y - life * (3 + i * 2), size, 2);
  }
}
