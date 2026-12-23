// tests/match/balance/balance.test.ts — the balance harness (balance/README.md):
// knobs by name with a clean way back, plans that fail fast on a typo, sweeps
// expanded in order, the report's bands and luck test, and a measured cell
// that is deterministic and actually feels its overrides.
// The match pins (score:events:hash) were recorded on the 100m field.
import '../../helpers/onField100';
import { revision33Odds } from '../../helpers/revision33';
import { describe, it, expect, onTestFinished } from 'vitest';
import { BEFORE_RUNNING_LINES, replayBeforeRunningLines } from '../../helpers/runningLines';
import enabledPlan from '../../../balance/plans/counters-enabled.json';
import { BASE, MOMENTUM, OPEN, contestOdds } from '../../../src/match/league/contest';
import { COUNTERS, fitEdge, slideCounter } from '../../../src/match/league/counters';
import { styleFit } from '../../../src/match/league/fit';
import { FATIGUE } from '../../../src/match/league/fatigue';
import { LIVE, LiveSim } from '../../../src/match/league/live';
import { PRESET_TABLES, attackPlan, defencePlan } from '../../../src/match/league/presets';
import { WRESTLE } from '../../../src/match/league/wrestle';
import { PLAYS } from '../../../src/match/league/plays';
import { applyTuning, checkTuning, listKnobs } from '../../../src/match/league/tuning';
import { checkPlan, type Plan } from '../../../src/match/balance/plan';
import { cellsOf, expandVariants } from '../../../src/match/balance/sweep';
import { measureCell, scenarioEdge, scenarioSides, sideSheet } from '../../../src/match/balance/measure';
import { DIFFICULTY } from '../../../src/config';
import { bandMark, reportMarkdown } from '../../../src/match/balance/report';
import { delta } from '../../../src/match/balance/stats';

const EVEN = { name: 'even', home: { rating: 60 }, away: { rating: 60 } };
const plan = (over: Partial<Plan> = {}): Plan => ({ name: 'p', seeds: 2, minutes: 2, scenarios: [EVEN], ...over });

async function liveFingerprint(sim: LiveSim) {
  const parts: string[] = [];
  while (!sim.finished && sim.tick < 100_000) {
    sim.step();
    for (const e of sim.tickEvents) parts.push(`${e.tick}:${e.kind}:${e.side ?? ''}:${e.detail ?? ''}`);
  }
  // No @types/node in the tsconfig, so the hasher comes in through a variable specifier.
  const spec = 'node:crypto';
  const { createHash } = await import(spec);
  const hash = createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 16);
  return { parts, pin: `${sim.points.home}-${sim.points.away}:${parts.length}:${hash}` };
}

describe('knobs by name', () => {
  it('enables strategy counters by default and leaves flat Balanced / Slide neutral (#465)', () => {
    for (const group of Object.values(COUNTERS)) expect(group.on).toBe(1);
    // The paired control restores the legacy preset; enabled must restore the actual live default.
    expect(enabledPlan.variants[0]!.tuning['presets.attack.kick-chase.base.pass'])
      .toBe(attackPlan('kick-chase', 'midfield').pass);
    const fit = styleFit(sideSheet('H', { rating: 60 }).roster!);
    for (const value of Object.values(fit)) expect(value).toBe(1);
    expect(fitEdge(fit.balanced) - fitEdge(fit.slide)).toBe(0);
    expect(slideCounter('balanced', 'slide', fit.balanced, fit.slide)).toBe(0);
  });
  it('lists every group and applies overrides with an exact way back', () => {
    const paths = listKnobs().map((k) => k.path);
    for (const p of ['live.carrySpeed', 'contest.broken', 'fatigue.runCost', 'fatigue.contactCost.carrier', 'wrestle.gripBase', 'wrestle.gang.1', 'traits.hitman', 'edge.hothead', 'presets.defence.rush.lineSpeed', 'presets.attackDefault.earlyKick', 'race.on', 'race.perPoint', 'race.cap', 'race.fendShare', 'race.wide', 'race.backsOnly', 'race.single', 'contest.stepSlope', 'counters.slide.expansiveSigned', 'counters.slide.expansiveByDefence', 'counters.compressed.expansiveRelative', 'plays.on', 'plays.failBase', 'plays.counterFail.against', 'plays.auto.cooldownSets', 'plays.aiPlays.hard']) {
      expect(paths).toContain(p);
    }
    const before = JSON.stringify(PRESET_TABLES);
    const restore = applyTuning({ 'wrestle.gripBase': 2, 'fatigue.contactCost.carrier': 0.5, 'contest.broken': 0.3, 'live.carrySpeed': 0.9, 'wrestle.gang.1': 3, 'presets.defence.rush.lineSpeed': 9, 'plays.failBase': 0.3, 'plays.on': 0, 'plays.auto.perHalf': 9 });
    expect(WRESTLE.gripBase).toBe(2);
    expect(FATIGUE.contactCost.carrier).toBe(0.5);
    expect(BASE.broken).toBe(0.3);
    expect(LIVE.carrySpeed).toBe(0.9);
    expect(WRESTLE.gang[1]).toBe(3);
    expect(defencePlan('rush').lineSpeed).toBe(9);
    expect([PLAYS.failBase, PLAYS.on, PLAYS.auto.perHalf]).toEqual([0.3, 0, 9]);
    restore();
    // Set plays (#326): the group comes back as it was.
    expect([PLAYS.failBase, PLAYS.on, PLAYS.auto.perHalf]).toEqual([0.12, 1, 4]);
    expect(WRESTLE.gripBase).toBe(1.3);
    expect(FATIGUE.contactCost.carrier).toBeCloseTo(0.006 * (9 / 7));
    expect(BASE.broken).toBe(0.12);
    expect(LIVE.carrySpeed).toBe(0.95);
    expect(WRESTLE.gang[1]).toBe(1.5);
    expect(JSON.stringify(PRESET_TABLES)).toBe(before);
  });
  it('can set an attack preset field the table leaves out, and removes it again', () => {
    const before = JSON.stringify(PRESET_TABLES);
    const restore = applyTuning({ 'presets.attack.balanced.base.pass': 0.1, 'presets.attack.grind.zones.redZone.width': 0.2, 'presets.attack.balanced.zones.midfield.kickBias.bomb': 2 });
    expect(attackPlan('balanced', 'own20').pass).toBe(-0.05); // the zone still wins where it sets it
    expect(attackPlan('balanced', 'ownHalf').pass).toBe(0.1);
    expect(attackPlan('grind', 'redZone').width).toBe(0.2);
    expect(attackPlan('balanced', 'midfield').kickBias.bomb).toBe(2);
    restore();
    expect(JSON.stringify(PRESET_TABLES)).toBe(before);
  });
  it('names the momentum at contact (#322): bust points per m/s, capped', () => {
    const bust = (speedDiff: number): number => contestOdds(0.5, { ...OPEN, speedDiff }).broken - contestOdds(0.5, OPEN).broken;
    expect(bust(2)).toBeCloseTo(Math.min(MOMENTUM.cap, 2 * MOMENTUM.perMs));
    const restore = applyTuning({ 'momentum.perMs': 0.05, 'momentum.cap': 0.08 });
    expect(bust(1)).toBeCloseTo(0.05);
    expect(bust(3)).toBeCloseTo(0.08);
    expect(bust(-3)).toBeCloseTo(-0.08);
    restore();
    expect(bust(2)).toBeCloseTo(Math.min(MOMENTUM.cap, 2 * MOMENTUM.perMs));
  });
  it('refuses typos and non-numbers before changing anything', () => {
    expect(checkTuning({ 'wrestle.gripBse': 1 })).toHaveLength(1);
    expect(checkTuning({ 'presets.attack.balanced.base.pasz': 1 })).toHaveLength(1);
    expect(checkTuning({ 'fatigue.contactCost': 1 })).toHaveLength(1); // a group, not a number
    expect(checkTuning({ 'wrestle.gripBase': Number.NaN })).toHaveLength(1);
    expect(checkTuning({ 'wrestle.gripBase': 1.2, 'live.carrySpeed': 1.3 })).toEqual([]);
    expect(() => applyTuning({ 'wrestle.gripBase': 9, nope: 1 })).toThrow(/nope/);
    expect(WRESTLE.gripBase).toBe(1.3);
  });
});

