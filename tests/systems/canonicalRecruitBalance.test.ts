import { describe, expect, it } from 'vitest';
import { chooseIntakeProfileV1, type IntakeSample } from '../../src/content/career/intakeProfiles.v1';
import { johnSampsonV1 } from '../../src/content/career/johnSampson.v1';
import type { GameState, PlacedFacility, Player } from '../../src/core/state';
import { generateFreeAgent, overallRating, shownStats, starsForOverall } from '../../src/data/player';
import { makeRng } from '../../src/utils/rng';
import { salaryDemand } from '../../src/systems/cap';
import { poolTarget, signingFee } from '../../src/systems/freeagency';
import { sampleMarketIntake } from '../../src/systems/playerCareer';
import { generateProspects } from '../../src/systems/youth';

const DRAWS = 3000;
const empty = new Set<string>();
const levels: readonly PlacedFacility[] = [
  { id: 'scout', defId: 'scoutOffice', level: 3, x: 0, y: 0 },
  { id: 'academy', defId: 'academy', level: 3, x: 0, y: 0 },
];

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const peak = (player: Player) => shownStats(player.position).reduce((sum, stat) => sum + player.ceilings[stat]!, 0) / 4;

function compare(samples: IntakeSample[], settings: Pick<GameState, 'facilities'>) {
  const pairs = samples.map((sample, index) => ({
    old: sample.player,
    fixed: chooseIntakeProfileV1(sample, index, empty, empty),
  }));
  let worstFee = 0;
  const fees: number[] = [];
  const oldPotential = new Map<number, number>();
  const newPotential = new Map<number, number>();
  const oldOveralls: number[] = [];
  const ceilingDeltas: number[] = [];
  const positions = new Set<string>();
  for (const { old, fixed } of pairs) {
    const rating = overallRating(old);
    if (fixed.position !== old.position || overallRating(fixed) !== rating
      || (fixed.catalogueId !== johnSampsonV1.id && fixed.age !== old.age)) {
      throw new Error(`Changed entry position, age or rating for ${fixed.catalogueId}`);
    }
    const fee = signingFee(settings, fixed) - signingFee(settings, old);
    fees.push(fee);
    worstFee = Math.max(worstFee, Math.abs(fee));
    const oldPeak = peak(old);
    const newPeak = peak(fixed);
    const oldStars = starsForOverall(oldPeak);
    const newStars = starsForOverall(newPeak);
    oldPotential.set(oldStars, (oldPotential.get(oldStars) ?? 0) + 1);
    newPotential.set(newStars, (newPotential.get(newStars) ?? 0) + 1);
    ceilingDeltas.push(newPeak - oldPeak);
    oldOveralls.push(rating);
    positions.add(fixed.position);
    if (fixed.injuryRisk < 5 || fixed.injuryRisk > 40) throw new Error('Changed standard entry injury risk range');
  }
  const bands = new Set([...oldPotential.keys(), ...newPotential.keys()]);
  const bandPoints = Math.max(...[...bands].map(stars =>
    100 * Math.abs((oldPotential.get(stars) ?? 0) - (newPotential.get(stars) ?? 0)) / DRAWS));
  const oldFees = pairs.map(p => signingFee(settings, p.old));
  const newFees = pairs.map(p => signingFee(settings, p.fixed));
  const oldAffordable = pairs.filter(({ old }) => signingFee(settings, old) <= 20_000 && salaryDemand(old) <= 30_000).length;
  const newAffordable = pairs.filter(({ fixed }) => signingFee(settings, fixed) <= 20_000 && salaryDemand(fixed) <= 30_000).length;
  return {
    mean: mean(oldOveralls), range: [Math.min(...oldOveralls), Math.max(...oldOveralls)],
    fiveStars: oldOveralls.filter(rating => starsForOverall(rating) === 5).length,
    positions: positions.size, meanFeeDelta: mean(fees), worstFee, ceilingDelta: mean(ceilingDeltas), bandPoints,
    oldFeeRange: [Math.min(...oldFees), Math.max(...oldFees)], newFeeRange: [Math.min(...newFees), Math.max(...newFees)],
    oldAffordable, newAffordable,
  };
}

describe('fixed recruitment balance', () => {
  it.each([
    ['new club', [] as readonly PlacedFacility[], 30, 0],
    ['Scout Office L3', levels.slice(0, 1), 30, 0],
    ['both facilities L3', levels, 30, 105],
    ['mature reputation', levels, 100, 648],
  ] as const)('preserves the frozen AU market curve at %s', (name, facilities, reputation, fiveStars) => {
    const settings = { facilities: [...facilities], reputation };
    const rng = makeRng(573);
    const baseline = makeRng(573);
    const target = poolTarget(settings);
    const samples = Array.from({ length: DRAWS }, () => sampleMarketIntake(rng, target));
    for (const sample of samples) {
      if (JSON.stringify(sample.player) !== JSON.stringify(generateFreeAgent(baseline, target))) {
        throw new Error('The old market quality sample changed');
      }
    }
    const results = compare(samples, settings);
    if (process.env.NRL_PRINT_RECRUIT_BALANCE) console.log(name, JSON.stringify(results));
    expect(results.positions).toBe(5);
    expect(results.fiveStars).toBe(fiveStars);
    expect(Math.abs(results.ceilingDelta)).toBeLessThanOrEqual(0.75);
    expect(results.bandPoints).toBeLessThanOrEqual(3);
    expect(Math.abs(results.meanFeeDelta)).toBeLessThanOrEqual(100);
    expect(results.worstFee).toBeLessThanOrEqual(500);
    expect(Math.abs(results.oldAffordable - results.newAffordable)).toBeLessThanOrEqual(DRAWS * 0.01);
  });

  it.each([0, 1, 2, 3])('preserves the Academy L%s entry and potential curves', level => {
    const rng = makeRng(573);
    const prospects: Player[] = [];
    while (prospects.length < DRAWS) prospects.push(...generateProspects(rng, level));
    const results = compare(prospects.slice(0, DRAWS).map(player => ({ player, cohort: { kind: 'academy', level } })), { facilities: [] });
    if (process.env.NRL_PRINT_RECRUIT_BALANCE) console.log(`Academy L${level}`, JSON.stringify(results));
    expect(results.positions).toBe(5);
    expect(results.fiveStars).toBe(0);
    expect(Math.abs(results.ceilingDelta)).toBeLessThanOrEqual(0.75);
    expect(results.bandPoints).toBeLessThanOrEqual(3);
    expect(results.worstFee).toBeLessThanOrEqual(500);
  });
});
