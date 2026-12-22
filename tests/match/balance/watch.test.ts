import { describe, expect, it } from 'vitest';
import type { Side, SimEvent } from '../../../src/match/core/snapshot';
import { FIELD_LENGTH } from '../../../src/match/core/field';
import { MATCH_MINUTES, measureCell, type CellResult } from '../../../src/match/balance/measure';
import { reportMarkdown, sharesOf } from '../../../src/match/balance/report';
import { FirstReceivers, PlayWatch, ScoreLine, Territory, type TickView } from '../../../src/match/balance/watch';
import { KickReturns } from '../../../src/match/balance/kickReturns';

const ev = (tick: number, kind: string, side?: Side, detail?: string): SimEvent => ({ tick, kind, text: '', ...(side ? { side } : {}), ...(detail ? { detail } : {}) });

describe('score line', () => {
  const END = 14 * 60;
  it('counts a lead change only when the lead passes to the other side', () => {
    const s = new ScoreLine(END);
    s.note(60, 'home', 4); // first score: not a change
    s.note(120, 'home', 2);
    s.note(180, 'away', 4); // 6-4, still home's
    s.note(200, 'away', 4); // 6-8: away takes it
    s.note(300, 'home', 2); // level
    s.note(310, 'away', 1); // away ahead again after being level: not a change
    s.note(400, 'home', 4); // home takes it back
    expect(s.leadChanges).toBe(2);
  });
  it('reads the margin a minute out and what the last minute decided', () => {
    const level = new ScoreLine(END);
    level.note(100, 'home', 4);
    level.note(200, 'away', 4);
    level.note(END - 30, 'home', 4); // the winner scores inside the last minute
    expect(level.result()).toMatchObject({ closeLate: 1, decidedLate: 1, comeback: 0 });
    const settled = new ScoreLine(END);
    settled.note(100, 'home', 12);
    settled.note(END - 90, 'away', 4);
    settled.note(END - 10, 'away', 2); // a late try that does not change the winner
    expect(settled.result()).toMatchObject({ closeLate: 0, decidedLate: 0 });
  });
  it('counts a siren conversion as the last minute, and a draw as decided by nobody', () => {
    const s = new ScoreLine(END);
    s.note(100, 'home', 4);
    s.note(END + 5, 'home', 2);
    expect(s.result().decidedLate).toBe(0); // home was already ahead a minute out
    const d = new ScoreLine(END);
    d.note(100, 'home', 4);
    d.note(END - 20, 'away', 4);
    expect(d.result()).toMatchObject({ decidedLate: 0, comeback: 0, closeLate: 1 });
  });
  it("takes the winner's biggest deficit, over the whole match", () => {
    const s = new ScoreLine(END);
    s.note(60, 'away', 4);
    s.note(120, 'away', 4);
    s.note(130, 'away', 2); // home 0-10
    s.note(300, 'home', 4);
    s.note(310, 'home', 4);
    s.note(500, 'home', 4); // 12-10
    expect(s.result().comeback).toBe(10);
    // A winner who never trailed overcame nothing; the loser's deficit does not count.
    const w = new ScoreLine(END);
    w.note(60, 'home', 4);
    w.note(100, 'home', 4);
    expect(w.result().comeback).toBe(0);
  });
  it('a match with no scoring is close, level and undecided', () => {
    expect(new ScoreLine(END).result()).toEqual({ leadChanges: 0, closeLate: 1, decidedLate: 0, comeback: 0 });
  });
});

/** A sim view for the watcher: x is where the ball is read, `phase` and friends are what the tick left. */
const view = (o: Partial<TickView> & { xs?: number } = {}): TickView => ({ phase: 'play', lastPlay: false, attacking: 'home', holder: -1, x: () => o.xs ?? 50, ...o });

