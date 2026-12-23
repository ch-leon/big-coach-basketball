import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scenes: { Events: { SHUTDOWN: 'shutdown' } } } }));
import { fallenTackler } from '../../../src/labs/art/trial/miss';
import { launchHeight, missedPose } from '../../../src/labs/art/trial/missPose';
import { TrialView } from '../../../src/labs/art/trial/view';
import type { FallSnap } from '../../../src/match/core/snapshot';
import { labSheet } from '../../../src/match/lab/sheets';
import { LiveSim } from '../../../src/match/league/live';
import { scene } from './scene';

const release: FallSnap = {
  tick: 10, x: 20, y: 30, runX: 1, runY: 0, carrier: { side: 'home', slot: 7, who: 'runner' },
  behind: false, index: 0, wrestle: false,
};
const origin = () => ({ x: 200, y: 100 });
const feet = { x: 215, y: 107 };

describe('the beaten defender after contact', () => {
  it('keeps the shoulder recoil on the original side as the carrier runs past', () => {
    for (const runX of [-1, 1]) for (const mirror of [-1, 1]) for (const behind of [true, false]) {
      const side = runX * mirror * (behind ? -1 : 1);
      const at = (age: number) => fallenTackler({ ...release, runX, behind }, release.tick + age, mirror, feet, origin, 2);
      let distance = 0;
      for (let age = 0; age <= 9; age += .5) {
        const f = at(age);
        expect(f.left).toBe(side > 0);
        expect((f.x - 200) * side).toBeGreaterThanOrEqual(distance);
        distance = (f.x - 200) * side;
      }
      expect((at(5).y - 100) * runX).toBeLessThanOrEqual(-10);
      expect(at(8)).toMatchObject({ x: at(7).x, y: at(7).y });
      expect(at(15)).toMatchObject(feet);
    }
  });

  it('drops the grip to the turf in join order without a launch or rebound', () => {
    const at = (age: number, index = 0) => fallenTackler({ ...release, wrestle: true, index },
      release.tick + age, 1, feet, origin, 0);
    const height = (age: number) => {
      const { pose, inset } = missedPose(at(age));
      return 148 - pose.hip[1] - 2 * inset;
    };
    expect(height(0)).toBeGreaterThan(height(2));
    expect(height(2)).toBeGreaterThan(height(6));
    expect(height(6)).toBe(height(9));
    expect(at(3, 1).frame).toBeLessThan(at(3).frame);
    for (let i = 0; i < 3; i++) {
      for (let age = 0; age <= 15; age++) expect(launchHeight(at(age, i))).toBe(0);
      expect(at(15, i)).toMatchObject(feet);
    }
    expect(at(5).x).toBeLessThan(at(0).x);
    expect(at(5).y).toBe(at(9).y);
  });

  it('keeps one visible defender on the same patch of grass as the shared drawing expires', () => {
    const sheets = { home: labSheet('rival-reapers'), away: labSheet('rival-wolves') };
    const sim = new LiveSim(sheets.home, sheets.away, 9);
    const world = scene({ contact: true });
    const view = new TrialView(world.surface, sheets);
    view.drawing.select(88);
    try {
      for (let i = 0; i < 3500; i++) {
        sim.step();
        const snap = sim.snapshot();
        const d = snap.players.find(p => p.fall && p.fall.tick === snap.tick);
        if (!d) continue;
        const actor = world.actors.get(d.side + '/' + d.slot)!.sprite;
        const positions = [];
        for (let age = 0; age <= 16; age++) {
          const now = sim.snapshot();
          const tackler = now.players.find(p => p.side === d.side && p.slot === d.slot)!;
          if (age === 16) {
            expect(tackler.fall).toBeUndefined();
            break;
          }
          expect(tackler.fall).toEqual(d.fall);
          view.draw(now, now, 1);
          expect(actor.visible).toBe(true);
          expect(actor.texture.key).toContain('miss-');
          positions.push([actor.x, actor.y, actor.flipX]);
          sim.step();
        }
        expect(positions[7]).toEqual(positions[8]);
        return;
      }
      throw new Error('No broken tackle in fixture');
    } finally {
      view.drawing.dispose(false);
    }
  });
});
