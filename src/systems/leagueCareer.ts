import type { GameState } from '../core/state';
import { completedLeagueFinal, leagueCloseFacts, leagueHistoryFacts, leagueTitlePrize } from '../data/leagueCareer';
import { competitionLadder } from './competitionCalendar';
import { reconcileMatchIncome } from './matchIncome';
import { creditPlayerPrize } from './competitionRewards';
import { leagueAccessFromClose } from './leagueSelection';
import { LOWER_LEAGUE_TITLE_REP_BONUS, PREMIERSHIP_REP_BONUS, recordSeasonHonours } from './fixtures';
import type { CompetitionWorldMetadata } from '../data/competitionDivisions';
import type { LeagueAccess } from '../data/leagueCareer';
import { applySeasonReputation } from './league';
import { reviewObjectives, sackingReason } from './board';
import { buildCompletedSeasonReview } from './stats';
import { validateInput } from '../core/saveValidation';
import { academySeasonReview } from './academyClub';
import { expireOldBoysDay } from './oldBoysDay';
import { expireSponsorDeal } from './sponsorDeals';
import { championsSeriesResult, isChampionsSeries } from '../data/championsSeries';
import { grantClubGear } from './gear';

/** Reputation a League title is worth (#833): the full premiership bonus in the
 * club's highest unlocked league, half of it (rounded down) in any league below. */
export function leagueTitleReputation(world: CompetitionWorldMetadata, access: readonly LeagueAccess[], leagueId: string): number {
  const rank = (id: string): number => world.divisions.find(d => d.id === id)?.rank ?? 0;
  const highest = Math.max(0, ...access.map(a => rank(a.leagueId)));
  return rank(leagueId) < highest ? LOWER_LEAGUE_TITLE_REP_BONUS : PREMIERSHIP_REP_BONUS;
}

/** Complete the settled final interval without beginning next season. */
export function closeLeagueSeason(state: GameState, previousMissions = state.miniMissions, previousSquad = state.squad): GameState {
  const c = state.competitions; const progress = c?.leagueCareer; const calendar = c?.calendar;
  if (!c?.world || !progress || progress.phase !== 'active' || !calendar || calendar.status !== 'active'
    || state.week !== calendar.slots.length || state.boardLoan.owed !== 0
    || state.history.some(h => h.season === state.season)) return state;
  // The incoming calendar is still one tick behind the just-earned mission receipts.
  // Check the old ledger with the squad before its trait and potential awards. The full closed state below checks the new one at +1.
  if (validateInput({ ...state, squad:previousSquad, miniMissions: previousMissions }, state.version)) return state;
  let close;
  try {close = leagueCloseFacts(c.world, c.instances, state.season, progress.accepted!.startInterval);} catch {return state;}
  if (!c.instances.filter(i => i.season === state.season).every(i => ['completed', 'withdrawn', 'declined'].includes(i.status))) return state;
  const own = close.leagues.find(l => c.instances.find(i => i.id === l.instanceId)?.entrantIds.includes(state.clubId))!;
  const instance = c.instances.find(i => i.id === own.instanceId)!;
  const ladder = competitionLadder(instance);
  const position = own.standings.find(r => r.clubId === state.clubId)!.position;
  const finalStage = [...instance.definition.stages].reverse().find(s => s.kind === 'knockout');
  const played = instance.fixtures.filter(f => f.status === 'completed' && f.result
    && instance.definition.stages.find(s => s.id === f.stageId)?.kind === 'knockout' && (f.homeId === state.clubId || f.awayId === state.clubId));
  const final = completedLeagueFinal(instance);
  const playedGrandFinal = !!final && (final.homeId === state.clubId || final.awayId === state.clubId);
  const outcome = {ladderPosition: position, positions: Object.fromEntries(own.standings.map(r => [r.clubId, r.position])),
    finalsPlayed: played.length, playedGrandFinal, premiership: own.championId === state.clubId};
  // Every saved source-year promise settles before books and sporting facts freeze.
  let next = expireOldBoysDay(expireSponsorDeal(reconcileMatchIncome(state)));
  if (next.cardWeek?.matchBoosters?.length) next = { ...next, cardWeek: { ...next.cardWeek, matchBoosters: [] } };
  if (next.matchIncome.some(r => r.season === state.season && !r.receipt)) return state;
  next = recordSeasonHonours({...next, league: {...next.league, ladder}}, {season: state.season, clubId: state.clubId, ladderPosition: position, championId: own.championId,
      titleReputation: leagueTitleReputation(c.world, progress.access, own.leagueId)});
  const reputation = applySeasonReputation(next.reputation, {ladderPosition: position, clubCount: instance.entrantIds.length,
    finalsWins: played.filter(f => !(f.stageId === finalStage?.id && f.round === finalStage.rounds) && f.result!.winnerId === state.clubId).length,
    playedGrandFinal, premiership: outcome.premiership}).reputation;
  // #692: premiership and playedGrandFinal are part of this review. Reaching the
  // final meets the ladder goal; a League title is never a sacking.
  const board = reviewObjectives({...next, reputation}, outcome);
  next = {...next, reputation: board.reputation, boardPatience: board.patience, objectives: board.objectives,
    ...(board.sacked && !state.sacked ? {sacked: {season: state.season, reason: sackingReason(board)}} : {})};
  // Only titles from earlier seasons decide a repeat or a lower title. The board verdict is unchanged.
  const award = outcome.premiership
    ? leagueTitlePrize(c.world, state.history.flatMap(h => h.season < state.season && h.premiership && h.league ? [h.league.leagueId] : []),
      own.leagueId)
    : undefined;
  const titlePrize = award ? { ...award, prizeBefore: next.finance.find(f => f.season === state.season)?.prize ?? 0 } : undefined;
  if (titlePrize?.amount) next = creditPlayerPrize(next, state.season, titlePrize.amount);
  if (outcome.premiership) next = grantClubGear(next, 'scrumCap');
  const series = championsSeriesResult(c.instances.find(i => i.season === state.season && isChampionsSeries(i)), state.clubId);
  const academy = academySeasonReview(next);
  const review = { ...buildCompletedSeasonReview({season: state.season, reputation: state.reputation}, next),
    ...(academy ? { academy } : {}) };
  const closed: GameState = {...next,
    ...(next.roguelite && !next.roguelite.libraryEarned ? {roguelite: {...next.roguelite, libraryEarned: true}} : {}),
    history: next.history.map(h => h.season === state.season ? {...h, league: {
    ...leagueHistoryFacts(close, instance, own.leagueId, state.clubId), ...(titlePrize ? {titlePrize} : {}),
    ...(series ? {championsSeries: series} : {})}, review} : h),
    competitions: {...c, leagueCareer: {...progress, phase: 'next-season-choice', close,
      access: leagueAccessFromClose(progress, close, c.world, c.instances)},
    calendar: {...calendar, status: 'awaiting-next-season', elapsedIntervals: close.endingInterval}}};
  return validateInput(closed as unknown as Record<string, unknown>, closed.version) ? state : closed;
}
