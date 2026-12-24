// src/systems/sponsorFixture.ts — the three fixture checks behind the club loop's
// league-wins quest (sponsorQuests.ts): is it
// our fixture, is it a league or finals match of our own league, and was it played,
// not forfeited. Pure.
import type { GameState } from '../core/state';
import type { CompetitionFixture, CompetitionInstance, CompetitionResult } from '../data/competition';
import { divisionForClub } from '../data/competitionDivisions';

/** The player's club is one of the two sides. */
export function ownsFixture(state: Pick<GameState, 'clubId'>, fixture: CompetitionFixture): boolean {
  return fixture.homeId === state.clubId || fixture.awayId === state.clubId;
}

/** The division league the player's club is in this season. */
export function ownLeague(state: Pick<GameState, 'clubId' | 'season' | 'competitions'>): CompetitionInstance | undefined {
  const c = state.competitions;
  const membership = c?.world && divisionForClub(c.world, c.instances, state.clubId);
  return membership?.instance.season === state.season ? membership.instance : undefined;
}

/** A league round or a finals match: not a trial, a Cup tie or a challenge. */
export function isLeagueMatch(instance: CompetitionInstance, fixture: CompetitionFixture): boolean {
  const kind = instance.definition.stages.find(stage => stage.id === fixture.stageId)?.kind;
  return kind === 'league' || kind === 'knockout';
}

/** The result came from a match that was played. A forfeit or walkover is not. */
export function playedResult(result: CompetitionResult): boolean {
  return result.decider !== 'forfeit';
}
