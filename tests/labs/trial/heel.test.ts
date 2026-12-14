import { describe, expect, it } from 'vitest';
import type { MatchSim } from '../../../src/match/core/engine';
import type { Snapshot } from '../../../src/match/core/snapshot';
import { LabController, parseLabHash } from '../../../src/match/lab/controller';
import { rollSource, watchRoll } from '../../../src/labs/art/trial/heel';

const make = (tick: number): Snapshot => ({
  tick, players: [], events: [], label: 'ruck', phase: { kind: 'ruck', since: 0 },
  ball: tick < 2
    ? { x: 15, y: 12, holder: { side: 'home', slot: 3 }, lift: 0 }
    : { x: 14, y: 12, holder: null, lift: .1, flight: {
        via: 'roll', startedTick: 2, arrivesTick: 6, fromLift: 0,
        from: { x: 15, y: 12 }, to: { x: 13, y: 12 },
      } },
});

function factory(): MatchSim {
  let t = 0;
  return { step() { t++; }, snapshot: () => make(t), get tick() { return t; }, finished: false };
}

describe('source of a rolling restart', () => {
  it('observes the actual release even if the lab starts on the second loose tick', () => {
    const p = parseLabHash('#lab?seed=1&tick=3', { home: 'a', away: 'b' });
    const lab = new LabController(factory, p, watchRoll);
    const release = rollSource(lab.runner.cur)!;
    expect(release.tick).toBe(1);
    expect(release.ball.holder).toEqual({ side: 'home', slot: 3 });
    expect(rollSource(lab.runner.prev)).toBe(release);
    lab.seek(3);
    expect(rollSource(lab.runner.cur)).toEqual(release);
    expect(rollSource(lab.runner.cur)).not.toBe(release);
    expect(rollSource(new LabController(factory, p).runner.cur)).toBeUndefined();
  });
  it('cannot borrow a release from a similar tick, another flight or a scrum', () => {
    const prev = make(1), cur = make(2);
    watchRoll({ prev, cur });
    expect(rollSource(cur)).toBe(prev);
    expect(rollSource(make(2))).toBeUndefined();
    const other = make(3);
    other.ball.flight!.startedTick = 1;
    watchRoll({ prev: cur, cur: other });
    expect(rollSource(other)).toBeUndefined();
    const scrum = make(2);
    scrum.phase = { kind: 'scrum', since: 1 };
    watchRoll({ prev, cur: scrum });
    expect(rollSource(scrum)).toBeUndefined();
    const gap = make(4);
    watchRoll({ prev: cur, cur: gap });
    expect(rollSource(gap)).toBeUndefined();
  });
});