describe('try origins', () => {
  const origin = (run: (w: PlayWatch) => void): Record<string, number> => {
    const w = new PlayWatch();
    run(w);
    return Object.fromEntries(Object.entries(w.origins).filter(([, n]) => n > 0));
  };
  const tryAt = (w: PlayWatch, tick: number, side: Side, x: number): void => w.tick([ev(tick, 'try', side)], view({ xs: x }));

  // E is the try line at the far end: distances are measured from the actual field's ends.
  const E = FIELD_LENGTH;
  it('a try from nothing in particular is other', () => {
    expect(origin((w) => tryAt(w, 10, 'home', E))).toEqual({ other: 1 });
  });
  it('a try off the side own bomb, grubber, chip or cross-field within 12 s is a kick try; a long kick is not', () => {
    for (const detail of ['bomb', 'grubber', 'chip', 'cross-field']) {
      expect(origin((w) => { w.tick([ev(10, 'kick', 'home', detail)], view()); tryAt(w, 10 + 240, 'home', E); })).toEqual({ kick: 1 });
    }
    expect(origin((w) => { w.tick([ev(10, 'kick', 'home', 'long')], view()); tryAt(w, 40, 'home', E); })).toEqual({ other: 1 });
    expect(origin((w) => { w.tick([ev(10, 'kick', 'home', 'bomb')], view()); tryAt(w, 10 + 241, 'home', E); })).toEqual({ other: 1 });
  });
  it("the kicker's own regather keeps the link; the other side's, a tackle or a loss of the ball ends it", () => {
    const kick = ev(10, 'kick', 'home', 'grubber');
    expect(origin((w) => { w.tick([kick], view()); w.tick([ev(40, 'set-start', 'home', 'scramble')], view()); tryAt(w, 60, 'home', E); })).toEqual({ kick: 1 });
    expect(origin((w) => { w.tick([kick], view()); w.tick([ev(40, 'set-start', 'away')], view()); tryAt(w, 60, 'home', E); })).toEqual({ other: 1 });
    expect(origin((w) => { w.tick([kick], view()); w.tick([ev(40, 'tackle', 'away')], view({ xs: E - 20 })); tryAt(w, 60, 'home', E); })).toEqual({ other: 1 });
    expect(origin((w) => { w.tick([kick], view()); w.tick([ev(40, 'error', 'home')], view()); tryAt(w, 60, 'home', E); })).toEqual({ other: 1 });
    // The defender spilling the bomb leaves it a kick try for the chasers.
    expect(origin((w) => { w.tick([ev(10, 'kick', 'home', 'bomb')], view()); w.tick([ev(30, 'drop', 'away')], view()); tryAt(w, 50, 'home', E); })).toEqual({ kick: 1 });
  });
  it('a try the coach\'s set play ran is a set-play try until the play has had its time', () => {
    expect(origin((w) => { w.tick([ev(10, 'set-play', 'home', 'inside-ball')], view()); tryAt(w, 40, 'home', E); })).toEqual({ setPlay: 1 });
    expect(origin((w) => { w.tick([ev(10, 'set-play', 'home', 'inside-ball')], view()); tryAt(w, 71, 'home', E); })).toEqual({ other: 1 });
    expect(origin((w) => { w.tick([ev(10, 'set-play', 'home', 'inside-ball')], view()); w.tick([ev(20, 'play-breaks-down', 'home')], view()); tryAt(w, 30, 'home', E); })).toEqual({ other: 1 });
    expect(origin((w) => { w.tick([ev(10, 'set-play', 'home', 'inside-ball')], view()); w.tick([ev(20, 'tackle', 'away')], view({ xs: E - 30 })); tryAt(w, 40, 'home', E); })).toEqual({ other: 1 });
  });
  it('an offload in the same play makes it an offload try, but not across a tackle', () => {
    expect(origin((w) => { w.tick([ev(10, 'offload', 'home')], view()); tryAt(w, 40, 'home', E); })).toEqual({ offload: 1 });
    expect(origin((w) => { w.tick([ev(10, 'offload', 'home')], view()); w.tick([ev(20, 'tackle', 'away')], view({ xs: E - 3 })); tryAt(w, 40, 'home', E); })).toEqual({ drive: 1 });
  });
  it('a line break counts when the scorer got 20 m or more from it, either way up the pitch', () => {
    expect(origin((w) => { w.tick([ev(10, 'line-break', 'home')], view({ xs: E - 40 })); tryAt(w, 40, 'home', E); })).toEqual({ break: 1 });
    expect(origin((w) => { w.tick([ev(10, 'line-break', 'home')], view({ xs: E - 19 })); tryAt(w, 40, 'home', E); })).toEqual({ other: 1 });
    expect(origin((w) => { w.tick([ev(10, 'line-break', 'away')], view({ xs: 40 })); tryAt(w, 40, 'away', 0); })).toEqual({ break: 1 });
    expect(origin((w) => { w.tick([ev(10, 'line-break', 'home')], view({ xs: E - 20 })); tryAt(w, 40, 'home', E); })).toEqual({ break: 1 });
    // A break by the other side is no help.
    expect(origin((w) => { w.tick([ev(10, 'line-break', 'away')], view({ xs: 20 })); tryAt(w, 40, 'home', E); })).toEqual({ other: 1 });
  });
  it('a try off a play-the-ball within 5 m is a drive, from the side that was tackled', () => {
    const tackled = (w: PlayWatch, by: Side, x: number): void => w.tick([ev(10, 'tackle', by)], view({ xs: x }));
    expect(origin((w) => { tackled(w, 'away', E - 4); tryAt(w, 60, 'home', E); })).toEqual({ drive: 1 });
    expect(origin((w) => { tackled(w, 'away', E - 5); tryAt(w, 60, 'home', E); })).toEqual({ drive: 1 });
    expect(origin((w) => { tackled(w, 'away', E - 6); tryAt(w, 60, 'home', E); })).toEqual({ other: 1 });
    expect(origin((w) => { tackled(w, 'home', E - 2); tryAt(w, 60, 'away', 0); })).toEqual({ other: 1 }); // away had been the tackler's side, not the carrier
    expect(origin((w) => { tackled(w, 'home', 4); tryAt(w, 60, 'away', 0); })).toEqual({ drive: 1 });
    expect(origin((w) => { tackled(w, 'away', E - 2); w.tick([ev(30, 'penalty', 'away')], view()); tryAt(w, 60, 'home', E); })).toEqual({ other: 1 });
  });
  it('measures a drive from the far try line on every field length, not from 100 m', () => {
    // On 80m (or the 60m default) a play-the-ball 3 m out at the far end (x 77, or 57) is a drive; it was 'other' when the end was taken as 100.
    if (FIELD_LENGTH !== 100) {
      expect(origin((w) => { w.tick([ev(10, 'tackle', 'away')], view({ xs: FIELD_LENGTH - 3 })); tryAt(w, 60, 'home', FIELD_LENGTH + 1); })).toEqual({ drive: 1 });
    }
  });
  it('takes the first rule that fits: kick, set play, offload, break, drive', () => {
    expect(origin((w) => {
      w.tick([ev(1, 'tackle', 'away')], view({ xs: E - 3 }));
      w.tick([ev(2, 'set-play', 'home')], view());
      w.tick([ev(3, 'line-break', 'home')], view({ xs: 50 }));
      w.tick([ev(4, 'offload', 'home')], view());
      tryAt(w, 5, 'home', E);
    })).toEqual({ setPlay: 1 });
    expect(origin((w) => {
      w.tick([ev(1, 'tackle', 'away')], view({ xs: E - 3 }));
      w.tick([ev(3, 'line-break', 'home')], view({ xs: 50 }));
      w.tick([ev(4, 'offload', 'home')], view());
      tryAt(w, 5, 'home', E);
    })).toEqual({ offload: 1 });
  });
  it('each try is counted once and clears the play', () => {
    const w = new PlayWatch();
    w.tick([ev(1, 'offload', 'home'), ev(2, 'try', 'home')], view({ xs: E }));
    w.tick([ev(900, 'try', 'home')], view({ xs: E }));
    expect(w.origins).toMatchObject({ offload: 1, other: 1 });
  });
});

