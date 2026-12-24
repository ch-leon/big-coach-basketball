// tests/match/hoops/reasons.test.ts — why a match went the way it did (insight/reasons.ts):
// the parts add up to the margin in every match, each reason comes out on top when its own
// factor is the one that is pushed (by hand in an event log, and with one side's sheet in a
// played match), and a close match is called close.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Side, Zone } from '../../../src/match/hoops/court';
import { reasons, splitMargin, type PartKey, type Played, type ReasonKey, type Split } from '../../../src/match/hoops/insight/reasons';
import { applyHoops, checkHoops } from '../../../src/match/hoops/knobs';
import { runMatch, type HoopsResult } from '../../../src/match/hoops/runMatch';
import { labSides, type HoopsTeamSheet } from '../../../src/match/hoops/sheets';
import type { HoopsEvent } from '../../../src/match/hoops/snapshot';
import { splitRows, worth, worthWords } from '../../../src/match/hoops/view/reasonsTab';

const names = { home: 'Red', away: 'Blue' };
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

// ── Matches by hand ──────────────────────────────────────────────────────────

/** What one side did. Its shots are by its first starter, or by its first man off the bench. */
interface Did {
  twos?: [made: number, taken: number];
  threes?: [number, number];
  breaks?: [number, number];
  /** Trips of two free throws, and how many went in. */
  trips?: number;
  free?: number;
  andOnes?: number;
  turnovers?: number;
  offReb?: number;
  benchTwos?: [number, number];
  benchSeconds?: number;
}
const EVEN: Did = { twos: [8, 16], threes: [3, 9], breaks: [2, 3], trips: 3, free: 4, turnovers: 4, offReb: 3, benchTwos: [2, 4], benchSeconds: 600 };

function played(home: Did, away: Did): Played {
  const events: HoopsEvent[] = [];
  const men = Array.from({ length: 20 }, (_, id) => ({ id, side: (id < 10 ? 'home' : 'away') as Side, played: 300 }));
  for (const side of ['home', 'away'] as const) {
    const d = { ...EVEN, ...(side === 'home' ? home : away) };
    const first = side === 'home' ? 0 : 10;
    men.slice(first + 5, first + 10).forEach((m) => (m.played = d.benchSeconds! / 5));
    const log = (kind: HoopsEvent['kind'], x: Partial<HoopsEvent> = {}): void => void events.push({ tick: events.length, kind, side, man: first, text: '', ...x });
    const shots = ([made, taken]: [number, number], zone: Zone, points: 2 | 3, x: Partial<HoopsEvent> = {}): void => {
      for (let i = 0; i < taken; i++) {
        log('shot', { zone, points, ...x });
        log(i < made ? 'make' : 'miss', { zone, points, ...x });
      }
    };
    shots(d.twos!, 'mid', 2);
    shots(d.threes!, 'three', 3);
    shots(d.breaks!, 'rim', 2, { fast: true });
    shots(d.benchTwos!, 'short', 2, { man: first + 5 });
    for (let i = 0; i < d.trips!; i++) {
      log('free-throws', { shots: 2 });
      for (const n of [1, 2]) log(2 * i + n <= d.free! ? 'make' : 'miss', { points: 1, free: { n, of: 2 } });
    }
    for (let i = 0; i < (d.andOnes ?? 0); i++) {
      log('shot', { zone: 'rim', points: 2, fouled: true });
      log('make', { zone: 'rim', points: 2, fouled: true });
      log('free-throws', { shots: 1 });
      log('miss', { points: 1, free: { n: 1, of: 1 } });
    }
    for (let i = 0; i < d.turnovers!; i++) log('turnover', { detail: 'handling' });
    for (let i = 0; i < d.offReb!; i++) log('rebound', { offensive: true });
  }
  return { events, men };
}

