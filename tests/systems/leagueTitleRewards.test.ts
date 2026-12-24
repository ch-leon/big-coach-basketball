import { describe, expect, it } from 'vitest';
import { buildNewGameState, type GameState, type SeasonRecord } from '../../src/core/state';
import { leagueTitleRewards, titleRewardsEarnedIn } from '../../src/systems/leagueTitleRewards';
import { competitions, progress } from '../data/leagueCareerFixtures';
import { settleMinorPremiership } from '../../src/systems/minorPremiership';
import { goldLacesSnags } from '../../src/systems/gear';

function career(): GameState {
  const state = buildNewGameState('The Bin Chickens', 954);
  state.competitions = competitions(6, false);
  state.competitions.leagueCareer = progress();
  state.season = 6;
  return state;
}

function recordTitle(state: GameState, season: number, rank: number, winner: string = state.clubId): SeasonRecord {
  const leagueId = state.competitions!.world!.divisions.find(d => d.rank === rank)!.id;
  return {
    season, ladderPosition: 1, premiership: winner === state.clubId,
    league: {
      leagueId, closeId: 'historical-close', instanceId: 'pruned-fixtures', startInterval: 0,
      endingInterval: 25, slotCount: 25, fieldSize: 8, regularRounds: 14, finalsSize: 4, championId: winner,
    },
  };
}

describe('League title rewards', () => {
  it('uses saved titles, recognises the earned season once, and leaves the career untouched', () => {
    const state = career();
    state.history = [recordTitle(state, 5, 2), recordTitle(state, 2, 1), recordTitle(state, 4, 1), recordTitle(state, 3, 2, 'rival')];
    const before = structuredClone(state);
    expect(leagueTitleRewards(state)).toEqual({ pennantSeason: 2, trophySeason: 5 });
    expect(titleRewardsEarnedIn(state, 2).map(item => item.name)).toEqual(['The Milk-Crate Pennant']);
    expect(titleRewardsEarnedIn(state, 4)).toEqual([]);
    expect(titleRewardsEarnedIn(state, 5).map(item => item.name)).toEqual(['The Big Tin Lid']);
    expect(leagueTitleRewards(structuredClone(state))).toEqual(leagueTitleRewards(state));
    expect(state).toEqual(before);
  });

  it('does not award the pennant for a lower title or the trophy for a rival win', () => {
    const state = career();
    state.history = [recordTitle(state, 2, 2, 'rival'), recordTitle(state, 3, 2), recordTitle(state, 4, 1)];
    expect(leagueTitleRewards(state)).toEqual({ trophySeason: 3 });
  });

  it('shows Bluey against its actual Kit Bag receipt, including a legacy award in another tier', () => {
    const state = career();
    state.history = [recordTitle(state, 3, 1)];
    state.clubLoop.gear.owned = [{ gearId: 'scrumCap', source: 'leagueTitle', season: 3, elapsedIntervals: 75 }];
    expect(titleRewardsEarnedIn(state, 3).map(item => item.name)).toEqual(["Old Bluey's Scrum Cap", 'The Milk-Crate Pennant']);
    expect(titleRewardsEarnedIn(state, 4)).toEqual([]);
  });

  it('shows the trophy at the club home after the title, with neither away nor neutral displays', () => {
    const state = career();
    state.history = [recordTitle(state, 5, 2)];
    const instance = state.competitions!.instances.find(i => i.entrantIds.includes(state.clubId))!;
    const fixture = instance.fixtures.find(f => f.homeId === state.clubId)!;
    fixture.neutral = true;
    fixture.neutral = false;
    instance.season = 5;
  });
});

it('earns Gold Laces at the settled ladder finish, independently of the finals title', () => {
  const after = career();
  const instance = after.competitions!.instances.find(i => i.entrantIds.includes(after.clubId))!;
  const rival = instance.entrantIds.find(id => id !== after.clubId)!;
  for (const f of instance.fixtures) {
    f.status = 'completed';
    f.result = { homeScore: f.homeId === after.clubId ? 25 : 0,
      awayScore: f.awayId === after.clubId ? 25 : 0, winnerId: after.clubId, decider: 'score' };
  }
  const before = structuredClone(after);
  before.competitions!.instances.find(i => i.id === instance.id)!.fixtures[1]!.status = 'scheduled';
  expect(settleMinorPremiership(before, before)).toEqual({ state: before });
  const won = settleMinorPremiership(before, after);
  expect(won.celebration).toMatchObject({ unlockedLaces: true, leader: { wins: 2 } });
  expect(won.state.clubLoop.gear.owned).toMatchObject([{ gearId: 'goldLaces', source: 'minorPremiership', season: 6 }]);
  expect(settleMinorPremiership(won.state, won.state)).toEqual({ state: won.state, celebration: undefined });

  const wearer = won.state.squad.find(p => !p.junior)!;
  won.state.clubLoop.gear.worn.goldLaces = { playerId: wearer.id, season: 6, elapsedIntervals: 26 };
  won.state.clubLoop.lastPaidSlot = { season: 6, elapsedIntervals: 27 };
  expect(goldLacesSnags(won.state)).toBe(1);
  wearer.injuredWeeks = 1;
  expect(goldLacesSnags(won.state)).toBe(0);

  for (const f of instance.fixtures) f.result = {
    homeScore: f.homeId === rival ? 25 : 0, awayScore: f.awayId === rival ? 25 : 0,
    winnerId: rival, decider: 'score',
  };
  expect(settleMinorPremiership(before, after)).toEqual({ state: after });
});