describe('last tackles', () => {
  it.each([
    ['long', 'lastLong'], ['grubber', 'lastGrubber'], ['bomb', 'lastBomb'],
    ['cross-field', 'lastCross'], ['chip', 'lastChip'],
  ])('counts %s at launch only on the last play', (detail, key) => {
    const w = new PlayWatch();
    w.tick([ev(1, 'kick', 'home', detail)], view({ phase: 'play', lastPlay: false }));
    w.tick([], view({ phase: 'ruck' }));
    w.tick([], view({ phase: 'play', lastPlay: true, holder: 5 }));
    w.tick([ev(4, 'kick', 'home', detail)], view({ phase: 'play', attacking: 'away', lastPlay: false }));
    expect(w.lastKicks).toMatchObject({ [key]: 1 });
    expect(w.lastTackles.kick).toBe(1);
  });
  /** Run ticks as the sim would show them: the phase, the man holding the ball, and the events. */
  const play = (steps: { phase?: string; lastPlay?: boolean; holder?: number; es?: SimEvent[] }[]): Record<string, number> => {
    const w = new PlayWatch();
    for (const s of steps) w.tick(s.es ?? [], view({ phase: s.phase ?? 'play', lastPlay: s.lastPlay ?? true, holder: s.holder ?? -1 }));
    w.finish();
    return w.lastTackles;
  };
  it('a kick on the last is a kick, even one the kicker is still running onto', () => {
    expect(play([{ phase: 'ruck' }, { holder: -1 }, { holder: 5 }, { holder: -1, lastPlay: false, es: [ev(9, 'kick', 'home', 'bomb')] }])).toEqual({ kick: 1, run: 0, pass: 0 });
    expect(play([{ phase: 'ruck' }, { holder: 5 }, { holder: -1, lastPlay: false, es: [ev(9, 'drop-goal', 'home')] }])).toEqual({ kick: 1, run: 0, pass: 0 });
  });
  it('a ball one man carries to the tackle is a run, including a dart; a ball that changes hands is a pass', () => {
    expect(play([{ phase: 'ruck' }, { holder: 5 }, { holder: 5 }, { phase: 'tackle' }])).toEqual({ kick: 0, run: 1, pass: 0 });
    expect(play([{ phase: 'ruck' }, { holder: 5 }, { holder: -1 }, { holder: 7 }, { phase: 'tackle', holder: 7 }])).toEqual({ kick: 0, run: 0, pass: 1 });
  });
  it('counts one window per play: only a play that starts on the last tackle, once', () => {
    const w = new PlayWatch();
    // Not a last tackle.
    w.tick([], view({ phase: 'ruck' }));
    w.tick([], view({ phase: 'play', lastPlay: false, holder: 3 }));
    w.tick([], view({ phase: 'tackle', lastPlay: false }));
    // A last-tackle play, and the tackle, the ruck and handover that follow.
    w.tick([], view({ phase: 'ruck', lastPlay: false }));
    w.tick([], view({ phase: 'play', lastPlay: true, holder: 3 }));
    w.tick([], view({ phase: 'tackle', lastPlay: true }));
    w.tick([], view({ phase: 'ruck', lastPlay: true }));
    w.tick([], view({ phase: 'ruck', lastPlay: false, attacking: 'away' }));
    w.tick([], view({ phase: 'play', lastPlay: false, attacking: 'away', holder: 9 }));
    w.finish();
    expect(w.lastTackles).toEqual({ kick: 0, run: 1, pass: 0 });
  });
  it('ignores the other side\'s kick while the window is open', () => {
    expect(play([{ phase: 'ruck' }, { holder: 5 }, { holder: 5, es: [ev(9, 'kick', 'away', 'bomb')] }, { phase: 'tackle' }])).toEqual({ kick: 0, run: 1, pass: 0 });
  });
});