describe('one factor pushed by hand', () => {
  // Shots a side did not get (more turnovers) or did (more rebounds) come off or go on its twos at the going rate.
  const cases: [ReasonKey, Did, RegExp][] = [
    ['twos', { twos: [12, 16] }, /^Red shot their twos better: 14\/20, Blue 10\/20 \(not counting fast breaks\)\.$/],
    ['threes', { threes: [6, 9] }, /^Red shot the three better: 6\/9, Blue 3\/9\.$/],
    ['breaks', { breaks: [8, 9], twos: [5, 10] }, /^Red made the fast break pay: 8\/9 on twos, Blue 2\/3\.$/],
    ['line', { trips: 8, free: 16, twos: [5, 11] }, /^Red made the free throw line pay: 16\/16, Blue 4\/6\.$/],
    ['turnovers', { turnovers: 0, twos: [10, 20] }, /^Red looked after the ball: 0 lost, Blue 4\.$/],
    ['rebounds', { offReb: 9, twos: [11, 22] }, /^Red got more second goes: 9 offensive rebounds after missing 20 shots, Blue 3 after missing 17\.$/],
  ];
  for (const [key, push, text] of cases) {
    it(`${key}: named first, for the side that did it, whichever side that is`, () => {
      for (const [side, p] of [['home', played(push, {})], ['away', played({}, push)]] as const) {
        const r = reasons(p, names);
        expect(r.close).toBe(false);
        expect(r.top[0]).toMatchObject({ key, side });
        if (side === 'home') expect(r.top[0]!.text).toMatch(text);
        expect(sum(Object.values(r.split.parts))).toBeCloseTo(r.split.margin, 9);
      }
    });
  }

  it('the bench: on its own line for the side whose bench it was, and never among the reasons', () => {
    const push: Did = { benchTwos: [6, 8], twos: [6, 12] };
    const red = reasons(played(push, {}), names);
    expect(red.bench).toMatchObject({ key: 'bench', side: 'home', text: 'Red\'s bench scored faster: 12 in 10 minutes between them, Blue\'s 4 in 10.' });
    expect(red.bench!.points).toBeCloseTo(8, 9);
    expect(red.top.map((r) => r.key)).toEqual(['twos']);
    expect(reasons(played({}, push), names).bench).toMatchObject({ side: 'away' });
    // The same shots by the starters instead: the same margin and the same reasons, and nothing to say of the bench.
    const starters = reasons(played({ twos: [10, 16] }, {}), names);
    expect(starters.split.parts).toEqual(red.split.parts);
    expect(starters.top).toEqual(red.top);
    expect(starters.bench).toBeNull();
  });

  it('is worth what the method says: a turnover or a rebound one average shot, a make its points over the same shots', () => {
    const lost = splitMargin(played({ turnovers: 1 }, {}));
    expect(lost.parts.turnovers).toBeCloseTo(3 * lost.perShot, 9);
    const boards = splitMargin(played({ offReb: 5 }, {}));
    expect(boards.parts.rebounds).toBeCloseTo(2 * boards.perShot, 9);
    expect(splitMargin(played({ threes: [5, 9] }, {})).parts.threes).toBeCloseTo(6, 9);
    expect(splitMargin(played({ twos: [11, 16] }, {})).parts.twos).toBeCloseTo(6, 9);
    const line = splitMargin(played({ trips: 5, free: 9 }, {}));
    expect(line.parts.line).toBeCloseTo(5 - 2 * line.perShot, 9);
  });

  it('an "and one" is a shot taken, and its trip to the line did not take a shot\'s place', () => {
    const s = splitMargin(played({ andOnes: 2 }, {}));
    expect(s.tally.home.trips).toBe(EVEN.trips);
    expect(s.tally.home.twos).toEqual({ made: 12, taken: 22 });
    expect(s.parts.line).toBeCloseTo(0, 9);
    expect(sum(Object.values(s.parts))).toBeCloseTo(s.margin, 9);
  });

  it('taking more threes is not shooting them better, and a side that took none has no shooting to compare', () => {
    const more = splitMargin(played({ threes: [6, 18], twos: [3, 6] }, {}));
    expect(more.parts.threes).toBeCloseTo(0, 9);
    const none = splitMargin(played({ threes: [0, 0] }, {}));
    expect(none.parts.threes).toBe(0);
    expect(sum(Object.values(none.parts))).toBeCloseTo(none.margin, 9);
  });

  it('says who got little from the break or the line when that is how it was won', () => {
    const none: Did = { breaks: [0, 0], trips: 0, free: 0 };
    const text = (d: Did, key: ReasonKey): string => reasons(played(none, { ...none, ...d }), names).top.find((r) => r.key === key)!.text;
    // Both a little: Red's one from one was worth less than Blue's three misses cost.
    const both = reasons(played({ breaks: [1, 1] }, { breaks: [1, 5] }), names);
    expect([...both.top, both.against].find((r) => r?.key === 'breaks')!.text).toBe('Blue got little from their fast breaks: 1/5 on twos, Red 1/1.');
    expect(text({ breaks: [0, 5] }, 'breaks')).toBe('Blue got little from their fast breaks: 0/5 on twos, Red none.');
    expect(text({ trips: 5, free: 1 }, 'line')).toBe('Blue got little from the free throw line: 1/10, Red none.');
  });
});

