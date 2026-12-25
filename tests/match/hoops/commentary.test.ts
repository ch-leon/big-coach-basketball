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
import { hoopsLayout } from '../../../src/match/hoops/view/layout';
import { aboveTicker, TICKER_H, tickerModel } from '../../../src/match/hoops/view/ticker';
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
function told(events: (Omit<HoopsEvent, 'tick' | 'text' | 'kind'> & { kind: string })[], over: { home?: number; away?: number; quarter?: number; game?: number; finished?: boolean } = {}): Call | null {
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
    const fill: Fill = { player, on: player, team, other: team, leader: team, trailer: team, hi: '100', lo: '100', margin: 'seventeen', n: 'seventeen', plan: 'Run and gun, Press' };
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

  it('fits a club playing itself, whose second string has the longest name there is', () => {
    for (const line of ALL) {
      const text = fillLine(line, { player: 'Wesridge', on: 'Briridge', team: 'Bin Chickens B', other: 'Bin Chickens', leader: 'Bin Chickens B', trailer: 'Bin Chickens', hi: '48', lo: '31', margin: 'seventeen', n: 'seventeen', plan: 'Run and gun, Press' })!;
      expect(text.length, text).toBeLessThanOrEqual(TICKER_FIT_CHARS);
    }
  });

  it('says a shot was open, or easy, only of one that was', () => {
    const free = /\b(open|unguarded|easy|easier|all alone|all day|clean look)\b|you left|leave \{player\}|nobody (home|near|on|had)|stand near/i;
    for (const [key, lines] of Object.entries(LINES)) {
      if (!/^(make|miss|shot)/.test(key) || key.endsWith('open')) continue;
      for (const line of lines) expect(line, key).not.toMatch(free);
    }
  });

  it('says nobody got a pass that went out, and does not say who has it when the shot clock goes', () => {
    for (const line of LINES['turnover:bad-pass']!) expect(line).not.toMatch(/shirt|steal|stole|pick|pinch|\{other\}/i);
    for (const line of LINES['turnover:shot-clock']!) expect(line).not.toMatch(/still has/i);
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
    // On its own, each event the matches had gets a line, but for those another call covers (a strip is always a steal).
    const covered = new Set(['foul:charge', 'free-throws:1', 'substitution:fouled-out', 'pass:thrown-away', 'inbound:thrown-away', 'drive:foul', 'drive:charge', 'drive:stripped', 'drive:handling', 'post:fouled', 'post:loses', 'shot:lob', 'turnover:stripped']);
    const kinds = new Set<string>();
    for (const e of played.flatMap((p) => p.events)) {
      const what = e.kind === 'free-throws' ? `${e.kind}:${e.shots}` : `${e.kind}:${e.detail ?? (e.lob || e.oop ? 'lob' : '')}`;
      if (kinds.has(what) || e.fouled || (e.kind === 'foul' && e.personal === HOOPS.foul.out)) continue;
      kinds.add(what);
      if (covered.has(what)) expect(told([e]), what).toBeNull();
      else expect(told([e], { finished: e.kind === 'end' }), what).not.toBeNull();
    }
    expect(kinds.size).toBeGreaterThan(30);
    // Those the matches above may not have had, by name.
    for (const [kind, details] of [['screen', ['over', 'under', 'switch', 'hedge']], ['post', ['shoots', 'passes', 'resets']], ['foul', ['late', 'post']]] as const)
      for (const detail of details) expect(told([{ kind, side: 'home', player: 1, to: 6, detail }])?.key).toBe(`${kind}:${detail}`);
  });

  it('calls a lob on its way up, and one that is tipped as a touched pass', () => {
    const lob = { kind: 'pass', side: 'home', player: 0, to: 4, lob: true } as const;
    expect(told([lob])?.key).toBe('pass:lob');
    expect(told([{ ...lob, detail: 'deflected' }])?.key).toBe('pass:touched');
  });

  it('says a side is holding the ball for the clock once a trip, when a man has stood there with it', () => {
    /** Eight seconds of a man with the ball, `game` s left at the start of them, and what is said. */
    const stand = (over: { quarter: number; game: number; shot: number | null; home?: number; away?: number; job?: 'handle' | 'drive' }): string[] => {
      const c = new Commentary(3);
      for (let t = 1; t <= 160; t++) {
        const gone = t / 20;
        c.hear({
          ...start, tick: t, events: [], phase: 'half-court', offence: 'home', ball: { kind: 'held', by: 0, dribbling: true },
          players: start.players.map((p) => (p.id === 0 ? { ...p, job: over.job ?? 'handle' } : p)),
          score: { home: over.home ?? 20, away: over.away ?? 20 },
          clock: { ...start.clock, quarter: over.quarter, game: over.game - gone, running: true, shot: over.shot === null ? null : over.shot - gone },
        });
      }
      return c.calls.map((x) => x.key);
    };
    expect(stand({ quarter: 1, game: 15, shot: null })).toEqual(['hold:last-shot']);
    expect(stand({ quarter: 1, game: 60, shot: 14 })).toEqual([]);
    expect(stand({ quarter: 1, game: 15, shot: null, job: 'drive' })).toEqual([]);
    expect(stand({ quarter: 4, game: 40, shot: 14, home: 24 })).toEqual(['hold:lead']);
    expect(stand({ quarter: 5, game: 40, shot: 14, home: 24 })).toEqual(['hold:lead']);
    // In front with the shot clock run down, he shoots: that is nobody holding for the last one.
    expect(stand({ quarter: 4, game: 7.5, shot: 6, home: 24 })).toEqual([]);
    expect(stand({ quarter: 4, game: 7.5, shot: 6 })).toEqual(['hold:last-shot']);
    // Too far behind to wait for one shot.
    expect(stand({ quarter: 4, game: 15, shot: null, away: 25 })).toEqual([]);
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

  it('tells a lead that changes hands from one taken back after a tie', () => {
    const c = new Commentary(3);
    const score = { home: 0, away: 0 };
    const keys = ([['home', 2], ['away', 3], ['home', 2], ['away', 1], ['home', 2]] as const).map(([side, points], i) => {
      score[side] += points;
      c.hear({ ...start, tick: (i + 1) * 200, score: { ...score }, clock: { ...start.clock, quarter: 2, game: 70 }, events: [{ ...two, tick: (i + 1) * 200, side, points, man: i, text: '' }] });
      return c.now!.key;
    });
    expect([keys[1], keys[2], keys[3], keys[4]]).toEqual(['make:lead', 'make:lead', 'make:level', 'make:lead-again']);
  });

  it('gives a basket on the horn the match from level as well as from behind', () => {
    const end = [{ kind: 'quarter-end', side: 'home', quarter: 4 }, { kind: 'end', side: 'home', quarter: 4 }] as const;
    const over = { quarter: 4, game: 0, finished: true };
    expect(told([two, ...end], { ...over, home: 22, away: 20 })?.key).toBe('end:buzzer');
    expect(told([two, ...end], { ...over, home: 23, away: 20 })?.key).toBe('end:close');
  });

  it('knows the easy miss from the hard one', () => {
    const miss = { ...two, kind: 'miss', zone: 'rim' } as const;
    const shot = (contest: 'open' | 'contested') => ({ ...two, kind: 'shot', zone: 'rim', contest, player: 1 }) as const;
    expect(told([shot('open'), miss])?.key).toMatch(/^miss:(rim-)?open$/);
    expect(told([shot('contested'), miss])?.key).toBe('miss:rim');
  });

  it('reads out a man’s points when a free throw gets him there', () => {
    const c = new Commentary(3);
    const score = (tick: number, home: number, extra: object): void => c.hear({ ...start, tick, score: { home, away: 40 }, clock: { ...start.clock, quarter: 2, game: 70 }, events: [{ ...two, tick, text: '', ...extra } as HoopsEvent] });
    for (let i = 1; i <= 3; i++) score(i * 100, 3 * i, { zone: 'three', points: 3 });
    score(400, 10, { zone: undefined, points: 1, free: { n: 1, of: 2 } });
    expect(c.now).toMatchObject({ key: 'make:tally' });
    expect(c.now!.text).toMatch(/ten/i);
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

  it('calls blocks, finished lobs and overtime, and speaks of overtime only when there is one', () => {
    expect(told([{ kind: 'block', side: 'away', player: 7, man: 12, to: 1 }])?.text).toContain(start.men[12]!.name);
    expect(told([{ ...two, zone: 'rim', oop: true }])?.key).toBe('make:alley-oop');
    expect(told([{ ...two, kind: 'miss', zone: 'rim', oop: true }])?.key).toBe('miss:alley-oop');
    const level = { home: 20, away: 20, game: 0 };
    expect(told([{ kind: 'quarter-end', side: 'home', quarter: 4 }], { ...level, quarter: 4 })?.key).toBe('overtime:coming');
    expect(told([{ kind: 'quarter-start', side: 'home', quarter: 5 }], { ...level, quarter: 5, game: 60 })?.key).toBe('overtime:start');
    expect(told([{ kind: 'quarter-start', side: 'home', quarter: 3, change: { side: 'away', offence: 'perimeter', defence: 'press' } }], { ...level, quarter: 3 })?.text).toMatch(/Perimeter, Press/);
    expect(told([{ kind: 'quarter-end', side: 'home', quarter: 5 }], { ...level, quarter: 5 })?.key).toBe('overtime:again');
    expect(told([{ kind: 'end', side: 'home', quarter: 5 }], { ...level, home: 24, quarter: 5, finished: true })?.key).toBe('end:overtime');
    // A kind it has never heard of is passed over.
    expect(told([{ kind: 'mascot', side: 'home' }])).toBeNull();
    expect(told([{ kind: 'timeout', side: 'home' }])?.key).toBe('timeout');
    for (const p of played) {
      const extra = p.end.clock.quarter - HOOPS.match.quarters;
      const said = p.calls.filter((c) => c.key.startsWith('overtime')).map((c) => c.key);
      if (extra <= 0) expect(said).toEqual([]);
    }
  });
});

describe('a whole match', () => {
  it('that goes to overtime is told so: coming, begun and over', () => {
    let found = played.find((p) => p.end.clock.quarter > HOOPS.match.quarters);
    for (let seed = SEEDS + 1; !found && seed <= 300; seed++) {
      const p = play(seed);
      if (p.end.clock.quarter > HOOPS.match.quarters) found = p;
    }
    if (!found) throw new Error('No overtime in 300 matches');
    const keys = found.calls.map((c) => c.key);
    expect(keys).toEqual(expect.arrayContaining(['overtime:coming', 'overtime:start']));
    expect(keys[keys.length - 1]).toMatch(/^end:(overtime|buzzer)$/);
  }, 120_000);

  it('does not chatter about the screens', () => {
    const count = (of: (p: Played) => number): number => played.reduce((a, p) => a + of(p), 0) / SEEDS;
    expect(count((p) => p.events.filter((e) => e.kind === 'screen').length)).toBeGreaterThan(8);
    for (const p of played) expect(p.calls.filter((c) => c.key.startsWith('screen')).length).toBeLessThanOrEqual(6);
    // Nor is it silent on them, or on the post.
    expect(count((p) => p.calls.filter((c) => c.key.startsWith('screen')).length)).toBeGreaterThan(0.5);
    expect(count((p) => p.calls.filter((c) => c.key.startsWith('post')).length)).toBeGreaterThan(0.5);
  });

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

  it('says the lead has changed hands only when it has', () => {
    for (const { calls, events } of played) {
      const score = { home: 0, away: 0 };
      let last: 'home' | 'away' | null = null;
      const kept = new Map<number, boolean>();
      for (const e of events) {
        if (e.kind !== 'make') continue;
        score[e.side] += e.points!;
        const ahead = score.home === score.away ? null : score.home > score.away ? 'home' : 'away';
        kept.set(e.tick, ahead === last);
        if (ahead) last = ahead;
      }
      for (const c of calls) {
        if (c.key === 'make:lead') expect(kept.get(c.of), c.text).toBe(false);
        if (c.key === 'make:lead-again') expect(kept.get(c.of), c.text).toBe(true);
      }
    }
  });

  it('does not talk of the pass or the drive once the shot is up', () => {
    for (const { calls, events } of played) {
      const shots = events.filter((e) => e.kind === 'shot').map((e) => e.tick);
      for (const c of calls) if (/^(pass|drive|screen|hold|inbound|possession)\b/.test(c.key)) expect(shots.some((t) => t > c.of && t <= c.tick), c.text).toBe(false);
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
  it('leaves the rest of the court window to what is laid above it', () => {
    const l = hoopsLayout({ w: 390, h: 844 });
    const above = aboveTicker(l);
    expect(above.court).toEqual({ ...l.court, h: l.court.h - TICKER_H });
    expect({ ...above, court: null }).toEqual({ ...l, court: null });
  });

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
