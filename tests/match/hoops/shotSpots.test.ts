// tests/match/hoops/shotSpots.test.ts — every shot says where it was taken from, so a shot chart
// can be drawn from the event log alone, and saying so changes nothing about the match.
import { describe, expect, it } from 'vitest';
import { attackDir, zoneOf } from '../../../src/match/hoops/court';
import { runMatch } from '../../../src/match/hoops/runMatch';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';

const { home, away } = labSides('red', 'blue');

describe('where a shot was taken from', () => {
  it('is on the shot and on the make or miss it became, in the zone they name; a free throw has none', () => {
    const { events } = runMatch(home, away, { seed: 11 });
    let last = events[0]!;
    let landed = 0;
    for (const e of events) {
      if (e.kind === 'shot') {
        expect(zoneOf(e.at!, attackDir(e.side))).toBe(e.zone);
        last = e;
      }
      if (e.kind !== 'make' && e.kind !== 'miss') continue;
      if (e.free) expect(e.at).toBeUndefined();
      else {
        expect(e.at).toEqual(last.at);
        landed++;
      }
    }
    expect(landed).toBeGreaterThan(40);
  });

  it('is a copy in a snapshot: changing it leaves the match alone', () => {
    const sim = new HoopsSim(home, away, 11);
    while (!sim.snapshot().events.some((e) => e.kind === 'shot')) sim.step();
    const shot = sim.snapshot().events.find((e) => e.kind === 'shot')!;
    const was = { ...shot.at! };
    shot.at!.x = 99;
    expect(sim.snapshot().events.find((e) => e.kind === 'shot')!.at).toEqual(was);
  });
});
