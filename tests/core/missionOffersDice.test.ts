// Mission offers never touch the shared dice (#996, docs/specs/club-loop-stage-3a.md:
// The dice): the same career fast-forwarded with offers turning up and with the step
// switched off plays the same matches and leaves the same `rngSeed`.
import { beforeEach, expect, it, vi } from 'vitest';
import { getState, setState } from '../../src/core/state';
import { addFacility } from '../../src/data/club';
import { setCareerNamespace } from '../../src/core/storage/local';
import { advanceWeeks } from '../../src/core/time';
import { challengeAdvanceProblem } from '../../src/systems/individualChallengeCommit';
import { leagueCareer } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

const step = vi.hoisted(() => ({ off: false }));
vi.mock('../../src/systems/missionOffers', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/systems/missionOffers')>();
  return { ...real, settleMissionOffers: (...args: Parameters<typeof real.settleMissionOffers>) =>
    step.off ? { state: args[0], posted: [], lapsed: [] } : real.settleMissionOffers(...args) };
});

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

interface Week { week: number; rngSeed: number; results: string[]; offers: number }

/** Twenty weeks fast-forwarded one at a time, with a Scout Office so both missions can turn up. */
async function season(): Promise<Week[]> {
  await leagueCareer(42);
  setState({ facilities: getState().facilities.filter(f => f.defId !== 'scoutOffice') });
  expect(addFacility('scoutOffice', 9, 0, 1)).not.toBeNull();
  const weeks: Week[] = [];
  while (getState().week <= 20) {
    const week = getState().week;
    advanceWeeks(1);
    const s = getState();
    if (s.week === week) throw Error(`Week ${week} did not advance: ${challengeAdvanceProblem(s) ?? 'no reason given'}`);
    weeks.push({ week: s.week, rngSeed: s.rngSeed, offers: s.clubLoop.missions.offers.length,
      results: s.competitions!.instances.flatMap(i => i.fixtures.flatMap(f => f.result ? [`${f.id}:${f.result.homeScore}-${f.result.awayScore}`] : [])) });
  }
  return weeks;
}

// One career per test: the first plays with offers, the second with the step off, the third compares.
let on: Week[] = [];
let off: Week[] = [];

it('plays twenty weeks with offers turning up', async () => {
  step.off = false;
  on = await season();
  expect(on.some(w => w.offers > 0)).toBe(true);
}, 60_000);

it('plays the same twenty weeks with the offer step switched off', async () => {
  step.off = true;
  try { off = await season(); } finally { step.off = false; }
  expect(off.every(w => w.offers === 0)).toBe(true);
}, 30_000);

it('rngSeed and every match result are the same with offers turning up as with none', () => {
  expect(on).toHaveLength(20);
  const strip = (weeks: Week[]) => weeks.map(({ offers: _offers, ...w }) => w);
  expect(strip(on)).toEqual(strip(off));
  expect(on[on.length - 1]!.results.length).toBeGreaterThan(50);
});