describe('close matches and even ones', () => {
  it('two even sides: all square, and nothing stood out', () => {
    const r = reasons(played({}, {}), names);
    expect(r).toMatchObject({ close: true, top: [], against: null, bench: null, verdict: 'All square. Nothing stood out for either side.' });
    expect(splitRows(r, names).every(([, v]) => v === 'level')).toBe(true);
  });

  it('a level match can still have big things in it, one each way', () => {
    const r = reasons(played({ threes: [7, 9] }, { twos: [14, 16] }), names);
    expect(r.split.margin).toBe(0);
    expect(r.verdict).toBe('All square. What mattered most, either way:');
    expect(r.top.slice(0, 2).map((x) => [x.key, x.side]).sort()).toEqual([['threes', 'home'], ['twos', 'away']]);
  });

  it('won by three is close; won by four is not', () => {
    const three = reasons(played({ threes: [4, 9] }, {}), names);
    expect(three.split.margin).toBe(3);
    expect(three.verdict).toMatch(/^It was close: one more shot would have levelled it\./);
    const four = reasons(played({ twos: [10, 16] }, {}), names);
    expect(four.split.margin).toBe(4);
    expect(four.verdict).toBe('One thing won it for Red:');
  });

  it('what went the loser\'s way is said apart, never as a reason for the win', () => {
    const r = reasons(played({ threes: [8, 9] }, { twos: [12, 16] }), names);
    expect(r.split.margin).toBe(7);
    expect(r.top.every((x) => x.side === 'home')).toBe(true);
    expect(r.against).toMatchObject({ key: 'twos', side: 'away' });
  });
});

// ── Matches played ───────────────────────────────────────────────────────────

/** What is pushed and on whom. Each seed is played twice, the push one way and then the other; the fainter its mark, the more seeds. */
const PUSHES = {
  shooting: { who: ['players', 'bench'], stats: ['shooting'], seeds: 8 },
  handling: { who: ['players', 'bench'], stats: ['handling'], seeds: 8 },
  strength: { who: ['players', 'bench'], stats: ['strength'], seeds: 20 },
  bench: { who: ['bench'], stats: ['shooting', 'strength', 'speed'], seeds: 4 },
} as const;
type Push = keyof typeof PUSHES;
/** Red has the better of it in `red`, Blue in `blue`, on the same seeds. */
const games = {} as Record<Push, { red: HoopsResult[]; blue: HoopsResult[] }>;
const everyGame = (): HoopsResult[] => Object.values(games).flatMap((g) => [...g.red, ...g.blue]);

/** One side at 95 in what is pushed and the other at 25, everyone else as he was. */
function playedWith(push: Push, better: Side): HoopsResult[] {
  const { who, stats, seeds } = PUSHES[push];
  const t = labSides('red', 'blue');
  const at = (sheet: HoopsTeamSheet, v: number): HoopsTeamSheet => {
    const set = Object.fromEntries(stats.map((k) => [k, v]));
    const out = { ...sheet };
    for (const list of who) out[list] = sheet[list].map((p) => ({ ...p, stats: { ...p.stats, ...set } }));
    return out;
  };
  const [home, away] = better === 'home' ? [95, 25] : [25, 95];
  return Array.from({ length: seeds }, (_, i) => runMatch(at(t.home, home), at(t.away, away), { seed: i + 1 }));
}
beforeAll(() => {
  // This asks where the points are put, not how much a stat is worth: with the knob that
  // shrinks stats (when the engine has it) the pushes would drown in luck, so they count in full.
  const full = { 'stat.effect': 1 };
  const undo = checkHoops(full).length ? (): void => {} : applyHoops(full);
  try {
    for (const push of Object.keys(PUSHES) as Push[]) games[push] = { red: playedWith(push, 'home'), blue: playedWith(push, 'away') };
  } finally {
    undo();
  }
}, 120_000);

