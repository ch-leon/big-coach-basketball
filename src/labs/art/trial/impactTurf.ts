import type Phaser from 'phaser';
import type { ContactAnimation } from '../../../match/view/contactAnimation';
import type { ContactLayout } from '../../../match/view/contactLayout';
import { highlight } from './highlights';
import { catchHighlight } from './catchHighlight';
import { hitHighlight } from './hitHighlight';
import { tryHighlight } from './tryHighlight';
import { TRY_LANDING } from './tryDive';

/** One layer under the players. Sample every clod from match time so a replay,
 * pause or seek never leaves particles running across the next play. */
export class ImpactTurf {
  private layer?: Phaser.GameObjects.Graphics;

  constructor(private readonly scene: Phaser.Scene) {}

  clear() {
    if (this.layer?.visible) this.layer.clear().setVisible(false);
  }

  destroy() {
    this.layer?.destroy();
    delete this.layer;
  }

  private canvas() {
    this.layer ??= this.scene.add.graphics().setDepth(-79_997);
    return this.layer.setVisible(true);
  }

  private spray(x: number, y: number, dir: number, age: number, strength: number) {
    if (age < 0 || age >= 9) return;
    const g = this.canvas();
    for (let i = 0; i < 17; i++) {
      const t = (age - (i % 3) * .45) / (5 + i % 4);
      if (t < 0 || t >= 1) continue;
      const across = (i * 7 % 17) - 8;
      const drift = (4 + i * 11 % 21) * strength * t;
      const rise = (4 + (i * 3 % 9)) * strength * 4 * t * (1 - t);
      const u = Math.round(x - dir * drift + across * .8);
      const v = Math.round(y + across * t - rise);
      const width = i % 3 === 0 ? 2 : 1;
      g.fillStyle(0x4e3626, 1 - t * .7).fillRect(u, v, width, 1);
      g.fillStyle(i % 2 ? 0xbedd65 : 0x93be54, 1 - t).fillRect(u, v - 1, width, 1);
    }
  }

  wings(x: number, y: number, age: number, lift: number) {
    catchHighlight(this.canvas(), x, y, age, lift);
  }

  comet(x: number, y: number, dir: number, age: number, lift: number) {
    tryHighlight(this.canvas(), x, y, dir, age, lift);
  }

  slide(x: number, y: number, dir: number, age: number) {
    const t = age - TRY_LANDING;
    if (t < 0 || t >= 11) return;
    const g = this.canvas();
    const width = Math.min(26, Math.round(7 + t * 4));
    for (const row of [-2, 2]) {
      const start = Math.round(x - dir * 5 - (dir > 0 ? width : 0));
      g.fillStyle(0x203c22, .55 * (1 - t / 11)).fillRect(start, Math.round(y + row), width, 1);
    }
    this.spray(x - dir * 10, y, dir, t, 1.25);
    this.spray(x - dir * 6, y + 1, dir, t - 3, .65);
  }

  contact(state: ContactAnimation, layout: ContactLayout, time: number) {
    const { x, y, left } = layout;
    const dir = left ? -1 : 1;
    if (state.resolvedTick === null) {
      // Boots dig in on each push. This also plays when the defenders hold on.
      const drive = time - state.contact.startedTick;
      if (drive >= 6 && state.phase === 'contact') this.spray(x - dir * 5, y, dir, (drive - 6) % 8, .45);
      return;
    }
    const age = time - state.resolvedTick;
    if (state.kind === 'dominant') {
      if (highlight('hit', state.resolvedTick, state.contact.defenders[0]!)) {
        hitHighlight(this.canvas(), x, y, dir, Math.max(0, age));
      }
      this.spray(x, y, -dir, age, 1.15);
    } else if (state.kind === 'break') {
      const held = state.resolvedTick > state.contact.startedTick;
      this.spray(x - dir * 4, y, dir, age - (held ? 1.5 : .5), held ? 1.25 : .95);
    } else return;
    // Short impact rays outside the two silhouettes leave the carrier's hands clear.
    const t = (age - (state.kind === 'break' ? 1 : 0)) / 4;
    if (t < 0 || t >= 1) return;
    const g = this.canvas();
    const origin = x + dir * (state.kind === 'dominant' ? 5 : 0);
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (1.05 + i * .1125);
      const length = (i % 2 ? 7 : 3) * (1 - t);
      g.fillStyle(i % 2 ? 0xffdf82 : 0xfffbe1, 1 - t);
      for (let j = 0; j < length; j++) {
        const d = 16 + 15 * t + j;
        g.fillRect(Math.round(origin + d * Math.cos(a)), Math.round(y - 15 + d * Math.sin(a) * .8), 1, 1);
      }
    }
  }
}
