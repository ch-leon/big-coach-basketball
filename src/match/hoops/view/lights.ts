// src/match/hoops/view/lights.ts — a home court's own lights: the Tin Shed's one good lamp,
// which isn't that good, and The Arena's spotlights on the centre circle until the tip-off.
// `spotlight` is a function of the match's own time, so a seek lands on the right light. Two
// pictures at most, drawn once; a frame only sets their alpha.
import type Phaser from 'phaser';
import { TICK_S } from '../../core/engine';
import { HOOPS } from '../knobs';
import { arenaMap } from './art/arena';
import type { HallLevel } from './art/hall';
import { courtToWorld } from './layout';

/** Over the players and the near crowd, under the pop-ups. */
const DEPTH = 9e5;
/** The spotlights stay down this long into the match, then the house lights come up over the next stretch, seconds. */
const HOLD_S = 0.6;
const FADE_S = 1.6;
/** The lamp dips twice in each stretch this long, ms: far below three flashes a second, and over one patch of floor only. */
const FLICKER_MS = 7300;
const DIPS: readonly (readonly [number, number, number])[] = [[5200, 5330, 0.35], [5650, 5900, 0.15]];

/** How far down the house lights are at a match time: 1 before the tip, 0 once play is under way. */
export function spotlight(tick: number): number {
  return Math.max(0, Math.min(1, 1 - (tick * TICK_S - HOLD_S) / FADE_S));
}

/** The lamp's strength, 0..1, by the clock on the wall; steady while the match is paused and for anyone who asked for less motion. */
export function lamp(ms: number, still: boolean): number {
  if (still) return 1;
  const t = ms % FLICKER_MS;
  return DIPS.find(([from, to]) => t >= from && t < to)?.[2] ?? 1;
}

/** A beam from a lamp to all of its round pool on the floor, `w` wide: the pool's near edge closes it, so no line shows across the middle. */
function beam(g: Phaser.GameObjects.Graphics, lampX: number, lampY: number, x: number, y: number, w: number): void {
  const points = [{ x: lampX, y: lampY }];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI;
    points.push({ x: x + (Math.cos(a) * w) / 2, y: y + (Math.sin(a) * w) / 4 });
  }
  g.fillPoints(points as Phaser.Math.Vector2[], true);
}

export class HallLights {
  private glow: Phaser.GameObjects.Graphics | null = null;
  private dark: Phaser.GameObjects.Graphics | null = null;
  private still = false;

  constructor(private readonly scene: Phaser.Scene, private readonly level: HallLevel) {}

  create(): void {
    if (this.level !== 0 && this.level !== 3) return;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const { length, width } = HOOPS.court;
    const mid = courtToWorld(length / 2, width / 2);
    if (this.level === 0) {
      // Under the roof by the far wall, over the half-way line.
      const at = courtToWorld(length / 2, 1.5);
      const top = at.y - 74;
      const g = (this.glow = this.scene.add.graphics().setDepth(DEPTH).setBlendMode('ADD'));
      for (const [w, a] of [[150, 0.05], [104, 0.05], [58, 0.06]] as const) {
        g.fillStyle(0xffdf9a, a).fillEllipse(at.x, at.y + 6, w, w / 2);
        beam(g, at.x, top, at.x, at.y + 6, w);
      }
      g.fillStyle(0xfff3c9, 0.9).fillEllipse(at.x, top + 2, 12, 5);
      this.scene.add.graphics().setDepth(DEPTH)
        .fillStyle(0x3a3f44).fillRect(at.x - 0.5, top - 40, 1, 36).fillTriangle(at.x, top - 6, at.x - 9, top + 1, at.x + 9, top + 1);
      return;
    }
    const map = arenaMap();
    this.dark = this.scene.add.graphics().setDepth(DEPTH).fillStyle(0x070a18, 0.62).fillRect(map.x - 400, map.y - 400, map.w + 800, map.h + 800);
    const g = (this.glow = this.scene.add.graphics().setDepth(DEPTH + 1).setBlendMode('ADD'));
    for (const [w, a] of [[118, 0.11], [92, 0.11]] as const) g.fillStyle(0xfff1cf, a).fillEllipse(mid.x, mid.y, w, w / 2);
    for (const x of [-250, -90, 90, 250]) beam(g.fillStyle(0xdfe8ff, 0.09), mid.x + x, mid.y - 330, mid.x, mid.y, 100);
  }

  /** `tick` is the match's time on screen, `ms` the scene's clock. */
  update(tick: number, ms: number, playing: boolean): void {
    if (this.dark) {
      const down = spotlight(tick);
      for (const g of [this.dark, this.glow!]) g.setAlpha(down).setVisible(down > 0);
    } else this.glow?.setAlpha(lamp(ms, this.still || !playing));
  }
}
