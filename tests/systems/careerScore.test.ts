import { expect, it } from 'vitest';
import { createNewGame, type GameState } from '../../src/core/state';
import { careerScore, settleCareerCompletion } from '../../src/systems/careerScore';
import { competitions } from '../data/leagueCareerFixtures';

it('counts only new highest titles and the club’s settled honours before the winning preseason', () => {
  const state = createNewGame('Climbers', 573);
  state.competitions = competitions();
  const divisions = state.competitions.world!.divisions;
  state.season = 7;
  state.history = [0, 1, 0, 1, 2, 2, 2].map((rank, index) => ({
    season: index + 1, premiership: true, league: { leagueId: divisions[rank].id },
  })) as GameState['history'];
  state.competitionRewards = ['player', 'rival'].map(clubId => ({
    season: 2, definitionId: 'au:open-cup', status: 'settled', receipts: [{ kind: 'honour', clubId }],
  })) as GameState['competitionRewards'];
  state.competitions.individualChallenges = ['showground', 'invitational', 'invitational'].map((editionId, i) => ({
    season: i + 1, editionId, clubId: 'player', status: 'completed', award: { honour: i === 2 ? null : 'Won' },
  })) as NonNullable<typeof state.competitions.individualChallenges>;
  expect(careerScore(state)).toEqual({ titles: 3, cups: 1, breakTheLine: 1, invitational: 1, sweep: 0,
    base: 8000, honours: 400, difficulty: 'normal', bonus: 100, score: 8500 });
  state.competitionRewards = Array.from({ length: 10 }, (_, i) => ({ ...state.competitionRewards[0], season: i + 1 }));
  state.settings.difficulty = 'hard';
  expect(careerScore(state, 12, 0)).toMatchObject({ cups: 1, honours: 400, sweep: 50, bonus: 200, score: 3650 });
  expect(careerScore(state, 12, 1)).toMatchObject({ sweep: 0, score: 3600 });
});

it('always rewards a faster finish, even after a hundred seasons', () => {
  const state = createNewGame('Climbers', 573);
  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    state.settings.difficulty = difficulty;
    for (const n of [4, 10, 11, 100, 101, 200])
      expect(careerScore(state, n).score - careerScore(state, n + 1).score).toBe(1000);
  }
  expect(settleCareerCompletion(state, state)).toBe(state);
});
