// tests/match/lab/runControl.test.ts — the sport-neutral lab driver (#1596), run on a
// sim that is no rugby at all: a counter that only knows its seed and tick.
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { RunControl, hashQuery, parseRunPoint, runPointParams } from '../../../src/match/lab/runControl';
import { decodeFlag } from '../../../src/match/core/flag';
import type { MatchSim } from '../../../src/match/core/engine';
import type { Snapshot } from '../../../src/match/core/snapshot';

/** Counts up from seed × 100, one per tick; ends at tick 50. */
function counter(seed: number): MatchSim {
  let tick = 0;
  return {
    get tick() {
      return tick;
    },
    get finished() {
      return tick >= 50;
    },
    step() {
      tick++;
    },
    // The engine still types its snapshot as the rugby league one.
    snapshot: () => ({ n: seed * 100 + tick, events: [] }) as unknown as Snapshot,
  };
}
const count = (c: RunControl): number => (c.runner.cur as unknown as { n: number }).n;
const TEAMS = { home: 'reds', away: 'blues' };

describe('RunControl on a counter', () => {
  it('plays, pauses and steps', () => {
    const c = new RunControl(counter, 3, TEAMS);
    expect(c.seed).toBe(3);
    expect(c.tick).toBe(0);
    c.play();
    expect(c.runner.playing).toBe(true);
    c.update(500);
    expect(c.tick).toBeGreaterThan(0);
    c.pause();
    const at = c.tick;
    c.step();
    expect(c.tick).toBe(at + 1);
    expect(count(c)).toBe(300 + at + 1);
    c.toggle();
    expect(c.runner.playing).toBe(true);
    c.setSpeed(4);
    expect(c.runner.speed).toBe(4);
  });

  it('seeks by replay and reseeds to tick 0', () => {
    const steps: number[] = [];
    const c = new RunControl(counter, 2, TEAMS, (r) => steps.push(r.tick));
    c.seek(20);
    expect(c.tick).toBe(20);
    expect(count(c)).toBe(220);
    expect(steps).toHaveLength(20);
    c.seek(5);
    expect(count(c)).toBe(205);
    c.reseed(9);
    expect(c.seed).toBe(9);
    expect(c.tick).toBe(0);
    expect(count(c)).toBe(900);
  });

  it('writes a Flag code that a fresh control replays to the same moment', () => {
    const c = new RunControl(counter, 4, TEAMS);
    c.seek(33);
    const flag = decodeFlag(c.flag('look here'))!;
    expect(flag).toEqual({ seed: 4, tick: 33, home: 'reds', away: 'blues', note: 'look here' });
    const point = parseRunPoint(hashQuery(`#x?flag=${encodeURIComponent(c.flag('look here'))}`), { home: 'a', away: 'b' });
    expect(point).toEqual(flag);
    const again = new RunControl(counter, point.seed, point);
    again.seek(point.tick);
    expect(count(again)).toBe(count(c));
  });

  it('reads and writes the seed/teams/tick hash', () => {
    const defaults = { home: 'a', away: 'b' };
    expect(parseRunPoint(hashQuery('#x'), defaults)).toEqual({ seed: 1, home: 'a', away: 'b', tick: 0, note: '' });
    expect(parseRunPoint(hashQuery('#x?seed=-2&tick=nope'), defaults)).toMatchObject({ seed: 1, tick: 0 });
    const sp = runPointParams({ seed: 7, home: 'reds', away: 'blues', tick: 12 });
    expect(sp.toString()).toBe('seed=7&home=reds&away=blues&tick=12');
    expect(runPointParams({ seed: 7, home: 'reds', away: 'blues', tick: 0 }).toString()).toBe('seed=7&home=reds&away=blues');
    expect(parseRunPoint(sp, defaults)).toEqual({ seed: 7, home: 'reds', away: 'blues', tick: 12, note: '' });
  });

  it('imports only from core/', () => {
    const src = readFileSync(new URL('../../../src/match/lab/runControl.ts', import.meta.url), 'utf8');
    const from = [...src.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
    expect(from.length).toBeGreaterThan(0);
    for (const spec of from) expect(spec).toMatch(/^\.\.\/core\//);
  });
});
