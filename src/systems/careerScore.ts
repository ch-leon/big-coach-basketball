import type { GameState } from '../core/state';
import { CHAMPIONS_SERIES_WEEKS, championsSeriesResult, isChampionsSeries, type ChampionsSeriesResult } from '../data/championsSeries';

const DIFFICULTY_POINTS = { easy: 0, normal: 100, hard: 200 } as const;
const PAR_SEASON = 5;
const PAR_POINTS = 10_000;
const POINTS_PER_SEASON = 1_000;
const SWEEP_POINTS = 50;
const LEAGUE_TITLE_POINTS = 50;
const OPEN_CUP_POINTS = 100;
const BREAK_THE_LINE_POINTS = 50;
const INVITATIONAL_POINTS = 100;

/** Only pre-finish honours count. All bonuses combined are worth less than one season. */
export function careerScore(state: GameState, season = state.season, seriesLosses?: 0 | 1) {
  const divisions = state.competitions?.world?.divisions ?? [];
  let highest = -1;
  let titles = 0;
  for (const row of state.history) {
    if (row.season >= season || !row.premiership) continue;
    const rank = divisions.find(d => d.id === row.league?.leagueId)?.rank ?? -1;
    if (rank > highest) {
      highest = rank;
      titles++;
    }
  }
  const cupWon = state.competitionRewards.some(r => r.season < season && r.status === 'settled'
    && r.definitionId.endsWith(':open-cup') && r.receipts.some(receipt =>
      receipt.kind === 'honour' && receipt.clubId === state.clubId));
  const wins = state.competitions?.individualChallenges?.filter(c => c.season < season
    && c.clubId === state.clubId && c.status === 'completed' && c.award?.honour) ?? [];
  const cups = Number(cupWon);
  const breakTheLine = Number(wins.some(c => c.editionId === 'showground'));
  const invitational = Number(wins.some(c => c.editionId === 'invitational'));
  const base = PAR_POINTS + POINTS_PER_SEASON * (PAR_SEASON - season);
  const honours = LEAGUE_TITLE_POINTS * titles + OPEN_CUP_POINTS * cups
    + BREAK_THE_LINE_POINTS * breakTheLine + INVITATIONAL_POINTS * invitational;
  const sweep = seriesLosses === 0 ? SWEEP_POINTS : 0;
  const difficulty = state.settings.difficulty;
  const bonus = DIFFICULTY_POINTS[difficulty];
  return { titles, cups, breakTheLine, invitational, base, honours, sweep, difficulty, bonus, score: base + honours + sweep + bonus };
}

export type CareerCompletion = ReturnType<typeof careerScore> & {
  season: number;
  week: number;
  rivalId: string;
  seriesLosses: 0 | 1;
};

function winningResult(state: GameState): ChampionsSeriesResult | undefined {
  const series = state.competitions?.instances.find(i => i.season === state.season && isChampionsSeries(i));
  return championsSeriesResult(series, state.clubId);
}

function completionFromResult(state: GameState, season: number, result: ChampionsSeriesResult | undefined): CareerCompletion | undefined {
  if (!result || result.wins !== 2 || (result.losses !== 0 && result.losses !== 1)) return undefined;
  const { rivalId, losses } = result;
  return {
    season, week: CHAMPIONS_SERIES_WEEKS[losses + 1]!, rivalId, seriesLosses: losses,
    ...careerScore(state, season, losses),
  };
}

/** Award at settlement, before publishing the next week. */
export function settleCareerCompletion(before: GameState, state: GameState): GameState {
  if (!state.competitions?.leagueCareer || state.cardWeek || state.careerCompletion || winningResult(before)?.wins === 2) return state;
  const completion = completionFromResult(state, state.season, winningResult(state));
  return completion?.week === state.week ? { ...state, careerCompletion: completion } : state;
}

function firstSavedCompletion(state: GameState): CareerCompletion | undefined {
  if (!state.competitions?.leagueCareer || state.cardWeek) return undefined;
  const first = state.history.find(row => row.league?.championsSeries?.wins === 2);
  if (first) return completionFromResult(state, first.season, first.league?.championsSeries);
  const current = completionFromResult(state, state.season, winningResult(state));
  return current && current.week < state.week ? current : undefined;
}

/** Older saves already carry the Series result and the durable pre-finish honours. */
export function backfillCareerCompletion(state: GameState): GameState {
  if (state.careerCompletion) return state;
  const completion = firstSavedCompletion(state);
  return completion ? { ...state, careerCompletion: completion } : state;
}

export function validCareerCompletion(state: GameState): boolean {
  const saved = state.careerCompletion;
  if (saved === undefined) return true;
  const expected = firstSavedCompletion(state);
  return !!expected && Number.isSafeInteger(saved.score)
    && Object.keys(saved).length === Object.keys(expected).length
    && (Object.keys(expected) as (keyof CareerCompletion)[]).every(key => saved[key] === expected[key]);
}
