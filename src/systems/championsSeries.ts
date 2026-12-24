import type { GameState } from '../core/state';
import type { CompetitionInstance } from '../data/competition';
import { buildChampionsSeries, championsSeriesDrawSeed } from '../data/championsSeries';
import { divisionTrialDefinitionId } from '../data/divisions';
import { squadStrength } from './rivals';

export interface ChampionsSeriesInvitation { rivalId: string; rivalName: string }

export function championsSeriesInvitation(state: GameState): ChampionsSeriesInvitation | undefined {
  const competitions = state.competitions;
  const progress = competitions?.leagueCareer;
  const premier = competitions?.world?.divisions.find(d => d.rank === 2);
  if (!premier || progress?.phase !== 'next-season-choice' || progress.close?.season !== state.season) return undefined;
  const title = progress.close.leagues.find(l => l.leagueId === premier.id && l.championId === state.clubId);
  if (!title) return undefined;
  const rivals = title.standings.filter(row => row.clubId !== state.clubId).map(row => {
    const club = state.league.clubs.find(c => c.id === row.clubId)!;
    return { club, position: row.position, strength: squadStrength(club.squad ?? []) };
  }).sort((a, b) => b.strength - a.strength || a.position - b.position);
  const rival = rivals[0]?.club;
  return rival ? { rivalId: rival.id, rivalName: rival.name } : undefined;
}

function pairTrial(trial: CompetitionInstance, homeId: string, awayId: string, replaced: boolean): CompetitionInstance {
  return {
    ...trial, entrantIds: [homeId, awayId], tieOrder: [homeId, awayId],
    status: replaced ? 'withdrawn' : 'scheduled',
    fixtures: [{ ...trial.fixtures[0]!, homeId, awayId, status: replaced ? 'cancelled' : 'scheduled' }],
  };
}

export function scheduleChampionsSeries(state: GameState, invitation: ChampionsSeriesInvitation): GameState {
  const c = state.competitions!;
  const premier = c.instances.find(i => i.id === c.world!.divisions.find(d => d.rank === 2)!.instanceId)!;
  const champion = state.clubId;
  const rival = invitation.rivalId;
  const series = buildChampionsSeries(premier, champion, rival,
    championsSeriesDrawSeed(c.leagueCareer!.scheduleSeed, state.season));
  const trialId = divisionTrialDefinitionId(c.world!.profile.id);
  const trials = c.instances.filter(i => i.season === state.season && i.definition.id === trialId);
  const replacements = new Map<string, CompetitionInstance>();
  // Keep a cancelled template for each replaced date so future rollovers can
  // still rebuild the saved division. Give their two original opponents a trial.
  for (const slot of [1, 4]) {
    const a = trials.find(i => i.fixtures[0]!.slot === slot && i.entrantIds.includes(champion))!;
    const b = trials.find(i => i.fixtures[0]!.slot === slot && i.entrantIds.includes(rival))!;
    replacements.set(a.id, pairTrial(a, champion, rival, true));
    if (a === b) continue;
    const home = a.fixtures[0]!.homeId !== champion;
    const first = a.entrantIds.find(id => id !== champion)!;
    const second = b.entrantIds.find(id => id !== rival)!;
    replacements.set(b.id, pairTrial(b, home ? first : second, home ? second : first, false));
  }
  return { ...state, competitions: { ...c, instances: [...c.instances.map(i => replacements.get(i.id) ?? i), series] } };
}
