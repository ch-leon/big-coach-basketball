import type { GameState, Player } from '../core/state';
import { selectSpecialRecruitV1, type SpecialRecruitSource } from '../content/career/specialRecruitProfiles.v1';
import { hasFixedRecruitIntake } from './playerCareer';

/** Only the transaction that installs a player moves the key to admittedIds. */
export function specialRecruitDraw(state: GameState) {
  const career = state.competitions?.leagueCareer;
  if (!career || !hasFixedRecruitIntake(state)) return { draw: (sample: Player) => sample, reserve: () => false };
  const unavailable = new Set(state.playerPopulation.catalogue?.admittedIds);
  const names = new Set([...state.squad, ...state.freeAgents, ...state.league.clubs.flatMap(club => club.squad ?? [])].map(p => p.name));
  const reserve = (id: string, name: string): boolean => {
    if (unavailable.has(id) || names.has(name)) return false;
    unavailable.add(id);
    names.add(name);
    return true;
  };
  const draw = (sample: Player, source: SpecialRecruitSource, target: number, floor?: number): Player => {
    const player = selectSpecialRecruitV1(sample, source, target, career.scheduleSeed, unavailable, names, floor);
    unavailable.add(player.catalogueId);
    names.add(player.name);
    return player;
  };
  return { draw, reserve };
}