describe('plans', () => {
  it('expands a sweep into every combination, baseline first, crossed with hand-written variants', () => {
    const vs = expandVariants(plan({ sweep: { 'wrestle.gripBase': [1.1, 1.2], 'fatigue.runCost': [0.0001, 0.0002] } }));
    expect(vs.map((v) => v.name)).toEqual([
      'baseline',
      'wrestle.gripBase=1.1, fatigue.runCost=0.0001',
      'wrestle.gripBase=1.1, fatigue.runCost=0.0002',
      'wrestle.gripBase=1.2, fatigue.runCost=0.0001',
      'wrestle.gripBase=1.2, fatigue.runCost=0.0002',
    ]);
    const crossed = expandVariants(plan({ base: { 'live.carrySpeed': 1.2 }, variants: [{ name: 'rush on', tuning: { 'presets.defence.rush.commit': 2 } }], sweep: { 'wrestle.gripBase': [1, 2] } }));
    expect(crossed.map((v) => v.name)).toEqual(['baseline', 'rush on · wrestle.gripBase=1', 'rush on · wrestle.gripBase=2']);
    expect(crossed[0]!.tuning).toEqual({ 'live.carrySpeed': 1.2 });
    expect(crossed[2]!.tuning).toEqual({ 'live.carrySpeed': 1.2, 'presets.defence.rush.commit': 2, 'wrestle.gripBase': 2 });
    expect(cellsOf(plan({ scenarios: [EVEN, { ...EVEN, name: 'b' }], sweep: { 'wrestle.gripBase': [1, 2] } }))).toHaveLength(6);
  });
  it('fails fast on a bad plan, naming each problem', () => {
    expect(checkPlan(plan())).toEqual([]);
    const errs = checkPlan(plan({ seeds: 0, scenarios: [{ ...EVEN, legs: 'tired' as never, home: { tactics: { attack: 'yolo' as never } } }], sweep: { 'wrestle.grip': [1] } }));
    expect(errs.join('\n')).toMatch(/seeds/);
    expect(errs.join('\n')).toMatch(/legs/);
    expect(errs.join('\n')).toMatch(/yolo/);
    expect(errs.join('\n')).toMatch(/wrestle\.grip/);
  });
  it('checks plan changes at the breaks (N11), and a change after a try plays a different match', () => {
    const bad = checkPlan(plan({ scenarios: [{ ...EVEN, plans: [{ side: 'home', at: 'later' as never, tactics: { attack: 'yolo' as never } }] }] }));
    expect(bad.join('\n')).toMatch(/half-time \/ try \/ conceded/);
    expect(bad.join('\n')).toMatch(/yolo/);
    const withPlan = plan({ minutes: 4, scenarios: [{ ...EVEN, plans: [{ side: 'home', at: 'try', tactics: { attack: 'expansive', defence: 'rush' } }] }] });
    expect(checkPlan(withPlan)).toEqual([]);
    // Seed 1's six-minute stretch scores nothing on 7-minute halves, so the
    // try-time change never fires. Seed 2 scores early enough that the new plan
    // plays a different match, and the same seed plays it again.
    const changed = measureCell(cellsOf(withPlan)[0]!, 1, 6, 2);
    const same = measureCell(cellsOf(plan({ minutes: 4 }))[0]!, 1, 6, 2);
    expect(changed.counts).not.toEqual(same.counts);
    expect(measureCell(cellsOf(withPlan)[0]!, 1, 6, 2).counts).toEqual(changed.counts);
  }, 60_000);
  it('builds flat squads with stat overrides, or a club roster', () => {
    const s = sideSheet('H', { rating: 70, stats: { stamina: 30 }, tactics: { defence: 'rush' } });
    expect(s.roster).toHaveLength(9);
    expect(s.roster![0]!.stats).toMatchObject({ speed: 70, stamina: 30 });
    expect(s.tactics).toEqual({ attack: 'balanced', defence: 'rush' });
    expect(s.roster![0]!.traits).toBeUndefined();
    expect(sideSheet('H', { traits: 'stars' }).roster![0]!.traits).toHaveLength(2);
    expect(sideSheet('A', { club: 'rival-wolves' }).roster!.length).toBeGreaterThan(0);
  });
  it('gives a position its traits (specials, #1580), and checks special call rules', () => {
    const wb = [{ id: 'wreckingBall' as const, level: 2 as const }];
    const s = sideSheet('H', { rating: 60, traits: 'stars', positionTraits: { prop: wb } });
    const props = [...s.roster!, ...s.bench!].filter((r) => r.position === 'prop');
    expect(props.length).toBeGreaterThan(0);
    for (const r of props) expect(r.traits!.filter((t) => t.id === 'wreckingBall')).toEqual(wb);
    expect(s.roster!.find((r) => r.position !== 'prop')!.traits!.some((t) => t.id === 'wreckingBall' && t.level === 2)).toBe(false);
    expect(checkPlan(plan({ scenarios: [{ ...EVEN, home: { rating: 60, positionTraits: { prop: wb } }, calls: { home: [{ call: 'special', special: 'posts-charge' }] } }] }))).toEqual([]);
    const errs = checkPlan(plan({ scenarios: [{ ...EVEN, home: { positionTraits: { goalie: [{ id: 'nope' as never, level: 4 as never }] } as never }, calls: { home: [{ call: 'special' }, { call: 'hit-up', special: 'posts-charge' }] } }] })).join('\n');
    expect(errs).toMatch(/unknown position "goalie"/);
    expect(errs).toMatch(/goalie traits must be a list/);
    expect(errs.match(/special calls must name a valid special/g)).toHaveLength(2);
  });
  it('builds squad sides the way the game does (N12.2): a new pair each seed, a rival level with the other side, the same pair either way round', () => {
    const one = scenarioSides({ squad: 'player' }, { squad: 'rival' }, 1);
    expect(one.home.roster).toHaveLength(9);
    expect(one.home.bench).toHaveLength(4);
    expect(one.away.roster!.map((r) => r.position)).toEqual(one.home.roster!.map((r) => r.position)); // both picked by slot
    // Level means generated at the other side's rounded best-nine average;
    // independent four-stat rolls need not land within the old weighted-mean gap.
    expect(one.nine.away).toBe(scenarioSides({ squad: 'player' }, { squad: 'rival', rating: Math.round(one.nine.home!) }, 1).nine.away);
    const swapped = scenarioSides({ squad: 'rival' }, { squad: 'player' }, 1);
    expect(swapped.away.roster).toEqual(one.home.roster);
    expect(swapped.home.roster).toEqual(one.away.roster);
    expect(scenarioSides({ squad: 'player' }, { squad: 'rival' }, 2).home.roster).not.toEqual(one.home.roster);
    const bare = scenarioSides({ squad: 'player', traits: 'none', bench: 0 }, { squad: 'rival', rating: 70, tactics: { defence: 'rush' } }, 1);
    expect(bare.home.roster!.every((r) => r.traits === undefined)).toBe(true);
    expect(bare.home.bench).toEqual([]);
    expect(bare.away.tactics!.defence).toBe('rush'); // over the style his nine gives him (N11)
    expect(bare.nine.away).toBeGreaterThan(66);
    // Without his star the same new game's squad rates lower, and its level rival with it.
    const starless = scenarioSides({ squad: 'player', noStar: true }, { squad: 'rival' }, 1);
    const top = (s: typeof one.home): number => Math.max(...s.roster!.map((r) => r.stats!.handling + r.stats!.speed + r.stats!.footyIQ));
    expect(starless.nine.home!).toBeLessThan(one.nine.home! - 1);
    expect(top(starless.home)).toBeLessThan(top(one.home));
    expect(starless.nine.away).toBe(scenarioSides({ squad: 'player', noStar: true }, { squad: 'rival', rating: Math.round(starless.nine.home!) }, 1).nine.away);
    expect(checkPlan(plan({ scenarios: [{ name: 's', home: { squad: 'coach' as never, club: 'rival-wolves' }, away: { rating: 60, rivalOf: 'nightmare' as never } }] })).join('\n')).toMatch(/player \/ rival[\s\S]*not both[\s\S]*rivalOf/);
    expect(checkPlan(plan({ scenarios: [{ name: 's', home: { rivalOf: 'hard' }, away: { rivalOf: 'easy' } }] })).join('\n')).toMatch(/only one side is the rival/);
    expect(checkPlan(plan({ scenarios: [{ ...EVEN, seeds: 0, bothWays: true }] })).join('\n')).toMatch(/seeds must be a whole number[\s\S]*bothWays needs track/);
    expect(checkPlan(plan({ scenarios: [{ ...EVEN, seeds: 40, track: 'home', bothWays: true }] }))).toEqual([]);
  });
  it('draws a rival squad of a style (#322): its nine reads as that attack, the same squad on the same seed, level rival as before', () => {
    for (const style of ['expansive', 'grind', 'kick-chase'] as const) {
      for (const seed of [1, 2, 3]) {
        const s = scenarioSides({ squad: 'rival', style }, { squad: 'rival' }, seed);
        expect(s.home.tactics!.attack).toBe(style);
        expect(Math.abs(s.nine.away! - s.nine.home!)).toBeLessThan(2);
        expect(scenarioSides({ squad: 'rival', style }, { squad: 'rival' }, seed).home.roster).toEqual(s.home.roster);
      }
    }
    // A style its first draw already has is that draw: no style, same squad.
    const plain = scenarioSides({ squad: 'rival' }, { rating: 60 }, 4).home;
    expect(scenarioSides({ squad: 'rival', style: plain.tactics!.attack }, { rating: 60 }, 4).home.roster).toEqual(plain.roster);
    expect(checkPlan(plan({ scenarios: [{ name: 's', home: { rating: 60, style: 'expansive' }, away: { squad: 'rival', style: 'yolo' as never } }] })).join('\n')).toMatch(/style needs squad rival[\s\S]*unknown style "yolo"/);
  });
  it('plays a rival with the difficulty’s edge (N12.2), swept by name as difficulty.<d>.rivalEdge', () => {
    expect(listKnobs().map((k) => k.path)).toEqual(expect.arrayContaining(['difficulty.easy.rivalEdge', 'difficulty.normal.rivalEdge', 'difficulty.hard.rivalEdge']));
    expect(listKnobs().some((k) => k.path.startsWith('difficulty.') && !k.path.endsWith('.rivalEdge'))).toBe(false); // money and wages are not match knobs
    const was = DIFFICULTY.hard.rivalEdge;
    const restore = applyTuning({ 'difficulty.hard.rivalEdge': 7 });
    expect(DIFFICULTY.hard.rivalEdge).toBe(7);
    expect(scenarioEdge({ rating: 60 }, { rating: 60, rivalOf: 'hard' })).toEqual({ side: 'away', points: 7 });
    restore();
    expect(DIFFICULTY.hard.rivalEdge).toBe(was);
    const p = plan({ scenarios: [{ name: 'hard', home: { rating: 60 }, away: { rating: 60, rivalOf: 'hard' } }], variants: [{ name: 'big', tuning: { 'difficulty.hard.rivalEdge': 10 } }, { name: 'none', tuning: { 'difficulty.hard.rivalEdge': 0 } }] });
    const [, big, none] = cellsOf(p).map((c) => measureCell(c, 2, 2));
    expect(big!.counts).not.toEqual(none!.counts);
    expect(DIFFICULTY.hard.rivalEdge).toBe(was);
  }, 30_000);
});

