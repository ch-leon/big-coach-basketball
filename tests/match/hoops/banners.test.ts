// tests/match/hoops/banners.test.ts — which banner is up, and when: the runs, the foul
// trouble, the big nights and the close finish, one at a time and none twice, the same
// whether the match was played to a tick or sought to.
import { describe, expect, it, vi } from 'vitest';
import { TICK_S } from '../../../src/match/core/engine';
import type { Side } from '../../../src/match/hoops/court';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopLabController } from '../../../src/match/hoops/lab/controller';
import { hoopsFactory } from '../../../src/match/hoops/sim';
import type { HoopsEvent, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { BANNER, newDesk, readBanners, type Banner } from '../../../src/match/hoops/view/banners';

vi.setConfig({ testTimeout: 60_000 });

const sides = labSides('red', 'blue');
const factory = hoopsFactory(sides.home, sides.away);
const opening = factory(1).snapshot();
const HOLD = Math.round(BANNER.hold / TICK_S);
const WAIT = Math.round(BANNER.wait / TICK_S);

/** The picture at `tick`, with `game` seconds left in quarter `quarter`. */
const at = (tick: number, quarter = 1, game = 100, more: Partial<HoopsSnapshot> = {}): HoopsSnapshot => ({ ...opening, tick, phase: 'half-court', clock: { ...opening.clock, quarter, game }, ...more });
/** A basket. Each is by another man unless told, so nobody has a big night by accident. */
let next = 0;
const make = (tick: number, side: Side, points: 1 | 2 | 3 = 2, man = (side === 'home' ? 0 : 10) + (next++ % 10)): HoopsEvent => ({ tick, kind: 'make', side, points, man, text: '' });
const foul = (tick: number, man: number, personal: number): HoopsEvent => ({ tick, kind: 'foul', side: man < 10 ? 'home' : 'away', man, personal, text: '' });
type Snap = (t: number) => HoopsSnapshot;
/** What is up at `to`, and every banner as it goes up on the way there. */
function read(events: HoopsEvent[], to: number, snap: Snap = at): { now: Banner | null; ups: { from: number; b: Banner }[] } {
  const d = newDesk();
  const ups: { from: number; b: Banner }[] = [];
  let now: Banner | null = null;
  for (let t = 1; t <= to; t++) {
    const b = readBanners(d, { ...snap(t), events: events.filter((e) => e.tick === t) });
    if (b && b !== now) ups.push({ from: t, b });
    now = b;
  }
  return { now, ups };
}
const seen = (events: HoopsEvent[], to: number, snap?: Snap): Banner | null => read(events, to, snap).now;
const played = (events: HoopsEvent[], to: number, snap?: Snap): { from: number; b: Banner }[] => read(events, to, snap).ups;

describe('a run', () => {
  it('is called at 8-0, stays its time and goes', () => {
    const run = [10, 20, 30, 40].map((t) => make(t, 'home'));
    expect(seen(run, 39)).toBeNull();
    expect(seen(run, 40)).toMatchObject({ kind: 'run', side: 'home', title: '8-0 RUN: RED' });
    expect(seen(run, 40 + HOLD - 1)).not.toBeNull();
    expect(seen(run, 40 + HOLD)).toBeNull();
  });

  it('ends with a point the other way, a free throw included', () => {
    const run = [make(10, 'home', 3), make(20, 'home', 3), make(30, 'away', 1), make(40, 'home', 3), make(50, 'home', 3)];
    expect(played(run, 300)).toEqual([]);
  });

  it('is not called again for the next basket, only when it has grown', () => {
    const run = [1, 2, 3, 4, 5, 6, 7].map((k) => make(k * 200, 'away'));
    expect(played(run, 1700).map((x) => x.b.title)).toEqual(['8-0 RUN: BLUE', '14-0 RUN: BLUE']);
  });
});

describe('a man', () => {
  it('one foul from fouling out is named, once, and not before', () => {
    const last = HOOPS.foul.out - 1;
    const m = opening.men[13]!;
    const ups = played([foul(10, 13, last - 1), foul(300, 13, last)], 600);
    expect(ups).toHaveLength(1);
    expect(ups[0]).toMatchObject({ from: 300, b: { kind: 'foul', side: 'away', man: 13, title: `FOUL TROUBLE: #${m.num} ${m.name}` } });
  });

  it('who fouls out while his banner waits never gets it', () => {
    const run = [10, 20, 30, 40].map((t) => make(t, 'home'));
    const events = [...run, foul(50, 13, HOOPS.foul.out - 1), foul(60, 13, HOOPS.foul.out), { ...foul(60, 13, 0), kind: 'foul-out' as const }];
    expect(played(events, 400).map((x) => x.b.kind)).toEqual(['run']);
  });

  it('is called when he passes ten and twenty points, by what he has', () => {
    const events = [3, 3, 3, 2, 3, 3, 3].map((p, k) => [make(k * 200 + 10, 'home', p as 2 | 3, 4), make(k * 200 + 20, 'away', 1)]).flat();
    const who = `#${opening.men[4]!.num} ${opening.men[4]!.name}`;
    expect(played(events, 1600).map((x) => x.b.title)).toEqual([`11 POINTS: ${who}`, `20 POINTS: ${who}`]);
  });
});

describe('the closing half-minute', () => {
  const q = HOOPS.match.quarters;
  /** The last quarter's clock, running from 40 s at tick 0. */
  const closing = (t: number, quarter = q): HoopsSnapshot => at(t, quarter, Math.max(0, 40 - t * TICK_S));
  const crossed = 10 / TICK_S;

  it('is called at thirty seconds in a one-score game, in the last quarter only', () => {
    expect(played([make(5, 'home', 3)], 700, closing)).toMatchObject([{ from: crossed, b: { kind: 'closing', side: null, title: '3-POINT GAME' } }]);
    expect(played([], 700, closing)).toMatchObject([{ b: { title: 'ALL SQUARE' } }]);
    expect(played([make(5, 'home', 3), make(6, 'home', 1)], 700, closing)).toEqual([]);
    expect(played([], 700, (t) => closing(t, q - 1))).toEqual([]);
  });

  it('is called when a basket makes it one later, and only the once', () => {
    const events = [make(5, 'home', 3), make(6, 'home', 1), make(300, 'away', 2), make(420, 'home', 2), make(500, 'away', 2)];
    expect(played(events, 790, closing)).toMatchObject([{ from: 300, b: { title: '2-POINT GAME' } }]);
  });

  it('is not called again when the lead goes out and comes back, and is gone at full time', () => {
    const events = [make(320, 'home', 3), make(330, 'home', 3), make(450, 'away', 3)];
    expect(played(events, 790, closing)).toMatchObject([{ from: crossed, b: { title: 'ALL SQUARE' } }]);
    expect(seen([], crossed + 10, closing)).toMatchObject({ kind: 'closing' });
    expect(seen([], crossed + 10, (t) => ({ ...closing(t), ...(t === crossed + 10 && { phase: 'over' as const, finished: true }) }))).toBeNull();
  });

  it('is called by the clock however long it stands still there', () => {
    const stopped: Snap = (t) => ({ ...closing(Math.min(t, crossed + 5)), tick: t });
    expect(played([], 900, stopped)).toMatchObject([{ from: crossed }]);
  });
});

describe('one at a time', () => {
  it('the most important goes first and the rest follow', () => {
    const last = HOOPS.foul.out - 1;
    // One basket: his tenth point and his side's eighth without reply; and a foul on the same tick.
    const events = [make(1, 'home', 2, 3), make(2, 'away', 1), make(10, 'home', 3, 3), make(20, 'home', 3, 3), foul(30, 12, last), make(30, 'home', 2, 3)];
    const ups = played(events, 400);
    expect(ups.map((x) => x.b.kind)).toEqual(['foul', 'run']);
    expect(ups.map((x) => x.from)).toEqual([30, 30 + HOLD]);
    // The third would have waited longer than the news lasts.
    expect(2 * HOLD).toBeGreaterThan(WAIT);
  });

  it('nothing cuts one short', () => {
    const run = [10, 20, 30, 40].map((t) => make(t, 'home'));
    expect(played([...run, foul(45, 13, HOOPS.foul.out - 1)], 400).map((x) => [x.b.kind, x.from])).toEqual([['run', 40], ['foul', 40 + HOLD]]);
  });
});

describe('whole matches', () => {
  /** A lab's runner with a desk on every tick, as lab/boot.ts wires it, and what was up at each. */
  const lab = (seed: number): { c: HoopLabController; up: (string | null)[] } => {
    const up: (string | null)[] = [];
    const d = newDesk();
    const c = new HoopLabController({ seed, home: 'red', away: 'blue', tick: 0, note: '' }, (r) => {
      const b = readBanners(d, r.cur);
      up[r.tick] = b && `${b.tick} ${b.title}`;
    });
    return { c, up };
  };
  const finish = (c: HoopLabController): void => {
    while (!c.runner.finished) c.step();
  };

  it('the same banner played to or sought to, none twice, and the match untouched', () => {
    const kinds = new Set<string>();
    for (const seed of [4, 5, 32]) {
      const { c, up } = lab(seed);
      finish(c);
      const first = [...up];
      const plain = factory(seed);
      while (!plain.finished) plain.step();
      expect(c.runner.cur).toEqual(plain.snapshot());
      const ups = [...new Set(first.filter((x) => x))];
      expect(ups.length).toBeGreaterThan(0);
      expect(ups.filter((x) => /GAME|SQUARE/.test(x!)).length).toBe(1);
      for (const x of ups) kinds.add(x!.replace(/^\d+ /, '').replace(/#?\d+/g, 'n').split(':')[0]!);
      // To each banner's first and last tick, either side of them, and all through the last quarter.
      const edges = first.flatMap((x, t) => (x !== first[t - 1] ? [t - 1, t] : [])).filter((t) => t > 0);
      const last = c.runner.history.find((e) => e.kind === 'quarter-start' && e.quarter === HOOPS.match.quarters)!.tick;
      const spots = [...edges, ...Array.from({ length: 4 }, (_, k) => last + Math.floor(((c.tick - last) * (k + 1)) / 5))];
      // Here the lead has gone out past a score and come back, long after the closing banner went.
      if (seed === 32) spots.push(10_846);
      for (const t of spots) {
        up.length = 0;
        c.seek(t);
        expect(up[t], `seed ${seed} at ${t}`).toBe(first[t]);
      }
    }
    expect([...kinds].sort()).toEqual(['ALL SQUARE', 'FOUL TROUBLE', 'n POINTS', 'n-POINT GAME', 'n-n RUN']);
  });

  it('seeking back and playing on shows what was shown the first time', () => {
    const { c, up } = lab(5);
    finish(c);
    const first = [...up];
    c.seek(3000);
    finish(c);
    expect(up).toEqual(first);
  });
});
