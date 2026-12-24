// tests/match/hoops/report.test.ts — the Monday back page: every line it can print is true of
// the match it is printed for. The facts are worked out again here, the long way round, from
// the event log, and every blank and every claim of every line is held to them.
import { beforeAll, describe, expect, it } from 'vitest';
import { HoopLabController, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';
import { playerLines, playerOfMatch } from '../../../src/match/hoops/totals';
import type { Side } from '../../../src/match/hoops/court';
import type { HoopsEvent, ManView } from '../../../src/match/hoops/snapshot';
import { isDunkMake } from '../../../src/match/hoops/view/show/styles';
import { countWord } from '../../../src/match/hoops/words/commentary';
import { backPage, type Report } from '../../../src/match/hoops/words/report';
import { STORY, type Extra, type Shape, type StoryKind, type Told, type Turn } from '../../../src/match/hoops/words/reportFacts';
import { EXTRAS, HEADLINES, MEN, OPENERS, TURNS } from '../../../src/match/hoops/words/reportLines';

const other = (k: Side): Side => (k === 'home' ? 'away' : 'home');

function played(seed: number, teams = ''): Told {
  const c = new HoopLabController(parseHoopLabHash(`#hooplab?seed=${seed}${teams}`));
  c.seek(Infinity);
  const { cur: s, history } = c.runner;
  const lines = playerLines(history, s.men);
  return { events: [...history], men: s.men, teams: s.teams, score: s.score, periods: s.periods, quarters: s.clock.quarters, lines, best: playerOfMatch(lines, s.score) };
}

const MEN20 = Array.from({ length: 20 }, (_, id) => ({ id, side: id < 10 ? 'home' : 'away', name: `Man${id}`, pos: (['PG', 'SG', 'SF', 'PF', 'C'] as const)[id % 5]! })) as ManView[];
type Score = [quarter: number, side: Side, points: 1 | 2 | 3, more?: Partial<HoopsEvent>];
/** A made-up match: 1,000 ticks a quarter, the scores spread through each in order, or on the tick given. */
function made(scores: Score[], quarters = 4): Told {
  const events: HoopsEvent[] = [];
  const periods = { home: Array<number>(quarters).fill(0), away: Array<number>(quarters).fill(0) };
  for (let q = 1; q <= quarters; q++) {
    events.push({ tick: (q - 1) * 1000, kind: q === 1 ? 'tip-off' : 'quarter-start', side: 'home', text: '' });
    const mine = scores.filter((x) => x[0] === q);
    mine.forEach(([, side, points, more], i) => {
      periods[side][q - 1]! += points;
      events.push({ tick: (q - 1) * 1000 + Math.floor((900 * (i + 1)) / (mine.length + 1)), kind: 'make', side, points, man: side === 'home' ? 0 : 10, player: 0, zone: points === 3 ? 'three' : 'mid', text: '', ...more });
    });
    events.push({ tick: q * 1000 - 1, kind: q === quarters ? 'end' : 'quarter-end', side: 'home', text: '' });
  }
  const sum = (k: Side): number => periods[k].reduce((a, b) => a + b, 0);
  const score = { home: sum('home'), away: sum('away') };
  const lines = playerLines(events, MEN20);
  return { events, men: MEN20, teams: { home: 'Mozzies', away: 'Pips' }, score, periods, quarters: 4, lines, best: playerOfMatch(lines, score) };
}
const some = (n: number, ...s: Score): Score[] => Array.from({ length: n }, () => s);

/** The match again, by hand: the lead after each score, and from it everything the report can say. */
function truth(t: Told) {
  const makes = t.events.filter((e) => e.kind === 'make');
  const won: Side = t.score.away > t.score.home ? 'away' : 'home';
  const lost = other(won);
  let lead = 0;
  let front = 0;
  let swaps = 0;
  const leads = [0];
  let run = { side: won, points: 0, from: 0, to: 0 };
  let best = run;
  const starts = t.events.filter((e) => e.kind === 'tip-off' || e.kind === 'quarter-start').map((e) => t.events.indexOf(e));
  const quarterOf = (e: HoopsEvent): number => starts.filter((i) => i < t.events.indexOf(e)).length;
  for (const e of makes) {
    lead += e.side === won ? e.points! : -e.points!;
    leads.push(lead);
    if (lead && Math.sign(lead) !== front) {
      if (front) swaps++;
      front = Math.sign(lead);
    }
    const q = quarterOf(e);
    run = e.side === run.side && run.points ? { ...run, points: run.points + e.points!, to: q } : { side: e.side, points: e.points!, from: q, to: q };
    if (run.points > best.points) best = run;
  }
  const by = (man: number, is: (e: HoopsEvent) => boolean): number => t.events.filter((e) => e.man === man && is(e)).length;
  const points = (man: number): number => makes.filter((e) => e.man === man).reduce((a, e) => a + e.points!, 0);
  const team = (k: Side, f: (man: number) => number): number => t.men.filter((m) => m.side === k).reduce((a, m) => a + f(m.id), 0);
  const counts: Record<'boards' | 'turnovers' | 'threes' | 'free' | 'bench', (man: number) => number> = {
    boards: (m) => by(m, (e) => e.kind === 'rebound'), turnovers: (m) => by(m, (e) => e.kind === 'turnover'), threes: (m) => by(m, (e) => e.kind === 'make' && e.points === 3),
    free: (m) => by(m, (e) => e.kind === 'make' && !!e.free), bench: (m) => ((m >= 5 && m < 10) || m >= 15 ? points(m) : 0),
  };
  return { makes, won, lost, margin: Math.abs(t.score.home - t.score.away), down: -Math.min(...leads), up: Math.max(...leads), swaps, run: best, by, points, team, counts };
}

const ORDINAL = ['first quarter', 'second quarter', 'third quarter', 'fourth quarter', 'first overtime', 'second overtime', 'third overtime', 'fourth overtime'];
const many = (n: number, one: string): string => (n === 1 ? `one ${one}` : `${countWord(n)} ${one}s`);

/** Hold a report to the match: its kind, and every blank it filled. */
function check(t: Told, r: Report): void {
  const x = truth(t);
  const name = (k: Side): string => t.teams[k];
  const overtimes = t.periods.home.length - t.quarters;
  const end = t.events.find((e) => e.kind === 'end')!;
  const last = x.makes[x.makes.length - 1]!;
  // What a line of each kind takes for granted.
  const kinds: Record<StoryKind, boolean> = {
    draw: x.margin === 0,
    buzzer: x.margin > 0 && !last.free && last.side === x.won && x.margin <= last.points! && end.tick - last.tick <= 24,
    upset: x.margin > 0 && !!t.ratings && t.ratings[x.lost] - t.ratings[x.won] >= STORY.upset,
    comeback: x.margin > 0 && x.down >= STORY.comeback,
    overtime: x.margin > 0 && overtimes > 0,
    blowout: x.margin >= STORY.blowout,
    close: x.margin > 0 && x.margin <= STORY.close,
    seesaw: x.margin > 0 && x.swaps >= STORY.seesaw,
    wire: x.margin > 0 && x.down <= 0,
    steady: x.margin > STORY.close,
  };
  expect(kinds[r.kind], r.kind).toBe(true);
  const hi = Math.max(t.score.home, t.score.away);
  const main: Record<string, string> = { winners: name(x.won), losers: name(x.lost), score: `${hi}–${hi - x.margin}`, margin: countWord(x.margin), down: countWord(x.down), up: countWord(x.up), hero: t.men[last.man!]!.name, overtimes: overtimes === 1 ? 'overtime' : `${countWord(overtimes)} overtimes` };
  expect(r.story.length).toBeGreaterThanOrEqual(3);
  expect(r.story.length).toBeLessThanOrEqual(4);
  for (const w of [r.headline, ...r.story]) {
    const [part, topic] = w.from.split(':') as [string, string];
    const told = (want: Record<string, string>): void => {
      for (const k of Object.keys(w.fill)) if (w.line.includes(`{${k}}`)) expect(w.fill[k], `${w.text} (${k})`).toBe(want[k]);
      expect(w.text).not.toMatch(/[{}]|undefined|NaN/);
    };
    if (part === 'head' || part === 'open') told(main);
    if (part === 'man') {
      const b = t.best.id;
      const [reb, ast, stl, blk] = [x.by(b, (e) => e.kind === 'rebound'), x.makes.filter((e) => e.assistMan === b).length, x.by(b, (e) => e.kind === 'steal'), x.by(b, (e) => e.kind === 'block')];
      told({ man: t.men[b]!.name, team: name(t.men[b]!.side), points: many(x.points(b), 'point'), rebounds: many(reb, 'rebound'), assists: many(ast, 'assist'), steals: many(stl, 'steal'), blocks: many(blk, 'block') });
    }
    if (part === 'turn') {
      const half = (k: Side): number => t.periods[k][0]! + t.periods[k][1]!;
      const [front, back] = half('away') > half('home') ? (['away', 'home'] as const) : (['home', 'away'] as const);
      if (topic === 'run') told({ side: name(x.run.side), other: name(other(x.run.side)), points: countWord(x.run.points), when: x.run.from === x.run.to ? `in the ${ORDINAL[x.run.from - 1]}` : `from the ${ORDINAL[x.run.from - 1]} into the ${ORDINAL[x.run.to - 1]!.replace(' quarter', '')}` });
      if (topic === 'changes') told({ times: countWord(x.swaps) });
      if (topic === 'half') told({ side: name(front), other: name(back), half: `${half(front)}–${half(back)}` });
      if (topic === 'level-half') {
        expect(half('home')).toBe(half('away'));
        told({ each: String(half('home')) });
      }
      if (topic === 'quarter') {
        const q = ORDINAL.indexOf(w.fill.quarter!);
        const side: Side = w.fill.side === name('home') ? 'home' : 'away';
        expect(t.periods[side][q]! - t.periods[other(side)][q]!).toBeGreaterThanOrEqual(STORY.quarter);
        told({ side: name(side), other: name(other(side)), quarter: ORDINAL[q]!, q: `${t.periods[side][q]}–${t.periods[other(side)][q]}` });
      }
    }
    if (part === 'extra') {
      if (topic === 'dunks') {
        const slams = (m: number): number => x.by(m, (e) => isDunkMake(e, { men: [...t.men], players: [] }));
        const flyer = t.men.find((m) => m.name === w.fill.flyer && slams(m.id) === Math.max(...t.men.map((y) => slams(y.id))))!;
        told({ flyer: flyer.name, club: name(flyer.side), dunks: countWord(slams(flyer.id)) });
      } else if (topic === 'other') {
        const theirs = other(t.men[t.best.id]!.side);
        const top = Math.max(...t.men.filter((m) => m.side === theirs).map((m) => x.points(m.id)));
        expect(t.men.some((m) => m.side === theirs && m.name === w.fill.rival && x.points(m.id) === top), w.text).toBe(true);
        told({ rival: w.fill.rival!, theirs: name(theirs), had: countWord(top) });
      } else {
        const f = x.counts[topic as keyof typeof x.counts];
        const [h, a] = [x.team('home', f), x.team('away', f)];
        const more: Side = h > a ? 'home' : 'away';
        told({ more: name(more), fewer: name(other(more)), count: `${Math.max(h, a)}–${Math.min(h, a)}`, most: String(Math.max(h, a)), least: String(Math.min(h, a)) });
      }
    }
  }
}

describe('real matches', () => {
  const SEEDS = 16;
  const all: Told[] = [];
  beforeAll(() => {
    for (let seed = 1; seed <= SEEDS; seed++) all.push(played(seed, seed % 2 ? '&home=red60&away=blue64' : '&home=mozzies&away=big-prawns'));
  }, 120_000);

  it('are told truly, in every line there is for them', () => {
    // Twelve numbers deal every headline and every opener of its kind.
    for (const t of all) for (let issue = 1; issue <= 12; issue++) for (const ratings of [undefined, { home: 50, away: 70 }, { home: 70, away: 50 }]) {
      const told = { ...t, ...(ratings ? { ratings } : {}) };
      check(told, backPage(told, issue));
    }
  });

  it('take any number for an issue', () => {
    for (const issue of [0, -7, 2 ** 31 + 5, 2 ** 32 - 1, 2 ** 40]) check(all[0]!, backPage(all[0]!, issue));
  });

  it('read differently from one to the next, and the same each time', () => {
    const pages = all.map((t, i) => backPage(t, i + 1));
    pages.forEach((p, i) => {
      expect(backPage(all[i]!, i + 1)).toEqual(p);
      const next = pages[i + 1];
      if (!next) return;
      expect(next.headline.line).not.toBe(p.headline.line);
      expect(next.story[0]!.line).not.toBe(p.story[0]!.line);
    });
    expect(new Set(pages.map((p) => p.kind)).size).toBeGreaterThan(2);
  });
});

describe('the lines', () => {
  it('claim nothing their list cannot promise', () => {
    // `close` may have been won at the death, either side may have forced overtime, a run may be
    // the losers', and two men may share the most points.
    const promises: [readonly string[], RegExp][] = [
      [[...HEADLINES.close, ...OPENERS.close], /hang on|hold on|held (off|on)|led all/i],
      [[...HEADLINES.overtime, ...OPENERS.overtime], /pushed|forced|levelled/i],
      [TURNS.run, /damage|decid|won it/i],
      // The lead changes may all have come early.
      [[...HEADLINES.seesaw, ...OPENERS.seesaw], /all (night|match)|to the end/i],
      [EXTRAS.other, /top-scored|top scorer|led the way/i],
    ];
    for (const [lines, claim] of promises) for (const line of lines) expect(line).not.toMatch(claim);
  });

  it('can name more quarters than a match has', () => {
    const t = { ...made([[5, 'home', 3], [5, 'home', 3], [6, 'home', 3], [6, 'away', 2]]), quarters: 6 };
    for (let issue = 0; issue < 24; issue++) for (const s of [backPage(t, issue).headline, ...backPage(t, issue).story]) expect(s.text).not.toMatch(/undefined|[{}]/);
  });

  it('leave out half-time when there is none', () => {
    const t = { ...made([[1, 'home', 2], [2, 'away', 3], [3, 'home', 3]]), quarters: 3 };
    for (let issue = 0; issue < 12; issue++) for (const s of backPage(t, issue).story) expect(s.from).not.toMatch(/half/);
  });
});

describe('each kind of match', () => {
  const page = (t: Told): Report => {
    for (let issue = 0; issue < 24; issue++) check(t, backPage(t, issue));
    return backPage(t, 1);
  };
  const even: Score[] = [...some(4, 1, 'home', 2), ...some(4, 1, 'away', 2)];
  const late = (side: Side, points: 2 | 3): Score => [4, side, points, { tick: 3990 }];
  const cases: [StoryKind, Told][] = [
    ['draw', made(even)],
    ['buzzer', made([...even, late('away', 2)])],
    ['upset', { ...made([...even, ...some(3, 2, 'home', 2)]), ratings: { home: 50, away: 58 } }],
    ['comeback', made([...some(5, 1, 'away', 2), ...some(7, 3, 'home', 2)])],
    ['overtime', made([...even, ...some(3, 5, 'home', 2)], 5)],
    ['blowout', made([...some(2, 1, 'away', 2), ...some(10, 2, 'home', 2)])],
    ['close', made([...even, [2, 'home', 2], [4, 'home', 1, { free: { n: 1, of: 1 } }]])],
    ['seesaw', made([[1, 'home', 2], [1, 'away', 3], [1, 'home', 2], [1, 'away', 3], [1, 'home', 3], [1, 'away', 3], ...some(3, 2, 'away', 2)])],
    ['wire', made([...some(3, 1, 'home', 2), [2, 'away', 2], [3, 'home', 2]])],
    ['steady', made([[1, 'away', 2], ...some(4, 2, 'home', 2)])],
  ];
  for (const [kind, t] of cases) it(`${kind}: known for what it was, and told truly`, () => expect(page(t).kind).toBe(kind));

  it('no buzzer-beater from the line, by a side already in front, or with time left', () => {
    expect(backPage(made([...even, [4, 'home', 1, { tick: 3990, free: { n: 1, of: 1 } }]]), 1).kind).toBe('close');
    expect(backPage(made([...even, [3, 'home', 2], late('home', 2)]), 1).kind).not.toBe('buzzer');
    expect(backPage(made([...even, [4, 'home', 2, { tick: 3960 }]]), 1).kind).toBe('close');
  });
});

describe('the lines', () => {
  const blanks = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
  const every = [HEADLINES, OPENERS, TURNS, MEN, EXTRAS].flatMap((lists) => Object.entries(lists as Record<string, readonly string[]>).flatMap(([key, lines]) => lines.map((line) => ({ key, line }))));

  it('carry no number of their own, and none is in twice', () => {
    for (const { line } of every) expect(line.replace(/\{\w+\}/g, ''), line).not.toMatch(/\d/);
    expect(new Set(every.map((x) => x.line)).size).toBe(every.length);
  });

  it('are as many in each list of a sort, so neighbours never share one', () => {
    for (const lists of [HEADLINES, OPENERS]) expect(new Set(Object.values(lists).map((l) => l.length)).size).toBe(1);
  });

  it('ask only for blanks the match can fill', () => {
    const main = ['winners', 'losers', 'score', 'margin'];
    const also: Partial<Record<StoryKind, string[]>> = { buzzer: ['hero'], comeback: ['down'], overtime: ['overtimes'] };
    for (const lists of [HEADLINES, OPENERS]) for (const [kind, lines] of Object.entries(lists)) for (const line of lines) expect([...main, ...(also[kind as StoryKind] ?? [])], line).toEqual(expect.arrayContaining(blanks(line)));
    const turns: Record<Turn, string[]> = { run: ['side', 'other', 'points', 'when'], quarter: ['side', 'other', 'quarter', 'q'], changes: ['times'], half: ['side', 'other', 'half'], 'level-half': ['each'] };
    for (const [k, lines] of Object.entries(TURNS)) for (const line of lines) expect(turns[k as Turn], line).toEqual(expect.arrayContaining(blanks(line)));
    for (const k of Object.keys(MEN) as Shape[]) for (const line of MEN[k]) expect(['man', 'team', 'points', 'rebounds', 'assists', 'steals', 'blocks'], line).toEqual(expect.arrayContaining(blanks(line)));
    const edge = ['more', 'fewer', 'count', 'most', 'least'];
    for (const [k, lines] of Object.entries(EXTRAS)) for (const line of lines) expect({ dunks: ['flyer', 'club', 'dunks'], other: ['rival', 'theirs', 'had'] }[k as Extra & ('dunks' | 'other')] ?? edge, line).toEqual(expect.arrayContaining(blanks(line)));
  });
});
