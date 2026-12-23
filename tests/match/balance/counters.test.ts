// The two-seed cell's results were recorded on the 100m field.
import '../../helpers/stagedReplay';
import '../../helpers/onField100';
import { BEFORE_RUNNING_LINES } from '../../helpers/runningLines';
import { describe, expect, it } from 'vitest';
import { POSITIONS } from '../../../src/data/player';
import { checkPlan, POSITION_GROUPS, type Plan, type SideSpec } from '../../../src/match/balance/plan';
import { cellsOf } from '../../../src/match/balance/sweep';
import { countEvents, measureCell, SIDE_COUNTS, sideSheet, squadSide } from '../../../src/match/balance/measure';
import { reportMarkdown } from '../../../src/match/balance/report';

const even = { name: 'balanced v slide', home: { rating: 60 }, away: { rating: 60 }, track: 'home' as const };
const plan = (home: SideSpec): Plan => ({ name: 'counters', seeds: 2, scenarios: [{ ...even, home }] });

describe('position stat overrides', () => {
  const overrides: SideSpec = {
    stats: { speed: 55, strength: 56 },
    positionStats: { backs: { speed: 80 }, halves: { handling: 85 }, pack: { strength: 80 }, prop: { strength: 90 } },
  };
  it('applies groups and exact positions after flat stats to starters and bench on every sheet kind', () => {
    const builders = [
      (spec: SideSpec) => sideSheet('H', spec),
      (spec: SideSpec) => sideSheet('H', { ...spec, club: 'rival-wolves' }),
      (spec: SideSpec) => squadSide('H', { ...spec, squad: 'player' }, 1).sheet,
      (spec: SideSpec) => squadSide('H', { ...spec, squad: 'rival' }, 1).sheet,
    ];
    for (const build of builders) {
      const sheet = build(overrides);
      const baseline = build({ stats: overrides.stats! });
      const before = [...baseline.roster!, ...baseline.bench!];
      expect(sheet.bench).toHaveLength(4);
      for (const [i, r] of [...sheet.roster!, ...sheet.bench!].entries()) {
        expect(r.stats!.speed).toBe((POSITION_GROUPS.backs as readonly string[]).includes(r.position) ? 80 : before[i]!.stats!.speed);
        expect(r.stats!.strength).toBe(r.position === 'prop' ? 90 : (POSITION_GROUPS.pack as readonly string[]).includes(r.position) ? 80 : before[i]!.stats!.strength);
        expect(r.stats!.handling).toBe((POSITION_GROUPS.halves as readonly string[]).includes(r.position) ? 85 : before[i]!.stats!.handling);
      }
    }
  });
  it('preserves legacy flat-only stats behavior when no positionStats are given', () => {
    expect(sideSheet('H', { stats: { speed: 55 } }).roster![0]!.stats!.speed).toBe(55);
    expect(sideSheet('H', { club: 'rival-wolves', stats: { speed: 55 } })).toEqual(sideSheet('H', { club: 'rival-wolves' }));
    for (const squad of ['player', 'rival'] as const) {
      expect(squadSide('H', { squad, stats: { speed: 55 } }, 1)).toEqual(squadSide('H', { squad }, 1));
    }
  });
  it('validates every position and rejects bad positions, stats and values', () => {
    expect(checkPlan(plan({ positionStats: Object.fromEntries(POSITIONS.map((p) => [p, { handling: 75 }])) }))).toEqual([]);
    for (const positionStats of [{ wing: { speed: 80 } }, { backs: { skill: 80 } }, { pack: { strength: 101 } },
      { halves: { handling: Number.NaN } }, { backs: { speed: '80' } }, { pack: null }, []]) {
      expect(checkPlan(plan({ positionStats: positionStats as never })).length).toBeGreaterThan(0);
    }
    expect(checkPlan({ ...plan({}), report: 'unknown' as never })).toContain('report must be matrix');
  });
});

