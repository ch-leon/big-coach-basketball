// GitHub #42: Academy junior intake at season rollover. Runs at order 6, right
// after aging/retirement (order 5). Generates 3-5 prospects aged 17-19 into the
// free-agent pool (flagged `junior`), on cheap contracts. The Academy level lifts
// their starting stats, their number and (level 2+) gives them the youngGun
// training boost. Previous unsigned intakes remain real people.
//
// There is no minimum squad and no automatic fill-in signing: the prospects wait in
// the pool and the coach decides whether to sign any. (Scholarships already on a
// saved squad still run their term.)
import { admitRecruitIntake } from './playerCareer';
import { academyProspect, academyStatRange, JUNIOR_MAX_AGE, JUNIOR_MIN_AGE } from '../data/academyProspect';
import { bus, type Events } from '../core/events';
import { getState, setState } from '../core/state';
import type { GameState, Player } from '../core/state';
import { registerSeasonHook } from '../core/time';
import { STAT_MAX } from '../config';
import { withShownStats, generatePlayer, POSITIONS } from '../data/player';
import type { Rng } from '../utils/rng';
import { makeRng } from '../utils/rng';

export { JUNIOR_MIN_AGE, JUNIOR_MAX_AGE } from '../data/academyProspect';

/** Prospects per intake: 3 with no Academy, 4 at L1-2, 5 at L3. */
export function juniorCount(academyLevel: number): number {
  return 3 + (academyLevel >= 1 ? 1 : 0) + (academyLevel >= 3 ? 1 : 0);
}

export function academyLevel(facilities: readonly { defId: string; level: number }[]): number {
  return facilities.find((f) => f.defId === 'academy')?.level ?? 0;
}

/** Deterministically generate one intake of prospects for an Academy level. */
export function generateProspects(rng: Rng, level: number): Player[] {
  const [lo, hi] = academyStatRange(level);
  const out: Player[] = [];
  const n = juniorCount(level);
  for (let i = 0; i < n; i++) {
    const base = generatePlayer(rng, {
      age: rng.int(JUNIOR_MIN_AGE, JUNIOR_MAX_AGE),
      position: rng.pick(POSITIONS),
      quality: 'rookie',
    });
    const roll = (): number => Math.min(STAT_MAX, rng.int(lo, hi));
    const rolled = {
      speed: roll(), strength: roll(), stamina: roll(), handling: roll(), shooting: 0, hoopsIQ: roll(),
    };
    rolled.shooting = rolled.handling;
    const stats = withShownStats(base.position, base.stats, rolled);
    out.push(academyProspect({ ...base, stats }, level));
  }
  return out;
}

export type AnnualYouthResult = { ok: true; state: GameState; notices: Events['ui:notify'][] }
  | { ok: false; state: GameState; notices: []; error: string };

/** Complete annual candidate, including the durable intake receipt. Failed
 * emergency admission rejects the ordinary batch too. No store or primary dice. */
export function applyAnnualYouth(state: GameState): AnnualYouthResult {
  const season = state.season;
  if (state.playerPopulation.lastAcademyIntakeSeason >= season) return { ok: true, state, notices: [] };
  const rng = makeRng((state.rngSeed ^ Math.imul(season, 0x9e3779b1)) >>> 0);
  const level = academyLevel(state.facilities);
  const admitted = admitRecruitIntake(state, generateProspects(rng, level).map(player => ({ player, cohort: { kind: 'academy', level } })));
  if (!admitted) return { ok: false, state, notices: [], error: 'Academy birth admission failed' };
  const prospects = admitted.players;
  // No minimum squad and no automatic fill-ins (Leon, 4 Dec 2026): expiry and retirement leave the
  // squad as short as it is. The prospects go to the free-agent pool for the coach to sign.
  const next = { ...state, freeAgents: [...state.freeAgents, ...prospects], playerPopulation: { ...admitted.playerPopulation, lastAcademyIntakeSeason: season } };
  return { ok: true, state: next, notices: [{
    text: `Academy intake: ${prospects.length} prospects (aged ${JUNIOR_MIN_AGE}-${JUNIOR_MAX_AGE}) are in the free-agent pool.`,
    kind: 'info', quiet: true,
  }] };
}

export function registerYouthSystem(): void {
  registerSeasonHook('youth', 6, () => {
    const before = getState();
    const result = applyAnnualYouth(before);
    if (!result.ok || result.state === before) return;
    const next = result.state;
    setState({ freeAgents: next.freeAgents, squad: next.squad, playerPopulation: next.playerPopulation, capAccount: next.capAccount });
    for (const notice of result.notices) bus.emit('ui:notify', notice);
  });
}
