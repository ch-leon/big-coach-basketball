import { describe, expect, it } from 'vitest';
import { makeBody } from '../../../src/match/core/body';
import { labSheet } from '../../../src/match/lab/sheets';
import { LiveSim } from '../../../src/match/league/live';
import { applyTuning } from '../../../src/match/league/tuning';
import { gapTarget, runningLineTarget } from '../../../src/match/league/tactics';

const runner = (dir: 1 | -1) => ({ ...makeBody({ x: 20, y: 30 }, 7), vel: { x: 6 * dir, y: 0 } });
const defender = (x: number, y: number, vy = 0) => ({ pos: { x, y }, vel: { x: 0, y: vy } });

describe('projected running lines', () => {
  it.each([1, -1] as const)('finds the wider reachable seam in direction %s', (dir) => {
    const carrier = runner(dir);
    const x = carrier.pos.x + 7 * dir;
    const defenders = [defender(x, 29), defender(x, 31), defender(x, 39)];
    const usual = gapTarget(carrier.pos, dir, defenders.map((d) => d.pos));
    expect(usual.y).toBe(30);
    expect(runningLineTarget(carrier, dir, defenders, usual, 7, 1.2)).toEqual({ x: usual.x, y: 35 });
  });

  it('runs straight when a sliding defender will close the usual lane', () => {
    const carrier = runner(1);
    const defenders = [defender(25, 29), defender(25, 35)];
    const usual = gapTarget(carrier.pos, 1, defenders.map((d) => d.pos));
    expect(usual.y).toBe(32);
    expect(runningLineTarget(carrier, 1, defenders, usual, 7, 1.2)).toBe(usual);
    const sliding = [defender(25, 29, 4), defender(25, 35)];
    expect(runningLineTarget(carrier, 1, sliding, usual, 7, 1.2)).toEqual({ x: usual.x, y: 30 });
  });

  it('keeps the usual line when there is no safer route', () => {
    const carrier = runner(1);
    const defenders = [defender(23, 29), defender(23, 31)];
    const usual = gapTarget(carrier.pos, 1, defenders.map((d) => d.pos));
    expect(runningLineTarget(carrier, 1, defenders, usual, 7, 1.2)).toBe(usual);
  });
});

class CoverSim extends LiveSim {
  /** Ordinary wide carry, 20 m from midfield, with an intact defensive line. */
  coverTarget(tackles: number) {
    this.tick = 100;
    this.tackles = tackles;
    this.phase = { kind: 'play' };
    this.attacking = 'home';
    this.ends = this.dir = 1;
    this.mark = { x: 15, y: 34 };
    this.lineX = 30;
    this.retreat = null;
    this.markers = [];
    this.ruckPlayedAt = -1000;
    for (const p of this.players) {
      p.body.pos = { x: p.side === 'home' ? 15 : 30, y: 4 + p.slot * 7 };
    }
    const carrier = this.at('home', 6);
    carrier.body.pos = { x: 20, y: 54 };
    this.ball = { kind: 'held', by: this.indexOf(carrier) };
    const fullback = this.fullback('away');
    fullback.body.pos = { x: 46, y: 34 };
    this.assignTargets();
    return fullback.target;
  }
}

it('only changes the free fullback’s lateral target on the first three tackles', () => {
  const target = (tackles: number) => new CoverSim(labSheet('rival-reapers'), labSheet('rival-wolves'), 1).coverTarget(tackles);
  const usual = [0, 1, 2, 3, 4].map(target);
  expect(usual[0]?.y).toBe(39);
  const restore = applyTuning({ 'live.fullbackEarlyPull': 0.6 });
  try {
    for (const i of [0, 1, 2]) expect(target(i)).toEqual({ ...usual[i], y: 46 });
    for (const i of [3, 4]) expect(target(i)).toEqual(usual[i]);
  } finally {
    restore();
  }
  expect(target(0)).toEqual(usual[0]);
});