describe('tracked counter measurements', () => {
  it('separates scrum causes and outcomes from penalties waived', () => {
    const events = [
      { tick: 1, kind: 'scrum', detail: 'knock-on', side: 'home' as const, text: '' },
      { tick: 80, kind: 'scrum-win', detail: 'steal', side: 'away' as const, text: '' },
      { tick: 200, kind: 'scrum', detail: 'forward-pass', side: 'away' as const, text: '' },
      { tick: 290, kind: 'scrum-win', detail: 'retained', side: 'away' as const, text: '' },
      ...['knock-on', 'tackle-zero', 'forward-pass', 'offside'].map(detail =>
        ({ tick: 310, kind: 'advantage-over', detail, side: 'away' as const, text: '' })),
    ];
    expect(countEvents(events)).toMatchObject({ scrumsKnockOn: 1, scrumsForwardPass: 1, scrumRetains: 1, scrumSteals: 1, penaltiesWaived: 1 });
    expect(countEvents(events, 'home')).toMatchObject({ scrumsKnockOn: 1, scrumsForwardPass: 0, scrumSteals: 0 });
  });

  it('counts a line break or try by the man who just sold the dummy', () => {
    const events = [
      { tick: 10, kind: 'dummy-pass', side: 'home' as const, slot: 4, detail: 'bite', text: '' },
      { tick: 19, kind: 'line-break', side: 'home' as const, slot: 4, text: '' },
      { tick: 40, kind: 'try', side: 'home' as const, slot: 4, text: '' },
      { tick: 50, kind: 'dummy-pass', side: 'away' as const, slot: 1, detail: 'square', text: '' },
      { tick: 100, kind: 'line-break', side: 'away' as const, slot: 1, text: '' },
      { tick: 110, kind: 'try', side: 'home' as const, slot: 4, text: '' },
    ];
    expect(countEvents(events)).toMatchObject({ dummyPasses: 2, dummyBites: 1, dummyBreaks: 1, dummyTries: 1 });
    expect(countEvents(events, 'home')).toMatchObject({ dummyPasses: 1, dummyBreaks: 1, dummyTries: 1 });
    expect(countEvents(events, 'away')).toMatchObject({ dummyPasses: 1, dummyBites: 0, dummyBreaks: 0, dummyTries: 0 });
  });

  it('keeps opposing kick and try context when attributing kick counts to one side', () => {
    const events = [
      { tick: 1, kind: 'kick', side: 'home' as const, detail: 'bomb', text: '' },
      { tick: 2, kind: 'kick', side: 'away' as const, detail: 'long', text: '' },
      { tick: 3, kind: 'regather', side: 'home' as const, text: '' },
      { tick: 4, kind: 'kick', side: 'home' as const, detail: 'grubber', text: '' },
      { tick: 5, kind: 'try', side: 'away' as const, text: '' },
      { tick: 6, kind: 'try', side: 'home' as const, text: '' },
    ];
    expect(countEvents(events, 'home')).toMatchObject({ bombs: 1, bombsWon: 0, grubbers: 1, grubberTries: 0 });
    expect(countEvents(events, 'away')).toMatchObject({ bombs: 0, bombsWon: 0, grubbers: 0, grubberTries: 0 });
  });

  const cell = { variant: { name: 'baseline' }, scenario: { ...even, home: { rating: 60, tactics: { attack: 'expansive' as const } } } };
  it('pools both orientations per side while preserving legacy counts, including when tracking away', () => {
    const written = measureCell(cell, 2, 2);
    const swapped = measureCell({ ...cell, scenario: { ...cell.scenario, home: cell.scenario.away, away: cell.scenario.home, track: 'away' } }, 2, 2);
    const both = measureCell({ ...cell, scenario: { ...cell.scenario, bothWays: true } }, 2, 2);
    expect(both.counts).toEqual(written.counts);
    expect(both.trackedSeeds).toBe(4);
    for (const k of SIDE_COUNTS) {
      expect(both.trackedCounts![k].mean).toBeCloseTo((written.trackedCounts![k].mean + swapped.trackedCounts![k].mean) / 2);
      expect(both.opponentCounts![k].mean).toBeCloseTo((written.opponentCounts![k].mean + swapped.opponentCounts![k].mean) / 2);
      const pooledKey = k === 'pointsFor' || k === 'pointsAgainst' ? 'points' : k;
      expect(both.trackedCounts![k].mean + both.opponentCounts![k].mean).toBeCloseTo((written.counts[pooledKey].mean + swapped.counts[pooledKey].mean) / 2);
    }
    expect(both.trackedCounts!.pointsFor).toEqual(both.opponentCounts!.pointsAgainst);
  }, 30_000);
  it('calculates wins plus half draws and its sample SE on a two-seed cell', () => {
    // After the lead read (engine revision 8), seed 8 is a tracked loss and seed 9 a win.
    // Before it, seed 8 was a draw (#722). The five-eighth option draws both, so the
    // loss/win pair is seeds 11 and 12. Seed 3 supplies a neutral one-minute draw
    // (seed 2 before #649). This two-sample fixture checks aggregation mechanics, not match balance.
    // Keep the known outcomes for the arithmetic check when the new dummy, or BIFF (#329), changes those matches.
    const tiny = { ...cell, variant: { ...cell.variant, tuning: { ...BEFORE_RUNNING_LINES, 'lapse.on': 0, 'scrum.on': 0, 'live.dummyChance': 0, 'scuffle.on': 0 } } };
    const first = measureCell(tiny, 1, 4, 11);
    const second = measureCell(tiny, 1, 4, 12);
    const both = measureCell(tiny, 2, 4, 11);
    const xs = [first, second].map((r) => r.trackedWin! + r.trackedDraw! / 2);
    expect(xs).toEqual([0, 1]);
    expect(measureCell({ ...tiny, scenario: even }, 1, 1, 3).pointsShare).toEqual({ mean: 0.5, se: 0 });
    expect(new Set(xs).size).toBe(2);
    const mean = (xs[0]! + xs[1]!) / 2;
    expect(both.pointsShare!.mean).toBe(mean);
    expect(both.pointsShare!.se).toBeCloseTo(Math.sqrt(xs.reduce((sum, x) => sum + (x - mean) ** 2, 0) / 2));
    expect(first.pointsShare!.se).toBe(0);
  }, 30_000);
  it('opts into matrix and per-side tables, leaving the legacy report unchanged', () => {
    // Seed 3 is a one-minute draw on revision 33. Keep that draw for the matrix formatting check.
    const result = measureCell(cellsOf({ ...plan({}), base: BEFORE_RUNNING_LINES })[0]!, 1, 1, 3);
    const input = { plan: plan({}), meta: {}, results: [result] };
    const legacy = reportMarkdown(input);
    const { pointsShare: _share, trackedCounts: _tracked, opponentCounts: _opponent, ...old } = result;
    expect(reportMarkdown({ ...input, results: [old] })).toBe(legacy);
    const matrix = reportMarkdown({ ...input, plan: { ...input.plan, report: 'matrix' } });
    expect(matrix).toContain('| Attack | Slide | Rush | Compressed |');
    expect(matrix).toContain('| Balanced | 50.0% ± 0.0% | — | — |');
    expect(matrix).toContain('| balanced v slide | tracked |');
    expect(matrix).toContain('| balanced v slide | opponent |');
    expect(matrix).toContain('pointsFor | pointsAgainst');
    expect(matrix).toContain('| balanced v slide | 1 | 50.0% ± 0.0% |');
    expect(legacy).not.toContain('Attack × defence');
  });
});