describe('shares', () => {
  const st = (mean: number) => ({ mean, se: 0 });
  it('shares a set of counts in percent, with the binomial error over the events', () => {
    const { shares, perMatch } = sharesOf({ a: st(3), b: st(1) }, ['a', 'b'], 100, MATCH_MINUTES);
    expect(perMatch).toBe(4);
    expect(shares.a.mean).toBeCloseTo(75);
    expect(shares.b.mean).toBeCloseTo(25);
    // 400 events: sqrt(.75 * .25 / 400) = 2.17 points.
    expect(shares.a.se).toBeCloseTo(100 * Math.sqrt((0.75 * 0.25) / 400), 6);
    expect(sharesOf({ a: st(0), b: st(0) }, ['a', 'b'], 10, 14).shares.a).toEqual({ mean: 0, se: 0 });
  });
});

describe('measuring a cell', () => {
  const cell = { variant: { name: 'baseline' }, scenario: { name: 'even', home: { rating: 60 }, away: { rating: 60 } } };
  const sum = (o: Record<string, { mean: number }>): number => Object.values(o).reduce((a, v) => a + v.mean, 0);
  it('every try has one origin and every flow reading is in range', () => {
    const r = measureCell(cell, 3, 6, 5);
    const w = r.watch!;
    expect(sum(w.origins)).toBeCloseTo(r.counts.tries.mean);
    expect(sum(w.lastTackles)).toBeGreaterThan(0);
    expect(w.flow.closeLate.mean).toBeGreaterThanOrEqual(0);
    expect(w.flow.closeLate.mean).toBeLessThanOrEqual(1);
    expect(w.flow.decidedLate.mean).toBeLessThanOrEqual(w.flow.closeLate.mean + 1);
    expect(w.flow.comeback.mean).toBeGreaterThanOrEqual(0);
  }, 30_000);
  it('lead changes scale with a stretch like the other counts, and shares do not', () => {
    const r = measureCell(cell, 2, 2, 5);
    const again = measureCell(cell, 2, 2, 5);
    expect(again.watch).toEqual(r.watch); // deterministic
    // A two-minute stretch scales to the configured whole match; averaging two seeds halves that step.
    const steps = r.watch!.flow.leadChanges.mean / (MATCH_MINUTES / 4);
    expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-9);
    expect(r.watch!.flow.closeLate.mean).toBeLessThanOrEqual(1);
  });
  it('adds nothing to the existing measurements: the same cell with the watch stripped equals itself', () => {
    const r = measureCell(cell, 2, 3, 9);
    const { watch: _w, ms: _m, ...rest } = r;
    const { watch: _w2, ms: _m2, ...rest2 } = measureCell(cell, 2, 3, 9);
    expect(rest2).toEqual(rest);
    expect(Object.keys(r).slice(-2)).toEqual(['ms', 'watch']);
  });
});

