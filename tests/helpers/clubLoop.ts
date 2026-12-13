// The club loop (#963) is required from save v53. An older fixture used as a
// current career carries what the migration gives it: nothing banked and the
// slot it is on marked as paid. A current career written as an older format
// drops it.
import { openClubLoop, openMiniMissions, SAVE_VERSION, type ClubLoopState, type GameState } from '../../src/core/state';
import { milestonesPassed } from '../../src/data/supporters';
import { savedSupporterCount } from '../../src/systems/supporters';

type Dated = { season: number; reputation?: number; competitions?: { calendar?: { elapsedIntervals: number } } };

/** The club loop the migrations give an older save: v53's fresh loop, with v59's
 *  milestones its count already passes and the count now as the season start (#984). */
export function migratedClubLoop(old: Dated): ClubLoopState {
  const loop = openClubLoop(old.season, old.competitions?.calendar?.elapsedIntervals ?? 0);
  const count = savedSupporterCount(old.reputation ?? 30);
  return { ...loop, supporters: { reached: milestonesPassed(count), seasonStart: count } };
}

/** An older save as the migration leaves it: the current version, club loop and empty decision track. */
export function asCurrent<T extends Dated>(old: T): T & { version: typeof SAVE_VERSION; clubLoop: ClubLoopState; miniMissions: GameState['miniMissions'] } {
  return { ...old, version: SAVE_VERSION, clubLoop: migratedClubLoop(old), miniMissions: openMiniMissions(old.season) };
}

/** v63 and earlier have no decision mini missions, and nothing before v65 has sponsor renewals or the Protein camp record. */
export function withoutMiniMissions<T extends object>(state: T): Omit<T, 'miniMissions'> {
  const { miniMissions: _track, ...rest } = state as T & { miniMissions?: unknown; clubLoop?: ClubLoopState };
  const loop = rest.clubLoop;
  if (!loop?.sponsors) return rest;
  const { camp: _camp, ...clubLoop } = loop;
  const { renewed: _renewed, ...sponsors } = clubLoop.sponsors;
  return { ...rest, clubLoop: { ...clubLoop, sponsors } };
}

/** A current career as it was before either branch existed. */
export function withoutClubLoop<T extends object>(state: T): Omit<T, 'clubLoop' | 'miniMissions'> {
  const { clubLoop: _clubLoop, miniMissions: _track, ...rest } = state as T & { clubLoop?: unknown; miniMissions?: unknown };
  return rest;
}

/** Stage 2's parts (v59, #984), which every older format lacks. */
type Stage2Parts = 'supporters' | 'outreach';

/** A current career written as v53–v55: the club loop as Stage 1 left it, without
 *  Stage 3a's missions and the scouts' count (v56, #992), Stage 4's kit bag (v57, #1006),
 *  Stage 3b's sponsors (v58, #1017) or Stage 2's supporters and outreach (v59, #984). */
export function withStage1ClubLoop<T extends { clubLoop: ClubLoopState }>(state: T): Omit<T, 'clubLoop' | 'miniMissions'> & { clubLoop: Omit<ClubLoopState, 'missions' | 'recruitRefresh' | 'gear' | 'sponsors' | 'camp' | Stage2Parts> } {
  const { missions: _missions, recruitRefresh: _refresh, gear: _gear, sponsors: _sponsors, supporters: _s, outreach: _o, camp: _camp, ...clubLoop } = state.clubLoop;
  return { ...withoutClubLoop(state), clubLoop };
}

/** A current career written as v56: the club loop without Stage 4's kit bag (v57, #1006),
 *  Stage 3b's sponsors (v58, #1017) or Stage 2's parts (v59, #984). */
export function withStage3aClubLoop<T extends { clubLoop: ClubLoopState }>(state: T): Omit<T, 'clubLoop' | 'miniMissions'> & { clubLoop: Omit<ClubLoopState, 'gear' | 'sponsors' | 'camp' | Stage2Parts> } {
  const { gear: _gear, sponsors: _sponsors, supporters: _s, outreach: _o, camp: _camp, ...clubLoop } = state.clubLoop;
  return { ...withoutClubLoop(state), clubLoop };
}

/** A current career written as v57: the club loop without Stage 3b's sponsors (v58, #1017) or Stage 2's parts. */
export function withStage4ClubLoop<T extends { clubLoop: ClubLoopState }>(state: T): Omit<T, 'clubLoop' | 'miniMissions'> & { clubLoop: Omit<ClubLoopState, 'sponsors' | 'camp' | Stage2Parts> } {
  const { sponsors: _sponsors, supporters: _s, outreach: _o, camp: _camp, ...clubLoop } = state.clubLoop;
  return { ...withoutClubLoop(state), clubLoop };
}

/** A current career written as v58: the club loop without Stage 2's supporters and outreach (v59, #984). */
export function withStage3bClubLoop<T extends { clubLoop: ClubLoopState }>(state: T): Omit<T, 'clubLoop' | 'miniMissions'> & { clubLoop: Omit<ClubLoopState, Stage2Parts | 'camp' | 'sponsors'> & { sponsors: Omit<ClubLoopState['sponsors'], 'renewed'> } } {
  const { supporters: _s, outreach: _o, camp: _camp, ...clubLoop } = state.clubLoop;
  const { renewed: _renewed, ...sponsors } = clubLoop.sponsors;
  return { ...withoutClubLoop(state), clubLoop: { ...clubLoop, sponsors } };
}
