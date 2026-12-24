// src/match/hoops/view/playMarks.ts — a set play on the court (spec §7: it is shown): a chalk line on
// the floor along each man's route. Its name goes up as a pop-up (popups.ts),
// over the man it is for. Colours by side; gold once the play has made its chance.
import type Phaser from 'phaser';
import type { HoopsSnapshot } from '../snapshot';
import { KIT_BASE } from './art/look';
import { courtToWorld, type Point } from './layout';

/** World px: a dash and the gap after it, how far from his feet a line starts, and the head on the end of it. */
export const MARK = { dash: 6, gap: 3, clear: 9, head: 7, thick: 2, alpha: 0.9, on: 0xffe14d, chalk: 0xffffff } as const;

export interface Dash {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** The dashes along one leg of a route, the last first, starting `clear` from its beginning; none when it is shorter than that. */
export function dashes(from: Point, to: Point, clear: number): Dash[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const out: Dash[] = [];
  // Counted back from the far end, so the marks lie still on the floor as he runs along them.
  for (let d = len; d - clear > 1; d -= MARK.dash + MARK.gap) {
    const back = Math.max(clear, d - MARK.dash);
    out.push({ x1: from.x + (dx * back) / len, y1: from.y + (dy * back) / len, x2: from.x + (dx * d) / len, y2: from.y + (dy * d) / len });
  }
  return out;
}

export class PlayMarks {
  private readonly g: Phaser.GameObjects.Graphics;
  private drawn = false;

  constructor(scene: Phaser.Scene, depth: number) {
    this.g = scene.add.graphics().setDepth(depth);
  }

  /** `bodies`: where each of the ten is on screen now, world px. */
  draw(cur: HoopsSnapshot, bodies: readonly { x: number; ground: number }[]): void {
    const { g } = this;
    if (this.drawn) g.clear();
    this.drawn = false;
    const p = cur.play;
    if (!p) return;
    this.drawn = true;
    const side = KIT_BASE[p.side].jersey;
    for (const r of p.runs) {
      const b = bodies[r.player]!;
      let from: Point = { x: b.x, y: b.ground };
      const line: Dash[] = [];
      let end: Dash | null = null;
      r.path.forEach((at, i) => {
        const to = courtToWorld(at.x, at.y);
        const leg = dashes(from, to, i === 0 ? MARK.clear : 0);
        line.push(...leg);
        end = leg[0] ?? end;
        from = to;
      });
      if (end) this.stroke(line, end, p.on ? 0x7a5200 : side, p.on ? MARK.on : MARK.chalk);
    }
  }

  /** The dashes and the head at the end of the last leg, chalk over `under`, which shows it on any floor. */
  private stroke(line: readonly Dash[], end: Dash, under: number, chalk: number): void {
    const { g } = this;
    const len = Math.hypot(end.x2 - end.x1, end.y2 - end.y1) || 1;
    const ux = (end.x2 - end.x1) / len;
    const uy = (end.y2 - end.y1) / len;
    for (const [thick, colour] of [[MARK.thick + 2, under], [MARK.thick, chalk]] as const) {
      g.lineStyle(thick, colour, MARK.alpha);
      for (const d of line) g.lineBetween(d.x1, d.y1, d.x2, d.y2);
      for (const s of [1, -1]) g.lineBetween(end.x2, end.y2, end.x2 - ux * MARK.head - s * uy * MARK.head, end.y2 - uy * MARK.head + s * ux * MARK.head * 0.6);
    }
  }
}