describe('in played matches', () => {
  it('the parts add up to the final margin, the counts to the totals, and the bench is kept out of the sum', () => {
    for (const g of everyGame()) {
      const s = splitMargin(g);
      expect(s.margin).toBe(g.score.home - g.score.away);
      expect(sum(Object.values(s.parts))).toBeCloseTo(s.margin, 9);
      expect(Object.keys(s.parts)).not.toContain('bench');
      for (const side of ['home', 'away'] as const) {
        const [t, x] = [s.tally[side], g.totals[side]];
        expect(t.twos.taken + t.breaks.taken + t.threes.taken).toBe(sum(Object.values(x.shots)));
        expect(t.twos.made + t.breaks.made + t.threes.made).toBe(sum(Object.values(x.makes)));
        expect([t.free.made, t.free.taken, t.turnovers, t.offReb]).toEqual([x.freeMade, x.freeTaken, x.turnovers, x.offReb]);
        const bench = g.men.filter((m) => m.side === side && !m.starter).map((m) => m.id);
        expect(t.bench.points).toBe(sum(g.players.filter((l) => bench.includes(l.id)).map((l) => l.points)));
        // What `rest` counts as possessions is near enough what the match called them.
        const goes = sum(Object.values(x.shots)) + t.trips + t.turnovers - t.offReb;
        expect(Math.abs(goes - x.possessions), `seed ${g.seed} ${side}`).toBeLessThanOrEqual(6);
      }
    }
  });

  it('names no more than three, each worth a basket or more, biggest first, and for the winner unless it was close', () => {
    for (const g of everyGame()) {
      const r = reasons(g, names);
      expect(r.close).toBe(Math.abs(r.split.margin) <= 3);
      expect(r.top.length).toBeLessThanOrEqual(3);
      // Every reason is a part of the margin; the bench is not one.
      for (const x of [...r.top, ...(r.against ? [r.against] : [])]) {
        expect(x.key).not.toBe('bench');
        expect(x.points).toBe(Math.abs(r.split.parts[x.key as PartKey]));
      }
      expect(r.bench?.points ?? 0).toBe(Math.abs(r.split.bench) >= 2 ? Math.abs(r.split.bench) : 0);
      r.top.forEach((x, i) => {
        expect(x.points).toBeGreaterThanOrEqual(2);
        expect(x.points).toBeLessThanOrEqual(r.top[i - 1]?.points ?? Infinity);
        if (!r.close) expect(x.side).toBe(r.split.margin > 0 ? 'home' : 'away');
      });
    }
  });

  it('a side made better at one thing gains in the part that thing belongs to', () => {
    const KEYS: PartKey[] = ['twos', 'threes', 'breaks', 'line', 'turnovers', 'rebounds', 'rest'];
    // Half the gap between the push going Red's way and going Blue's: what the two sides are otherwise cancels out.
    const gain = (push: Push, of: (s: Split) => number): number => {
      const { red, blue } = games[push];
      const total = (list: HoopsResult[]): number => sum(list.map((g) => of(splitMargin(g))));
      return (total(red) - total(blue)) / 2 / red.length;
    };
    const parts = (push: Push): Record<PartKey, number> => Object.fromEntries(KEYS.map((k) => [k, gain(push, (s) => s.parts[k])])) as Record<PartKey, number>;
    // The floors are three standard errors or so under what 60 seeds and more gave, so another roll of the dice does not cross them.
    const shooting = parts('shooting');
    expect(shooting.twos + shooting.threes, JSON.stringify(shooting)).toBeGreaterThan(5);
    const [handling, strength] = [parts('handling'), parts('strength')];
    expect(handling.turnovers, JSON.stringify(handling)).toBeGreaterThan(1);
    // Strength wins shots inside too, and a side that misses less has less to rebound, so this one is faint.
    expect(strength.rebounds, JSON.stringify(strength)).toBeGreaterThan(0);
    // Each to its own part, and not to the other's.
    expect(handling.turnovers + strength.rebounds - handling.rebounds - strength.turnovers).toBeGreaterThan(2);
    expect(gain('bench', (s) => s.bench)).toBeGreaterThan(5);
  });
});

describe('the tab', () => {
  it('says the bench is a rate over the same minutes and counted already, and in a close match whose the points were', () => {
    const r = { side: 'away' as const, points: 9.6, text: '' };
    expect(worthWords({ ...r, key: 'twos' }, false, names)).toBe('Worth about 10 points.');
    expect(worthWords({ ...r, key: 'twos' }, true, names)).toBe('Worth about 10 points to Blue.');
    expect(worthWords({ ...r, key: 'bench' }, true, names)).toBe('Over the same minutes that is about 10 points more. What the benches scored is in the parts already.');
  });

  it('writes who a part helped and by how much', () => {
    expect([worth(4.24, names), worth(-0.96, names), worth(0.04, names), worth(-7, names, 0)]).toEqual(['Red +4.2', 'Blue +1.0', 'level', 'Blue +7']);
  });
});