describe('measuring and reporting', () => {
  it('a cell is deterministic, feels its overrides, and puts the knobs back', () => {
    const cell = (tuning = {}) => cellsOf(plan({ variants: [{ name: 'v', tuning }] })).find((c) => c.variant.name === 'v')!;
    const a = measureCell(cell(), 2, 2);
    const b = measureCell(cell(), 2, 2);
    expect(a.counts).toEqual(b.counts);
    expect(a.counts.tackles.mean).toBeGreaterThan(0);
    expect(a.legs.map((l) => l.minute)).toEqual([]); // under 3 minutes: no legs reading yet
    // Completed sprinting retreats (#625) spend more legs in the baseline.
    // Check the override causally, then exact restoration, rather than pinning match energy.
    const baseline = measureCell(cell(), 2, 3);
    const tired = measureCell(cell({ 'fatigue.runCost': 0.002 }), 2, 3);
    expect(tired.legs[0]!.home).toBeLessThan(0.7);
    expect(FATIGUE.runCost).toBeCloseTo(0.00015 * (9 / 7));
    expect(tired.legs[0]!.home).toBeLessThan(baseline.legs[0]!.home - 0.1);
    // Wall-clock runtime is metadata; every deterministic result must restore exactly.
    expect(measureCell(cell(), 2, 3)).toEqual({ ...baseline, ms: expect.any(Number) });
  }, 30_000);
  it('plays BIFF as a career matchday does (#329), unless the plan sets scuffle.on to 0', () => {
    // Every high shot and big hit offers a fight, so a short stretch shows it.
    const hot = { 'scuffle.high': 1, 'scuffle.bigHit': 1 };
    const [on, off] = cellsOf(plan({ variants: [{ name: 'on', tuning: hot }, { name: 'off', tuning: { ...hot, 'scuffle.on': 0 } }] }))
      .filter((c) => c.variant.name !== 'baseline').map((c) => measureCell(c, 4, 6));
    expect(on!.counts.scuffles.mean).toBeGreaterThan(0);
    expect(off!.counts.scuffles.mean).toBe(0);
  }, 60_000);
  it('marks the §7 bands and flags only changes beyond luck', () => {
    expect(bandMark('tries', 7)).toBe('✓');
    expect(bandMark('tries', 3)).toBe('↓');
    expect(bandMark('tackles', 150)).toBe('✓');
    expect(bandMark('tackles', 250)).toBe('↑');
    expect(bandMark('gassed', 4)).toBe('');
    expect(bandMark('grubberTries', 0.2)).toBe('✓');
    expect(bandMark('grubberTries', 0.31)).toBe('↑');
    expect(bandMark('grubberRepeats', 0.04)).toBe('↓');
    expect(bandMark('grubberRepeats', 0.3)).toBe('✓');
    expect(bandMark('grubberDropouts', 0)).toBe('✓');
    expect(bandMark('grubberDropouts', 0.16)).toBe('↑');
    expect(delta({ mean: 10, se: 0.5 }, { mean: 7, se: 0.5 })).toBe('+3.0*');
    expect(delta({ mean: 10, se: 2 }, { mean: 7, se: 2 })).toBe('+3.0');
    expect(delta({ mean: 10, se: 0.5 }, { mean: 7, se: 0.5 }, false)).toBe('+3.0');
  });
  it('writes a report with a row per variant and what moved since a previous run', () => {
    const cells = cellsOf(plan({ sweep: { 'wrestle.gripBase': [0.6] } }));
    const results = cells.map((c) => measureCell(c, 2, 2));
    const md = reportMarkdown({ plan: plan(), meta: { commit: 'abc' }, results, previous: results });
    expect(md).toContain('## even');
    expect(md).toContain('| baseline |');
    expect(md).toContain('| wrestle.gripBase=0.6 |');
    expect(md).toContain('nothing beyond noise');
    // A previous run from before a metric existed is compared on the metrics it has.
    const older = results.map((r) => ({ ...r, counts: Object.fromEntries(Object.entries(r.counts).filter(([k]) => k !== 'runDowns')) })) as typeof results;
    expect(reportMarkdown({ plan: plan(), meta: {}, results, previous: older })).toContain('nothing beyond noise');
    const tracked = reportMarkdown({
      plan: plan(),
      meta: {},
      results: results.map((r) => ({ ...r, trackedWin: 0.5, trackedDraw: 0.1, trackedSeeds: r.seeds * 2 })),
    });
    expect(tracked).toContain('Side win');
    expect(tracked).toContain('50.0% (10.0% drawn)');
    expect(tracked).toContain('both ways round');
    // Keep tenths so the revised 42–58% preset band can be assessed precisely.
    const edge = reportMarkdown({
      plan: plan(),
      meta: {},
      results: results.map((r) => ({ ...r, trackedWin: 0.548, trackedDraw: 0.038, trackedSeeds: r.seeds * 2 })),
    });
    expect(edge).toContain('54.8% (3.8% drawn)');
  });
  it('tracks a side both ways, and another preset\'s numbers leave a Balanced / Slide match unchanged', () => {
    const written = { name: 'grind', home: { rating: 60, tactics: { attack: 'grind' as const } }, away: { rating: 60 }, track: 'home' as const };
    const cell = { variant: { name: 'baseline', tuning: {} }, scenario: written };
    const home = measureCell(cell, 2, 4);
    const away = measureCell({ ...cell, scenario: { name: 'grind away', track: 'away' as const, home: written.away, away: written.home } }, 2, 4);
    const both = measureCell({ ...cell, scenario: { ...written, bothWays: true } }, 2, 4, 1, undefined, true);
    expect(home.matchSamples).toBeUndefined();
    expect(both.matchSamples?.map(s => [s.seed, s.flipped])).toEqual([[1, false], [1, true], [2, false], [2, true]]);
    for (const sample of both.matchSamples!) {
      expect(sample.cleanBreaks + sample.fullbackClose).toBeLessThanOrEqual(sample.lineBreaks);
      expect(sample.clearRun10).toBeLessThanOrEqual(sample.lineBreaks);
      expect(sample.fullbackFirst).toBeLessThanOrEqual(sample.lineBreaks);
      expect(Math.abs(sample.homeMargin)).toBeLessThanOrEqual(sample.points);
    }
    const report = reportMarkdown({ plan: plan(), meta: {}, results: [both] });
    expect(report).toContain('Breaks and finishes');
    expect(report).toContain('| baseline | 4 |');
    const pooled = (home.trackedWin! * home.trackedSeeds! + away.trackedWin! * away.trackedSeeds!) / (home.trackedSeeds! + away.trackedSeeds!);
    expect(both.trackedSeeds).toBe(4);
    expect(both.seeds).toBe(2);
    expect(both.trackedWin).toBeCloseTo(pooled);
    expect(both.counts).toEqual(home.counts);
    expect(both.homeWin).toBe(home.homeWin);
    // Same cell again: the swap does not reshuffle the written match.
    expect(measureCell({ ...cell, scenario: { ...written, bothWays: true } }, 2, 4).counts).toEqual(both.counts);
    const even = cellsOf(plan({ minutes: 6 }))[0]!;
    const plain = measureCell(even, 1, 6);
    const tuned = measureCell({
      ...even,
      variant: { name: 'baseline', tuning: { 'presets.defence.compressed.pull': 2.2, 'presets.attack.all-out.base.offload': 2.4, 'presets.attack.expansive.base.pass': 0.4 } },
    }, 1, 6);
    expect(tuned.counts).toEqual(plain.counts);
    expect(tuned.homeWin).toBe(plain.homeWin);
    expect(measureCell({ ...even, scenario: { ...even.scenario, track: 'home' } }, 1, 6).trackedWin).toBe(plain.homeWin);
  }, 60_000);
  it.each([
    // Re-pinned for the kick contests (#99: a contested bomb is one draw, won back, spilled or
    // caught; a forward spill is a knock-on; a grubber at rest in the in-goal is a race;
    // balance/plans/kick-contest.md). They were 18-4:374:cbf9fa3d4aa0c5c7 and
    // 14-10:369:df1ab5c448c16159, re-pinned for the deeper default kick-off (#397: the
    // receivers' 15–8 m line instead of their 24 m line; balance/plans/kickoff-depth.md),
    // and before that 8-16:346:3436c830c791688a and 14-14:385:97934f5b337f329e.
    // Expansive was 8-10:377:e051c574b7fe72b5: strategy counters switched on, #465.
    // #618 re-pins both: square markers move from side by side to 1.8/3.6 m
    // downfield, changing contact geometry without adding a random draw.
    // Previous pins after #619: 10-26:350:9f50a5eaf6a452fd / 10-38:372:36729ef35fa1720e.
    // #625: non-markers physically complete their fixed 10 m retreat, changing
    // contact timing and every subsequent seeded trajectory without new random draws.
    // Short-match default: two 2:30 halves change the siren and second-half trajectories.
    // These pins cover the actual five-minute default, without changing the seed or mechanics.
    // The weighted receiver (#649) adds a roll per pass decision and re-pins both; at
    // live.receiverMargin 0 they were 1-0:127:3176e88b734d4e28 / 0-0:141:a6acfd1ea8357fe9.
    // The last-tackle call (#650) adds a roll per last-tackle call and re-pins both; at lastTackle.on 0
    // they are 10-0:120:785e83425993f65b / 6-0:119:0c43dd4315fca6d2. Held up at the line (#652) on top
    // leaves Balanced as it was (no contest at the line) and re-pins Expansive (6-6:131:964b190f1b7b3aab
    // with the last-tackle call alone; 12-0:118:c104b852219f311c was Balanced with held up alone).
    // Early ordinary-DH commitment (#672) moves receiver/dart rolls four ticks earlier.
    // Ordinary structures (#649) add a once-per-contact/PTB roll and real setup movement.
    // The timed back-door runs (#722, engine revision 7) re-pin these; before them:
    // balanced 0-8:138:a3c50b2b797e77b1 / expansive 6-6:141:efe82ee10feba754.
    // The lead read (engine revision 8) moves Balanced; Expansive's pin stays.
    // Before the lead read, Balanced was 12-6:141:82d97834a1c52696.
    // The centre shoulder read (engine revision 9) changes both carries. Before it:
    // balanced 6-4:125:3b59450ec3a85edd / expansive 10-4:150:975213c1842aa58e.
    // The five-eighth last-tackle option (engine revision 12) re-pins both. Before it:
    // balanced 0-0:137:6c911bf022e28778 / expansive 4-0:134:443f2da66ba81a8d.
    // Kick returns (engine revision 14) move Expansive and preserve the revision 12 replay with returns off.
    // Goal-line stands (engine revision 16) leave these two seed-1 pins where kick returns put them.
    // Impact interchanges (engine revision 17) are measured below. With the boost off, each pin is the revision 16 match.
    // With the stand off as well, each pin is that same revision 15 match.
    // Score and clock on the last (engine revision 18) leaves these two seed-1 pins where impact interchanges put them.
    // With the slice off, each pin is that revision 17 match.
    // The corner dive (engine revision 21) is on the default pin. The score-and-clock replay also has the dive off,
    // so that pin stays the revision 20 match. The score-and-clock slice does not move these pins on its own.
    // The open-play dummy (engine revision 22) re-pins the default. The nested replays set live.dummyChance to 0,
    // so each of them is still the match from before the dummy.
    // Penalty advantage (engine revision 23) re-pins the default. Every nested replay sets advantageTicks to 0,
    // so each of them is still the match from before advantage.
    // The open-side shift (engine revision 24) re-pins the default. Every nested replay sets shapes.openSide.on to 0,
    // so each of them is still the match from before the shift. Seed 1, even 60, clear, one whole match.
    // Revision 26 adds handling advantage, forward releases and physical scrum restarts.
    // Revision 28 makes the ordinary scrum exit pass whenever a receiver is available.
    // Chasing late (#651, engine revision 30) re-pinned balanced (0-1:144:fa49812130c79726 before it; expansive
    // stayed). Ball-watching (#1203, revision 32) re-pins both (balanced 0-1:152:943e562e61686e45, expansive
    // 0-0:141:e2addb361a3f34d5 before it). Every nested replay sets chase.on and lapse.on to 0, so each is still the match from before.
    // The sprint second wind and bigger tank (engine revision 41) re-pin both: balanced was 12-22:153:8f886b01b340b157,
    // expansive 12-26:165:b110b86cc038b1b8. The historical replays roll the gas back with the running lines.
    // Revision 43 caps the line at goal. Previously balanced was 6-14:156:cc70104b5368f0a4, expansive 12-10:183:0392d651cfecb249.
    // Revision 46 (quick play-the-ball edge, #1630) re-pins balanced; was 4-0:149:bdb332e04c9c2060. Expansive holds.
    // Revision 48 (dummy-half cover, #1762) re-pins both; were 4-4:156:36cbfb1261ea78e8 and 10-10:176:d3c060746859a7d2.
    // The historical replays below keep the hooker at dummy-half (dhCover.on 0), so each is still its old match.
    // Revision 51 (kick-off and drop-out chase) re-pins both; were 16-4:151:3689f45e9d449702 and 10-11:151:0f86cc14af354f9f.
    { attack: 'balanced' as const, expected: '10-0:120:a35815980a099432', beforeLines: '0-10:153:a4efdb3ca7139c00', beforeScrums: '4-10:145:da79afca49c41633', beforeAdvantage: '4-10:146:b6c1457d86b5b895', clockOff: '13-10:155:57426901f7cbc31f', impactOff: '13-10:145:79abb32eab53a59a', standsOff: '13-10:145:79abb32eab53a59a' },
    // Revision 33 changes the late short kick-off's chase. Expansive was 0-4:143:8b7e15d034df2eb7.
    { attack: 'expansive' as const, expected: '8-14:154:da5e6d0baebc6f57', beforeLines: '0-0:156:fab8cc4dfa3c7303', beforeScrums: '0-0:133:f6c0f4ed50ae2dbe', beforeAdvantage: '4-0:132:7601123495de3fb2', clockOff: '0-1:138:b982bd41ff05e4eb', impactOff: '0-1:138:b982bd41ff05e4eb', standsOff: '0-1:138:b982bd41ff05e4eb', beforeReturns: '0-6:147:52d52acd0272a5fe' },
  ])('pins an even $attack / Slide match (seed 1)', async ({ attack, expected, beforeLines, beforeScrums, beforeAdvantage, clockOff, impactOff, standsOff, beforeReturns }) => {
    const replay = () => liveFingerprint(new LiveSim(sideSheet('H', { rating: 60, tactics: { attack } }), sideSheet('A', { rating: 60 }), 1));
    expect((await replay()).pin).toBe(expected);
    // Revision 37 changes the default route. The same seed still reproduces revision 33.
    replayBeforeRunningLines();
    expect((await replay()).pin).toBe(beforeLines);
    // Revision 34 adds the alternate kicker draw. Keep historical pins on their original odds.
    onTestFinished(revision33Odds());
    const restoreScrums = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0 });
    try { expect((await replay()).pin).toBe(beforeScrums); }
    finally { restoreScrums(); }
    {
      const restore = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'shapes.openSide.on': 0, 'penalty.advantageTicks': 0 });
      try {
        expect((await replay()).pin).toBe(beforeAdvantage);
      } finally {
        restore();
      }
    }
    {
      const restore = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'lastTackle.scoreClock.on': 0, 'cornerCover.on': 0, 'live.dummyChance': 0, 'shapes.openSide.on': 0, 'penalty.advantageTicks': 0 });
      try {
        expect((await replay()).pin).toBe(clockOff);
      } finally {
        restore();
      }
    }
    {
      const restore = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'bench.impact.on': 0, 'lastTackle.scoreClock.on': 0, 'live.dummyChance': 0, 'shapes.openSide.on': 0, 'penalty.advantageTicks': 0 });
      try {
        expect((await replay()).pin).toBe(impactOff);
      } finally {
        restore();
      }
    }
    {
      const restore = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'goalLineStand.on': 0, 'bench.impact.on': 0, 'lastTackle.scoreClock.on': 0, 'live.dummyChance': 0, 'shapes.openSide.on': 0, 'penalty.advantageTicks': 0 });
      try {
        expect((await replay()).pin).toBe(standsOff);
      } finally {
        restore();
      }
    }
    if (beforeReturns) {
      const restore = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'kickReturn.on': 0, 'goalLineStand.on': 0, 'bench.impact.on': 0, 'lastTackle.scoreClock.on': 0, 'cornerCover.on': 0, 'live.dummyChance': 0, 'shapes.openSide.on': 0, 'penalty.advantageTicks': 0 });
      try {
        expect((await replay()).pin).toBe(beforeReturns);
      } finally {
        restore();
      }
    }
  }, 30_000);
  it.each([
    // Set plays (#326, phase 1): flat 60 v 60 seed 1, the home side taking the block play,
    // the cut-out and the kick-pass, its half calling them (plays-on); and with Hard's AI
    // coach on the home side, so its live play call is pinned too (plays-on-hard). Re-pin
    // in the same commit whenever a play's numbers change, with the reason here. The two
    // pins above are untouched by plays: a sheet without them takes no new branch or roll.
    // #618's marker geometry changes these carries too; previous pins were
    // 18-10:388:5d308d93c0af885a and 10-10:414:0ecee253d598e626.
    // #625's completed retreat changes these scripted carries and their trajectories too.
    // Short-match default re-pins these at two 2:30 halves, keeping the same play/AI coverage.
    // The weighted receiver (#649) re-pins both (10-6:141:7f3f6474439483eb and
    // 12-6:152:590616020216c265 before it); both still launch a play and the AI coach still calls one.
    // The last-tackle call (#650) re-pins plays-on (6-7:137:d1d03788b03a1934 before it) and plays-on-hard
    // (7-6:160:ef629166efdf6fe6 before it). Held up at the line (#652) on top leaves plays-on as it was and
    // re-pins plays-on-hard (10-6:150:b55e8ecc71438834 with the last-tackle call alone; held up alone gave
    // 6-12:146:855a4325e4eb4fc5 and 10-6:155:e32ad1bdf721a1a7).
    // #672 leaves scripted selection untouched; the opposing ordinary DH still commits earlier.
    // Ordinary structures (#649) still leave scripted selection alone; the opponent prepares its packet.
    // The timed back-door runs (#722, engine revision 7) re-pin these event trajectories;
    // before them: plays-on 0-4:134:d93f46a7e35ffb6c / plays-on-hard 0-0:139:e3df2859485cf187.
    // The centre shoulder read (engine revision 9) moves plays-on. plays-on-hard stays.
    // Before it, plays-on was 12-0:143:b08a6399d81219bc.
    // Punts into space (#650, engine revision 10) move the Hard coach match.
    // plays-on stays. Before the punts, plays-on-hard was 1-0:144:74a11af0f394ead7.
    // The five-eighth last-tackle option (engine revision 12) re-pins both. Before it:
    // plays-on 10-0:141:fb9bb3ff69ff1592 / plays-on-hard 1-0:146:2652be8270891c73.
    // Kick returns move plays-on. The Hard coach still calls a play on this seed.
    // Goal-line stands (engine revision 16) leave plays-on and move plays-on-hard
    // from 0-10:148:ee54e8d79a90e3cf. Impact interchanges (engine revision 17) are measured below.
    // With the boost off, each pin is the revision 16 match. With the stand off as well, the revision 15 match.
    // Score and clock on the last (engine revision 18) leaves these two seed-1 pins where impact interchanges put them.
    // With the slice off, each pin is that revision 17 match.
    // The corner dive (engine revision 21) is on the default pin. The score-and-clock replay also has the dive off,
    // so that pin stays the revision 20 match. The score-and-clock slice does not move these pins on its own.
    // The open-play dummy (engine revision 22) re-pins the default. The nested replays set live.dummyChance to 0.
    // Penalty advantage (engine revision 23) re-pins the default. The nested replays set advantageTicks to 0.
    // The open-side shift (engine revision 24) re-pins the default. The nested replays set shapes.openSide.on to 0
    // together with the older knobs. Both fixtures also replay with only the shift off.
    // Revision 28 makes the ordinary scrum exit pass whenever a receiver is available.
    // Chasing late (#651, engine revision 30) re-pinned plays-on (10-0:147:cd7669d498a55fbc before it). Ball-watching
    // (#1203, revision 32) re-pins both (plays-on 10-4:159:dddbbb09c8594a8f, plays-on-hard 4-4:171:9e120db867faa7b4
    // before it). Every nested replay sets chase.on and lapse.on to 0.
    // The sprint second wind and bigger tank (engine revision 41) re-pin both: plays-on was 10-10:149:f1017848af76166e,
    // plays-on-hard 0-21:195:97abb1c7a4e6a386. The historical replays roll the gas back with the running lines.
    // Revision 43 changes plays-on-hard from 8-8:149:a01ba393ceb46d2e.
    // Revision 48 (dummy-half cover, #1762) re-pins both; were 10-6:166:77773a56cddbf2ae and 0-16:166:0516cec286eed127.
    // Revision 51 (kick-off and drop-out chase) re-pins both; were 20-7:167:3390390109b132a1 and 10-0:195:e0aaec0b44ded333.
    { name: 'plays-on', aiCoach: false, expected: '0-16:153:ef1a5c4d0d9bc529', beforeLines: '6-0:158:83093ab3193ab134', beforeScrums: '0-0:148:6cb3adb47355ad51', shiftOff: '6-0:149:d9681f7bf5670fb2', beforeAdvantage: '0-0:141:fda5337fbb712425', clockOff: '0-6:138:45572dfeb7a225d1', impactOff: '0-6:133:bb5c0142e24364b4', standsOff: '0-6:133:bb5c0142e24364b4', beforeReturns: '4-10:155:79024e6ce6d03277' },
    // Revision 33 changes the late short kick-off's chase. The Hard match was 8-0:164:ef22df585d1de571.
    // Revision 45 keeps in-goal pickups live. Hard was 0-6:162:18817c5a46d08ebe.
    { name: 'plays-on-hard', aiCoach: true, expected: '7-0:182:599a959ba6767ac1', beforeLines: '8-0:174:263d152ac3ccbd2f', beforeScrums: '10-12:159:9237577aa9e1009f', shiftOff: '0-1:127:4657084cf21aa913', beforeAdvantage: '0-1:127:4657084cf21aa913', clockOff: '0-10:160:c9c6855002de5af6', impactOff: '0-10:160:c9c6855002de5af6', standsOff: '0-10:148:ee54e8d79a90e3cf' },
  ])('pins $name: an even Balanced / Slide match with set plays (seed 1)', async ({ aiCoach, expected, beforeLines, beforeScrums, shiftOff, beforeAdvantage, clockOff, impactOff, standsOff, beforeReturns }) => {
    const home = { ...sideSheet('H', { rating: 60 }), plays: ['block-play' as const, 'cut-out-winger' as const, 'kick-pass' as const] };
    const replay = () => liveFingerprint(new LiveSim(home, sideSheet('A', { rating: 60 }), 1, aiCoach ? { aiCoach: ['home'] } : {}));
    const { parts, pin } = await replay();
    expect(parts.some((p) => p.includes(':set-play:home:'))).toBe(true);
    expect(parts.some((p) => p.includes(':coach-call:home:set-play:'))).toBe(aiCoach);
    expect(pin).toBe(expected);
    // Revision 37 changes the default route. The same seed still reproduces revision 33.
    replayBeforeRunningLines();
    expect((await replay()).pin).toBe(beforeLines);
    // Revision 34 adds the alternate kicker draw. Keep historical pins on their original odds.
    onTestFinished(revision33Odds());
    const restoreScrums = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0 });
    try { expect((await replay()).pin).toBe(beforeScrums); }
    finally { restoreScrums(); }
    if (shiftOff) {
      const restore = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'shapes.openSide.on': 0 });
      try {
        expect((await replay()).pin).toBe(shiftOff);
      } finally {
        restore();
      }
    }
    {
      const restore = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'shapes.openSide.on': 0, 'penalty.advantageTicks': 0 });
      try {
        expect((await replay()).pin).toBe(beforeAdvantage);
      } finally {
        restore();
      }
    }
    {
      const restore = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'lastTackle.scoreClock.on': 0, 'cornerCover.on': 0, 'live.dummyChance': 0, 'shapes.openSide.on': 0, 'penalty.advantageTicks': 0 });
      try {
        expect((await replay()).pin).toBe(clockOff);
      } finally {
        restore();
      }
    }
    {
      const restore = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'bench.impact.on': 0, 'lastTackle.scoreClock.on': 0, 'live.dummyChance': 0, 'shapes.openSide.on': 0, 'penalty.advantageTicks': 0 });
      try {
        expect((await replay()).pin).toBe(impactOff);
      } finally {
        restore();
      }
    }
    {
      const restore = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'goalLineStand.on': 0, 'bench.impact.on': 0, 'lastTackle.scoreClock.on': 0, 'live.dummyChance': 0, 'shapes.openSide.on': 0, 'penalty.advantageTicks': 0 });
      try {
        expect((await replay()).pin).toBe(standsOff);
      } finally {
        restore();
      }
    }
    if (beforeReturns) {
      const restore = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'kickReturn.on': 0, 'goalLineStand.on': 0, 'bench.impact.on': 0, 'lastTackle.scoreClock.on': 0, 'cornerCover.on': 0, 'live.dummyChance': 0, 'shapes.openSide.on': 0, 'penalty.advantageTicks': 0 });
      try {
        expect((await replay()).pin).toBe(beforeReturns);
      } finally {
        restore();
      }
    }
  }, 30_000);
  it('with punts into space off, plays-on-hard keeps the revision 9 pin', async () => {
    // Revision 34 adds the alternate kicker draw. Keep historical pins on their original odds.
    onTestFinished(revision33Odds());
    const restore = applyTuning({ ...BEFORE_RUNNING_LINES, 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'longKick.on': 0, 'wingBomb.on': 0, 'secondKicker.on': 0, 'kickReturn.on': 0, 'goalLineStand.on': 0, 'bench.impact.on': 0, 'lastTackle.scoreClock.on': 0, 'cornerCover.on': 0, 'live.dummyChance': 0, 'shapes.openSide.on': 0, 'penalty.advantageTicks': 0 });
    try {
      const home = { ...sideSheet('H', { rating: 60 }), plays: ['block-play' as const, 'cut-out-winger' as const, 'kick-pass' as const] };
      const sim = new LiveSim(home, sideSheet('A', { rating: 60 }), 1, { aiCoach: ['home'] });
      expect((await liveFingerprint(sim)).pin).toBe('1-0:144:74a11af0f394ead7');
    } finally {
      restore();
    }
  });
});
