// tests/match/hoops/banners.test.ts — which banner is up, and when: the runs, the foul
// trouble, the big nights and the close finish, one at a time and none twice, the same
// whether the match was played to a tick or sought to.
import { describe, expect, it, vi } from 'vitest';
import { Runner, TICK_S } from '../../../src/match/core/engine';
import type { Side } from '../../../src/match/hoops/court';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { labSides } from '../../../src/match/hoops/sheets';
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
const seen = (events: HoopsEvent[], s: HoopsSnapshot): Banner | null => readBanners(newDesk(), events.filter((e) => e.tick <= s.tick), s);
/** Every banner as it goes up, played a tick at a time. */
function played(events: HoopsEvent[], to: number, snap = (t: number): HoopsSnapshot => at(t)): { from: number; b: Banner }[] {
  const d = newDesk();
  const out: { from: number; b: Banner }[] = [];
  let last: Banner | null = null;
  for (let t = 0; t <= to; t++) {
    const b = readBanners(d, events.filter((e) => e.tick <= t), snap(t));
    if (b && b !== last) out.push({ from: t, b });
    last = b;
  }
  return out;
}

describe('a run', () => {
  it('is called at 8-0, stays its time and goes', () => {
    const run = [10, 20, 30, 40].map((t) => make(t, 'home'));
    expect(seen(run, at(39))).toBeNull();
    expect(seen(run, at(40))).toMatchObject({ kind: 'run', side: 'home', title: '8-0 RUN: RED' });
    expect(seen(run, at(40 + HOLD - 1))).not.toBeNull();
    expect(seen(run, at(40 + HOLD))).toBeNull();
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

  it('is old news to somebody who seeks past it, and gone at full time', () => {
    expect(seen([], closing(crossed + 10))).toMatchObject({ kind: 'closing' });
    expect(seen([], closing(crossed + HOLD))).toBeNull();
    expect(seen([], { ...closing(crossed + 10), phase: 'over', finished: true })).toBeNull();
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
  it('the same banner played to or sought to, none twice, and the match untouched', () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const r = new Runner<HoopsSnapshot>(factory, seed);
      const plain = factory(seed);
      const d = newDesk();
      const titles: string[] = [];
      let last: Banner | null = null;
      while (!r.finished) {
        r.step();
        plain.step();
        const b = readBanners(d, r.history, r.cur);
        // The closing one alone is timed off the clock, which a seek can only count back.
        if (r.tick % 23 === 0) {
          const sought = readBanners(newDesk(), r.history, r.cur);
          if (b?.kind !== 'closing' && sought?.kind !== 'closing' && r.cur.clock.quarter < r.cur.clock.quarters) expect(sought, `${seed} at ${r.tick}`).toEqual(b);
        }
        if (b && b !== last) {
          titles.push(b.title);
          kinds.add(b.kind);
        }
        last = b;
      }
      expect(last).toBeNull();
      expect(new Set(titles.filter((t) => !t.includes('RUN'))).size).toBe(titles.filter((t) => !t.includes('RUN')).length);
      expect(r.cur).toEqual(plain.snapshot());
    }
    expect([...kinds].sort()).toEqual(['closing', 'foul', 'milestone', 'run']);
  });

  it('seeking back and playing on shows what was shown the first time', () => {
    const r = new Runner<HoopsSnapshot>(factory, 11);
    const d = newDesk();
    const play = (to = Infinity): (string | undefined)[] => {
      const out: (string | undefined)[] = [];
      while (r.tick < to && !r.finished) {
        r.step();
        out.push(readBanners(d, r.history, r.cur)?.title);
      }
      return out;
    };
    play(2000);
    const first = play();
    r.seek(2000);
    readBanners(d, r.history, r.cur);
    expect(play()).toEqual(first);
    expect(first.some(Boolean)).toBe(true);
  });
});
