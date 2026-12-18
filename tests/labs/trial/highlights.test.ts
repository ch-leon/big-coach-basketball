import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import { uniform } from '../../../src/labs/art/trial/frame';
import { highlight } from '../../../src/labs/art/trial/highlights';
import { catchHighlight } from '../../../src/labs/art/trial/catchHighlight';
import { hitHighlight } from '../../../src/labs/art/trial/hitHighlight';
import { tryHighlight } from '../../../src/labs/art/trial/tryHighlight';
import { fallenTackler, type MissFrame } from '../../../src/labs/art/trial/miss';
import { drawMiss } from '../../../src/labs/art/trial/missEffects';
import { launchHeight, missedPose } from '../../../src/labs/art/trial/missPose';

const player = { side: 'away' as const, slot: 7, who: 'runner' };
const person = uniform('home', 'tackler', buildKit(0x263363, 0xdb1071, 'v'), appearanceFor('tackler', 'prop'));

function pixels(draw: (g: Phaser.GameObjects.Graphics) => void) {
  const rectangles: number[][] = [];
  let paint: number[];
  const g = {
    fillStyle(c: number, a = 1) { paint = [c, a]; return this; },
    fillRect(x: number, y: number, w: number, h: number) { rectangles.push([x, y, w, h, ...paint]); return this; },
  };
  draw(g as unknown as Phaser.GameObjects.Graphics);
  return rectangles;
}

describe('exceptional match pictures', () => {
  it('keeps every highlight uncommon, stable across seeks and independent of position', () => {
    const moves = ['hit', 'bump', 'dummy', 'dive', 'catch', 'contest', 'wrestle'] as const;
    const draws = moves.map(move => Array.from({ length: 1024 }, (_, tick) => highlight(move, tick, player)));
    for (const [i, draw] of draws.entries()) {
      expect(draw.filter(Boolean).length).toBeGreaterThan(10);
      expect(draw.filter(Boolean).length).toBeLessThan(512);
      for (let t = 1023; t >= 0; t -= 11) expect(highlight(moves[i], t, { ...player })).toBe(draw[t]);
    }
    expect(draws[4].filter(Boolean).length).toBeLessThan(draws[5].filter(Boolean).length);
  });

  it.each(['collapse', 'shoulder', 'airWrap'] as const)('adds the %s gag only during its own action', reaction => {
    const frame: MissFrame = { reaction, frame: 17, left: false, back: false, x: 5, y: 12, ground: false, fend: false };
    const special = { ...frame, highlight: true };
    const normal = drawMiss(person, frame).data;
    const image = drawMiss(person, special);
    expect(image.data.some((v, i) => v !== normal[i])).toBe(true);
    for (const i of [0, 40]) {
      const base = drawMiss(person, { ...frame, frame: i }).data;
      expect(drawMiss(person, { ...special, frame: i }).data.every((v, j) => v === base[j])).toBe(true);
    }
    if (reaction === 'shoulder') {
      const p = missedPose(special).pose;
      expect(p.near.sockOnly && p.far.sockOnly).toBe(true);
      expect(missedPose(frame).pose.near.sockOnly).toBe(false);
    }
    if (reaction === 'collapse') expect(launchHeight(special)).toBe(0);
  });

  it('gives only the first beaten defender the flock and keeps the approved fall path', () => {
    const falls = [0, 1, 2].map(index => fallenTackler({
      tick: 4014, carrier: player, runX: 1, runY: 0, x: 0, y: 0, behind: true, wrestle: true, index,
    }, 4021, 1, { x: 14, y: 10 }, () => ({ x: 50, y: 20 }), 0));
    expect(falls.map(f => f.highlight)).toEqual([true, false, false]);
    expect(falls.every(f => f.x < 50 && launchHeight(f) === 0)).toBe(true);
  });

  it('draws stable pixel effects and clears the field after the hit, catch and slide', () => {
    for (const draw of [
      (t: number) => pixels(g => hitHighlight(g, 150, 100, -1, t)),
      (t: number) => pixels(g => catchHighlight(g, 150, 100, t, 18)),
      (t: number) => pixels(g => tryHighlight(g, 150, 100, 1, t, 12)),
    ]) {
      const sample = draw(3);
      expect(sample.length).toBeGreaterThan(0);
      expect(draw(20)).toEqual([]);
      expect(draw(3)).toEqual(sample);
      expect(sample.every(row => row.slice(0, 4).every(Number.isInteger))).toBe(true);
    }
    expect(pixels(g => tryHighlight(g, 0, 0, -1, 5, 12)).every(([x]) => x > 0)).toBe(true);
    expect(pixels(g => tryHighlight(g, 0, 0, 1, 5, 12)).every(([x]) => x < 0)).toBe(true);
  });
});
