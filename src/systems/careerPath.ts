import type { GameState } from '../core/state';
import { CHAMPIONS_SERIES_NAME, championsSeriesResult, isChampionsSeries } from '../data/championsSeries';
import { divisionForClub } from '../data/competitionDivisions';
import { leagueTitlePrize } from '../data/leagueCareer';
import { championsSeriesInvitation } from './championsSeries';

/** Read the club's next step and its past finish from the existing competition records. */
export function careerPath(state: GameState) {
  const c = state.competitions;
  const progress = c?.leagueCareer;
  if (!c?.world || !progress) return;
  const divisions = [...c.world.divisions].sort((a, b) => a.rank - b.rank);
  const membership = divisionForClub(c.world, c.instances, state.clubId);
  const premier = divisions[divisions.length - 1];
  if (!membership || !premier) return;
  const { division, instance } = membership;
  const access = new Set(progress.access.map(a => a.leagueId));
  const choosing = progress.phase !== 'active';
  const hasFinals = instance.definition.format.kind === 'league' && instance.definition.format.finalsSize > 0
    && instance.definition.stages.some(stage => stage.kind === 'knockout' && stage.rounds > 0);
  const higher = divisions.find(d => d.rank === division.rank + 1);
  const earnedDivisions = divisions.filter(d => d.rank > division.rank && access.has(d.id));
  const earned = earnedDivisions[earnedDivisions.length - 1];
  const series = state.cardWeek ? undefined : c.instances.find(i => i.season === state.season
    && i.entrantIds.includes(state.clubId) && isChampionsSeries(i));
  const result = championsSeriesResult(series, state.clubId);
  const rivalId = series?.entrantIds.find(id => id !== state.clubId);
  const rival = state.league.clubs.find(club => club.id === rivalId)?.name ?? rivalId;
  const historicalWin = state.cardWeek ? undefined : state.history.find(row => row.league?.championsSeries?.wins === 2);
  const firstWinSeason = historicalWin?.season ?? (result?.wins === 2 ? state.season : undefined);
  const invitation = championsSeriesInvitation(state);
  const nextGame = series && (series.status === 'active' || series.status === 'scheduled')
    ? series.fixtures.find(f => f.status === 'scheduled' && f.slot !== undefined && f.slot >= state.week) : undefined;
  const steps = divisions.map((d, i) => {
    const currentLeague = progress.phase !== 'initial-choice' && d.id === division.id;
    return { name: d.name, current: currentLeague && !nextGame, detail: currentLeague ? 'Current league' : access.has(d.id)
      ? (i === 0 ? 'Available' : 'Unlocked permanently') : `Win ${divisions[i - 1]?.name ?? d.name} finals` };
  });
  const wins = series?.fixtures.filter(f => f.result?.winnerId === state.clubId).length ?? 0;
  const losses = series?.fixtures.filter(f => f.result?.winnerId === rivalId && f.result).length ?? 0;
  const tally = `${wins}–${losses}`;
  let seriesLine: string | undefined;
  if (rival && nextGame) {
    const venue = nextGame.homeId === state.clubId ? 'home' : 'away';
    seriesLine = `v ${rival} · ${tally} · Game ${nextGame.round}, Week ${nextGame.slot} ${venue}`;
  } else if (rival && result) {
    seriesLine = `${result.wins === 2 ? 'Won' : 'Lost'} ${tally} v ${rival}`;
  }
  if (!state.cardWeek) {
    const detail = nextGame ? (wins + losses > 0 ? 'Series in progress' : 'Series scheduled')
      : invitation ? 'Invitation ready' : firstWinSeason !== undefined
      ? `First won in Season ${firstWinSeason}` : `Win ${premier.name} finals`;
    steps.push({ name: CHAMPIONS_SERIES_NAME, current: !!nextGame, detail });
  }

  let next: string;
  if (state.sacked) next = 'Career ended at this club.';
  else if (invitation) next = `Confirm ${premier.name} to play ${invitation.rivalName} next preseason.`;
  else if (nextGame) next = `Series Game ${nextGame.round} · Week ${nextGame.slot}`;
  else if (result?.losses === 2 && !choosing) next = `Win ${premier.name} finals for another try.`;
  else if (choosing) next = progress.phase === 'initial-choice' ? `Choose ${division.name} to start.`
    : earned ? `${earned.name} unlocked. Choose it for next season.` : 'Choose a league for next season.';
  else if (firstWinSeason !== undefined) next = 'Champions Series won. View the result in History.';
  else if (earned) next = `${earned.name} unlocked. Choose it at season end.`;
  else if (!hasFinals) next = 'No finals this season.';
  else next = higher ? `Win the ${division.name} finals title to unlock ${higher.name} permanently.`
    : state.cardWeek ? `Win ${division.name} finals.` : `Win ${division.name} finals to earn a Series invitation.`;

  const prize = progress.phase === 'active' && instance.status !== 'completed' && hasFinals
    ? leagueTitlePrize(c.world, state.history.flatMap(h => h.season < state.season && h.premiership && h.league
      ? [h.league.leagueId] : []), division.id) : undefined;
  return { steps, next, seriesLine, seriesInPlay: !!nextGame, firstWinSeason, prize };
}