/** Read a row by table heading and column name so other report tables can use the same variant. */
function tableRow(md: string, firstColumn: string, rowStart: string): Record<string, string> | undefined {
  const table = md.split('\n\n').find(block => block.startsWith(`| Variant | ${firstColumn} |`));
  const [header, ...lines] = table?.split('\n') ?? [];
  const row = lines.find(line => line.startsWith(rowStart));
  if (!header || !row) return undefined;
  const cells = (line: string) => line.slice(1, -1).split('|').map(cell => cell.trim());
  const values = cells(row);
  return Object.fromEntries(cells(header).map((column, i) => [column, values[i]!]));
}

describe('the report', () => {
  const stat = (mean: number) => ({ mean, se: 0.1 });
  const current = measureCell({ variant: { name: 'baseline' }, scenario: { name: 'even', home: { rating: 60 }, away: { rating: 60 } } }, 2, 1, 1);
  const { goalLine: _goalLine, ...beforeStands } = current;
  const { watch: fresh, ...before } = beforeStands;
  const { taps: _taps, ...beforeTaps } = fresh!;
  const plan = { name: 't', seeds: 2, minutes: 1 };
  const meta = { commit: 'x' };
  const report = (...results: CellResult[]) => reportMarkdown({ plan, meta, results });

  it('writes the watchability table after the existing one', () => {
    const md = report(current);
    expect(md).toContain('| Variant | Lead changes | Within 6, 1 min out % | Decided last min % |');
    expect(md.indexOf('Legs end H/A')).toBeLessThan(md.indexOf('Lead changes'));
    expect(md).toContain('Last tackle pass %');
  });
  it('reads results from before the measures as absent: no table, no zeros, no failure', () => {
    const noWatch = JSON.parse(JSON.stringify(before)) as CellResult;
    const md = report(noWatch);
    expect(md).not.toContain('Lead changes');
    // The existing table is the same with or without the new measures.
    expect(report(current).startsWith(md.slice(0, md.indexOf('_1 cells')))).toBe(true);
  });
  it('shows a dash for a row that lacks them and compares only rows that have them', () => {
    const md = report(current, { ...before, variant: 'other' });
    const { Variant, ...watchCells } = tableRow(md, 'Lead changes', '| other |')!;
    expect(Variant).toBe('other');
    expect(Object.values(watchCells)).toEqual(Array(Object.keys(watchCells).length).fill('—'));
    const again = report(current, { ...current, variant: 'again', watch: { ...fresh!, flow: { ...fresh!.flow, leadChanges: stat(fresh!.flow.leadChanges.mean + 3) } } });
    expect(tableRow(again, 'Lead changes', '| again |')?.['Lead changes']).toMatch(/^[\d.]+ \(\+3\.0/);
  });
  it('shows dashes for first-receiver and territory columns in results before #649', () => {
    expect(report(current)).toContain('| Last tackle pass % | 1st receiver same man % | 1st receiver slots |');
    const { receivers: _receivers, territory: _territory, ...older } = beforeTaps;
    const row = tableRow(report({ ...before, watch: older }), 'Lead changes', '| baseline |');
    expect(row).toMatchObject({ '1st receiver same man %': '—', '1st receiver slots': '—', '2nd-last kicks': '—', 'Set start m to go': '—' });
  });
  it('shows dashes for second-last kicks and set starts in results before #650', () => {
    expect(report(current)).toContain('| 1st receiver slots | 2nd-last kicks | Set start m to go |');
    const { territory: _territory, ...older } = beforeTaps;
    const row = tableRow(report({ ...before, watch: older }), 'Lead changes', '| baseline |');
    expect(row).toMatchObject({ '2nd-last kicks': '—', 'Set start m to go': '—' });
  });
  it('reports quick and ordinary taps from the same mark and skips older samples', () => {
    const withTaps = {
      ...current,
      watch: {
        ...fresh!,
        taps: {
          penalty: {
            quick: { taps: 2, completed: 1, metres: 14, breaks: 1 },
            ordinary: { taps: 3, completed: 2, metres: 12, breaks: 0 },
          },
          '20m': {
            quick: { taps: 0, completed: 0, metres: 0, breaks: 0 },
            ordinary: { taps: 1, completed: 1, metres: 9, breaks: 0 },
          },
        },
      },
    };
    const older = { ...before, variant: 'legacy', watch: beforeTaps };
    expect(report(older)).not.toContain('Tap mark');
    const md = report(withTaps, older);
    expect(tableRow(md, 'Tap mark', '| baseline | penalty |')).toMatchObject({
      'Quick / all': '2/5', 'Quick %': '40.0%', 'Quick first play m (n)': '14.0 (1)',
      'Ordinary first play m (n)': '6.0 (2)', 'Quick breaks': '1/1', 'Ordinary breaks': '0/2',
    });
    expect(tableRow(md, 'Tap mark', '| baseline | 20m |')).toMatchObject({
      'Quick / all': '0/1', 'Quick %': '0.0%', 'Quick first play m (n)': '—',
      'Ordinary first play m (n)': '9.0 (1)', 'Quick breaks': '—', 'Ordinary breaks': '0/1',
    });
    expect(tableRow(md, 'Lead changes', '| legacy |')?.['Lead changes']).toBeDefined();
    expect(tableRow(md, 'Tap mark', '| legacy |')).toBeUndefined();
  });
  it('compares the same fixture across two runs with separate last-tackle shares', () => {
    const md = reportMarkdown({
      plan: { name: 'realism', seeds: 2 }, meta: {}, results: [current], previous: [current],
    });
    expect(md).toContain('lastGrubber | lastChip | Kick % | Run % | Pass %');
    expect(md).toContain('| Before | 2 |');
    expect(md).toContain('| After | 2 |');
    expect(md).toContain('bombDuels | crossFieldDuels');
  });
  it('reports raw goal-line stands and leaves older results unmeasured', () => {
    const withStand = {
      ...current,
      goalLine: {
        minSets: 2, starts: 12, matches: 1, unfinished: 1,
        outcomes: { try: 1, strip: 0, error: 0, 'held-up': 1, turnover: 0, 'outside-20': 0, 'goal-attempt': 0, clock: 0 },
      },
    };
    const older = { ...beforeStands, variant: 'legacy' };
    expect(report(older)).not.toContain('Starts inside 20');
    const md = report(withStand, older);
    expect(tableRow(md, 'Starts inside 20', '| baseline |')).toMatchObject({
      'Starts inside 20': '12', 'Min sets': '2', Stands: '3', 'Matches with a stand': '1/2 (50.0%)',
      try: '1', strip: '0', 'held-up': '1', Unfinished: '1',
    });
    const { Variant, ...legacyCells } = tableRow(md, 'Starts inside 20', '| legacy |')!;
    expect(Variant).toBe('legacy');
    expect(Object.values(legacyCells)).toEqual(Array(13).fill('—'));
  });
});

describe('territory (#650)', () => {
  it('counts kicks on the second-last tackle only, and where a set starts after the ball changes hands', () => {
    const w = new Territory();
    let toGo = 70;
    const at = () => toGo;
    // A kick hands the ball over as it is struck (the set reads 0 on its tick): the tick before says which tackle it was.
    w.tick([], view({ attacking: 'home' }), 2, at);
    w.tick([ev(1, 'kick', 'home', 'long')], view({ attacking: 'home' }), 0, at); // struck on tackle 3: not counted
    w.tick([], view({ attacking: 'home', phase: 'ruck' }), 3, at); // same side's ruck: no set start
    toGo = 64;
    w.tick([ev(2, 'kick', 'home', 'grubber')], view({ attacking: 'away' }), 0, at); // struck on the second-last; the ball changes hands…
    w.tick([], view({ attacking: 'away', phase: 'ruck' }), 1, at); // …its first play-the-ball
    toGo = 30;
    w.tick([], view({ attacking: 'away', phase: 'ruck' }), 2, at); // later rucks: not again
    toGo = 80;
    w.tick([], view({ attacking: 'home', phase: 'ruck' }), 0, at);
    expect(w.result()).toEqual({ earlyKicks: 1, startM: 72 });
    expect(new Territory().result()).toEqual({ earlyKicks: 0, startM: 0 });
  });
});

describe('kick returns (#660)', () => {
  it('includes completed support offloads before the first tackle and measures towards the other end', () => {
    const w = new KickReturns();
    const at = (xs: number, holder = 9) => view({ attacking: 'away', xs, holder });
    const tick = (events: SimEvent[], position: TickView, directCatch = false) => w.tick(events, position, false, directCatch, () => -1);
    tick([ev(1, 'kick', 'home', 'long')], at(70, -1));
    tick([ev(2, 'set-start', 'away', 'caught')], at(80), true);
    tick([ev(3, 'offload', 'away')], at(75, -1));
    tick([], at(77, 10));
    tick([ev(4, 'tackle', 'home')], at(68, 10));
    tick([], at(64, 10));
    expect(w.result().long).toEqual({ count: 1, metres: 12 });
  });

  it('ends a return where the receiver last held the ball and excludes bounced takes and called kicks', () => {
    const w = new KickReturns();
    const at = (xs: number, holder = 9) => view({ attacking: 'away', xs, holder });
    w.tick([ev(1, 'kick', 'home', 'long')], at(70, -1), true, false, () => -1);
    w.tick([ev(2, 'set-start', 'away', 'caught')], at(80), false, true, () => -1);
    w.tick([ev(3, 'kick', 'home', 'long')], at(70, -1), false, false, () => -1);
    w.tick([ev(4, 'set-start', 'away', 'caught')], at(80), false, false, () => -1);
    w.tick([ev(5, 'kick', 'home', 'bomb')], at(70, -1), false, false, () => -1);
    w.tick([ev(6, 'set-start', 'away', 'caught')], at(80), false, true, () => -1);
    w.tick([], at(72), false, false, () => -1);
    w.tick([ev(7, 'intercept', 'home')], view({ xs: 60, holder: 1 }), false, false, () => 1);
    expect(w.result()).toEqual({ long: { count: 0, metres: 0 }, bomb: { count: 1, metres: 8 } });
  });
});

describe('first receivers (#649)', () => {
  // Home is 0..8, away 9..17; the hooker (slot 6) plays the ball at the ruck.
  const ruck = (w: FirstReceivers, tackle: number, then: number[], end = 'tackle'): void => {
    w.tick(view({ phase: 'ruck', holder: 6 }), tackle);
    w.tick(view({ phase: 'play', holder: -1 }), tackle); // the pass in the air
    for (const h of then) w.tick(view({ phase: 'play', holder: h }), tackle);
    w.tick(view({ phase: end, holder: -1 }), tackle);
  };
  it('counts the first man after the dummy-half, not a dart, a turnover or the men after him', () => {
    const w = new FirstReceivers();
    ruck(w, 1, [5, 4]); // to the halfback, who passes on: only the halfback counts
    ruck(w, 1, [6]); // a dart: nobody
    ruck(w, 1, [12]); // picked off: nobody
    ruck(w, 1, [5]);
    expect(w.result()).toEqual({ sameMan: 100, slots: 0.5 });
  });
  it('compares first receivers on the same tackle only, and reads nothing with no pair', () => {
    const w = new FirstReceivers();
    ruck(w, 1, [5]);
    ruck(w, 1, [7]);
    ruck(w, 2, [7]);
    expect(w.result()).toEqual({ sameMan: 0, slots: 1 });
    const v = new FirstReceivers();
    ruck(v, 1, [5]);
    ruck(v, 1, [5]);
    ruck(v, 1, [4]);
    // Pairs: 3·2 = 6, same 2·1 = 2.
    expect(v.result().sameMan).toBeCloseTo(100 / 3);
    expect(new FirstReceivers().result()).toEqual({ sameMan: 0, slots: 0 });
  });
});
