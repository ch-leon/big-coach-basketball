// tests/match/hoops/commentary.test.ts — the basketball commentary: a bank with lines for
// everything the match sends, each of them short enough and properly filled; the right moment
// for an event; no line twice; the same words however a match is reached; and the match
// untouched by any of it.
import { beforeAll, describe, expect, it } from 'vitest';
import { HoopLabController, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import type { HoopsEvent, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { tickerModel } from '../../../src/match/hoops/view/ticker';
import { CALLS, Commentary, countWord, fillLine, NAME_FIT, TICKER_FIT_CHARS, type Call, type Fill } from '../../../src/match/hoops/words/commentary';
import { LINES } from '../../../src/match/hoops/words/commentaryLines';

const ALL = Object.values(LINES).flat();
const SEEDS = 12;

interface Played {
  calls: Call[];
  events: HoopsEvent[];
  end: HoopsSnapshot;
}
function play(seed: number, listen = true): Played {
  const t = labSides('red', 'blue');
  const sim = new HoopsSim(t.home, t.away, seed);
  const c = new Commentary(seed);
  const events: HoopsEvent[] = [];
  let end = sim.snapshot();
  while (!sim.finished) {
    sim.step();
    end = sim.snapshot();
    events.push(...end.events);
    if (listen) c.hear(end);
  }
  return { calls: c.calls, events, end };
}

let start: HoopsSnapshot;
let played: Played[];
beforeAll(() => {
  const t = labSides('red', 'blue');
  start = new HoopsSim(t.home, t.away, 1).snapshot();
  played = Array.from({ length: SEEDS }, (_, i) => play(i + 1));
});

/** What a fresh commentator says of `events`, all on one tick, with the score after them. */
function told(events: (Omit<HoopsEvent, 'tick' | 'text' | 'kind'> & { kind: string; oop?: boolean })[], over: { home?: number; away?: number; quarter?: number; game?: number; finished?: boolean } = {}): Call | null {
  const c = new Commentary(3);
  c.hear({
    ...start,
    tick: 50,
    score: { home: over.home ?? 20, away: over.away ?? 14 },
    clock: { ...start.clock, quarter: over.quarter ?? 2, game: over.game ?? 70, shot: 9 },
    finished: over.finished ?? false,
    events: events.map((e) => ({ ...e, tick: 50, text: '' }) as HoopsEvent),
  });
  return c.now;
}
const two = { kind: 'make', side: 'home', player: 1, man: 1, zone: 'mid', points: 2 } as const;

describe('the lines', () => {
  it('has several for every moment, more for the big and the common ones, and none twice', () => {
    for (const [key, lines] of Object.entries(LINES)) expect(lines.length, key).toBeGreaterThanOrEqual(3);
    for (const key of ['make:dunk', 'make:three', 'steal', 'block', 'rebound:defence', 'miss:three']) expect(LINES[key]!.length, key).toBeGreaterThanOrEqual(8);
    expect(new Set(ALL).size).toBe(ALL.length);
  });

  it('fits the ticker with the longest names, and leaves no placeholder', () => {
    const player = 'W'.repeat(NAME_FIT.player);
    const team = 'M'.repeat(NAME_FIT.team);
    const fill: Fill = { player, on: player, team, other: team, leader: team, trailer: team, hi: '100', lo: '100', margin: 'seventeen', n: 'seventeen' };
    for (const line of ALL) {
      const text = fillLine(line, fill);
      expect(text, line).not.toBeNull();
      expect(text, line).not.toMatch(/[{}]/);
      expect(text!.length, text!).toBeLessThanOrEqual(TICKER_FIT_CHARS);
    }
  });

  it('allows for every name the lab can make', () => {
    for (const id of ['red', 'blue', 'green', 'gold']) {
      const t = labSides(id, id);
      for (const side of [t.home, t.away]) for (const p of [...side.players, ...side.bench]) expect(p.name.length).toBeLessThanOrEqual(NAME_FIT.player);
    }
  });

  it('opens each sentence with a capital, and carries on small after three dots', () => {
    expect(fillLine('{n} on the trot. {n}!', { n: 'eight' })).toBe('Eight on the trot. Eight!');
    expect(fillLine('{player} for three... no.', { player: 'Molby' })).toBe('Molby for three... no.');
    expect(fillLine('{player} to {on}.', { player: 'Molby' })).toBeNull();
    expect(countWord(12)).toBe('twelve');
    expect(countWord(31)).toBe('31');
  });
});

describe('the right moment', () => {
  it('has something to say of every kind of event the match sends', () => {
    // On its own, each event the matches had gets a line, but for those another call covers.
    const covered = new Set(['foul:charge', 'free-throws:1', 'substitution:fouled-out', 'pass:thrown-away', 'inbound:thrown-away', 'drive:foul', 'drive:charge', 'drive:stripped', 'drive:handling']);
    const kinds = new Set<string>();
    for (const e of played.flatMap((p) => p.events)) {
      const what = e.kind === 'free-throws' ? `${e.kind}:${e.shots}` : `${e.kind}:${e.detail ?? ''}`;
      if (kinds.has(what) || e.fouled || (e.kind === 'foul' && e.personal === HOOPS.foul.out)) continue;
      kinds.add(what);
      if (covered.has(what)) expect(told([e]), what).toBeNull();
      else expect(told([e], { finished: e.kind === 'end' }), what).not.toBeNull();
    }
    expect(kinds.size).toBeGreaterThan(30);
  });

  it('reads the score', () => {
    expect(told([two], { home: 21, away: 20 })?.key).toBe('make:lead');
    expect(told([two], { home: 20, away: 20 })?.key).toBe('make:level');
    expect(told([two], { home: 21, away: 20, quarter: 4, game: 20 })?.key).toBe('make:lead-late');
    expect(told([two], { home: 20, away: 20, quarter: 4, game: 20 })?.key).toBe('make:level-late');
    // The first basket of the match is not a lead changing hands.
    expect(told([two], { home: 2, away: 0 })?.key).not.toBe('make:lead');
    const miss = { ...two, kind: 'miss' } as const;
    expect(told([miss], { home: 20, away: 21, quarter: 4, game: 20 })?.key).toBe('miss:clutch');
    expect(told([miss], { home: 20, away: 31, quarter: 4, game: 20 })?.key).toBe('miss:other');
  });

  it('knows a shot on the horn, and one that wins the match', () => {
    expect(told([two], { game: 0 })?.key).toBe('make:buzzer');
    const end = [{ kind: 'quarter-end', side: 'home', quarter: 4 }, { kind: 'end', side: 'home', quarter: 4 }] as const;
    const over = { quarter: 4, game: 0, finished: true };
    expect(told([two, ...end], { ...over, home: 21, away: 20 })?.key).toBe('end:buzzer');
    // A basket on the horn that did not turn the match is only the end of it.
    expect(told([two, ...end], { ...over, home: 25, away: 20 })?.key).toBe('end');
    expect(told([...end], { ...over, home: 21, away: 20 })?.key).toBe('end:close');
    expect(told([...end], { ...over, home: 20, away: 20 })?.key).toBe('end:level');
  });

  it('counts a run, and a man’s points', () => {
    const c = new Commentary(3);
    const keys: string[] = [];
    for (let i = 1; i <= 6; i++) {
      c.hear({ ...start, tick: i * 100, score: { home: 2 * i, away: 1 }, clock: { ...start.clock, quarter: 1, game: 70 }, events: [{ ...two, player: i % 2, man: i % 2, tick: i * 100, text: '' }] });
      keys.push(c.now!.key);
    }
    expect(keys[3]).toBe('make:run');
    expect(keys[5]).toBe('make:run');
    expect(keys.filter((k) => k === 'make:run')).toHaveLength(2);
  });

  it('has its lines ready for blocks, lobs and overtime, and never says them until the match has them', () => {
    expect(told([{ kind: 'block', side: 'away', player: 7, man: 12, to: 1 }])?.text).toContain(start.men[12]!.name);
    expect(told([{ ...two, zone: 'rim', oop: true }])?.key).toBe('make:alley-oop');
    expect(told([{ ...two, kind: 'miss', zone: 'rim', oop: true }])?.key).toBe('miss:alley-oop');
    const level = { home: 20, away: 20, game: 0 };
    expect(told([{ kind: 'quarter-end', side: 'home', quarter: 4 }], { ...level, quarter: 4 })?.key).toBe('overtime:coming');
    expect(told([{ kind: 'quarter-start', side: 'home', quarter: 5 }], { ...level, quarter: 5, game: 60 })?.key).toBe('overtime:start');
    expect(told([{ kind: 'quarter-end', side: 'home', quarter: 5 }], { ...level, quarter: 5 })?.key).toBe('overtime:again');
    expect(told([{ kind: 'end', side: 'home', quarter: 5 }], { ...level, home: 24, quarter: 5, finished: true })?.key).toBe('end:overtime');
    // A kind it has never heard of is passed over.
    expect(told([{ kind: 'timeout', side: 'home' }])).toBeNull();
    for (const p of played) {
      const sent = (kind: string): boolean => p.events.some((e) => (e.kind as string) === kind);
      if (!sent('block')) expect(p.calls.some((c) => c.key === 'block')).toBe(false);
      if (p.end.clock.quarter <= HOOPS.match.quarters) expect(p.calls.some((c) => c.key.includes('overtime'))).toBe(false);
    }
  });
});

describe('a whole match', () => {
  it('is talked through from the tip to full time, every line filled and time to read each', () => {
    for (const { calls, end } of played) {
      expect(calls[0]!.key).toBe('tip-off');
      expect(calls[calls.length - 1]!.key).toMatch(/^end/);
      expect(calls[calls.length - 1]!.tick).toBe(end.tick);
      expect(calls.length).toBeGreaterThan(80);
      calls.forEach((c, i) => {
        expect(c.text).not.toMatch(/[{}]|undefined/);
        expect(c.text.length, c.text).toBeLessThanOrEqual(TICKER_FIT_CHARS);
        const gap = c.tick - (calls[i - 1]?.tick ?? -99);
        if (c.weight < 4) expect(gap, c.text).toBeGreaterThanOrEqual(Math.round(CALLS.hold.bigger * 20));
      });
    }
  });

  it('does not repeat a routine line, or any template before its moment has used the rest', () => {
    for (const { calls } of played) {
      const routine = calls.filter((c) => c.weight < 2).map((c) => `${c.key} ${c.text}`);
      expect(new Set(routine).size).toBe(routine.length);
    }
    // Two matches do not open with the same run of words.
    expect(new Set(played.map((p) => p.calls.slice(0, 6).map((c) => c.text).join('|'))).size).toBe(SEEDS);
  });

  it('says the same words played, stepped to or scrubbed back to', () => {
    const lab = (hash: string): { ctrl: HoopLabController; words: Commentary } => {
      const words = new Commentary(5);
      return { ctrl: new HoopLabController(parseHoopLabHash(hash), (r) => words.hear(r.cur)), words };
    };
    const watched = lab('#hooplab?seed=5');
    watched.ctrl.setSpeed(4);
    watched.ctrl.play();
    while (watched.ctrl.tick < 3000) watched.ctrl.update(16);
    const at = watched.ctrl.tick;
    const flagged = lab(`#hooplab?seed=5&tick=${at}`);
    expect(flagged.words.calls).toEqual(watched.words.calls);
    watched.ctrl.seek(at + 900);
    watched.ctrl.seek(at);
    expect(watched.words.calls).toEqual(flagged.words.calls);
  });

  it('changes nothing about the match', () => {
    const silent = play(4, false);
    expect(played[3]!.events).toEqual(silent.events);
    expect(played[3]!.end).toEqual(silent.end);
  });
});

describe('the ticker', () => {
  const call = (weight: Call['weight'], text: string): Call => ({ tick: 0, of: 0, key: 'k', weight, text });

  it('shows the latest line, big ones in gold, and skims to the baskets at speed', () => {
    const calls = [call(3, 'dunk'), call(2, 'steal'), call(0, 'pass')];
    expect(tickerModel([], 1)).toBeNull();
    expect(tickerModel(calls, 1)).toEqual({ text: 'pass', big: false });
    expect(tickerModel(calls, 4)).toEqual({ text: 'steal', big: false });
    expect(tickerModel(calls.slice(0, 1), 4)).toEqual({ text: 'dunk', big: true });
    expect(tickerModel(calls.slice(2), 2)).toBeNull();
  });
});
