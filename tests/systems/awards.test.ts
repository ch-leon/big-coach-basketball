// tests/systems/awards.test.ts — season averages, the league's leaders and its awards (#111).
import { describe, expect, it } from 'vitest';
import type { FloorTally, Player, Position, RivalClub, SeasonStats } from '../../src/core/state';
import type { PlayerBox } from '../../src/sim/events';
import { leaders, leagueMen, seasonAwards, validSeasonAwards } from '../../src/systems/awards';
import { BASE_GAMES, improvement, seasonAverages, startSeason, validSeasonStats } from '../../src/systems/seasonStats';
import { applyMatchStats } from '../../src/systems/stats';
import { leaderBoards } from '../../src/ui/screens/leaders';
import { awardNumbers, clubAwards } from '../../src/ui/screens/awardsNight';

const tally = (games: number, per: Partial<Record<'points' | 'rebounds' | 'assists' | 'steals' | 'blocks', number>>, more: Partial<SeasonStats> = {}): SeasonStats => ({
  season: 2, games, points: 0, rebounds: 0, assists: 0, steals: 0, blocks: 0, threes: 0,
  ...Object.fromEntries(Object.entries(per).map(([k, v]) => [k, v * games])),
  floor: [games, 0, games * 300, 30, 60, 10, 30, 5, 10], ...more,
});
const man = (id: string, position: Position, seasonStats?: SeasonStats, age = 26): Player =>
  ({ id, name: `Man ${id}`, position, age, ...(seasonStats ? { seasonStats } : {}) }) as unknown as Player;
const benched = (games: number, off: number): { floor: FloorTally } => ({ floor: [games, off, games * 200, 1, 2, 0, 0, 0, 0] });

const rival = { id: 'r', name: 'Rivals', colors: ['#000000', '#ffffff'], strength: 60, squad: [
  man('star', 'SF', tally(16, { points: 9, rebounds: 4, assists: 2, steals: 1 }, { base: [1, 16, 150] })),
  man('wall', 'C', tally(16, { points: 3, rebounds: 6, blocks: 2 })),
  man('oneNight', 'PG', tally(2, { points: 20 })),
  man('stale', 'PG', tally(16, { points: 30 }, { season: 1 })),
] } as unknown as RivalClub;
const other = { ...rival, id: 'x', squad: [man('elsewhere', 'PG', tally(16, { points: 40 }))] } as RivalClub;
const state = { clubId: 'player' as const, season: 2, league: { clubs: [{ ...rival, id: 'player', squad: [] }, rival, other], fixtures: [], ladder: [] }, squad: [
  man('kid', 'PG', tally(15, { points: 5, assists: 3 }, { base: [1, 10, 20] }), 19),
  man('sixth', 'SG', tally(14, { points: 6 }, benched(14, 13))),
  man('unused', 'PF'),
] };
const LEAGUE = ['player', 'r'];

describe('a season on record', () => {
  const box = (points: number, starter: boolean): PlayerBox => ({ teamId: 'player', playerId: 'a', name: 'A', position: 'PG', num: 1, starter, seconds: 240, points, shotsMade: 2, shotsTaken: 5, threesMade: 1, threesTaken: 2, freeMade: 0, freeTaken: 0, rebounds: 1, assists: 1, steals: 0, blocks: 0, turnovers: 0, fouls: 0, score: 0 });
  const sheet = { clubId: 'player', roster: [{ id: 'a', name: 'A', position: 'PG' as const }] };
  const play = (squad: Player[], season: number, games: number, points: number, starter = true): Player[] => {
    for (let i = 0; i < games; i++) squad = applyMatchStats(squad, [box(points, starter)], sheet, season);
    return squad;
  };

  it('keeps averages and percentages, and says nothing of shots never tried', () => {
    const a = seasonAverages(play(play([man('a', 'PG')], 1, 2, 5), 1, 1, 8, false)[0]!.seasonStats)!;
    expect(a).toMatchObject({ games: 3, minutes: 4, points: 6, rebounds: 1, shots: 40, threes: 50, frees: null });
    expect(seasonAverages(undefined)).toBeNull();
    expect(play([man('a', 'PG')], 1, 3, 5, false)[0]!.seasonStats!.floor![1]).toBe(3);
  });

  it('measures a man from last season, or from his first games when he had none', () => {
    let squad = play([man('a', 'PG')], 1, BASE_GAMES, 2);
    expect(improvement(squad[0]!.seasonStats!)).toBeNull();
    squad = play(squad, 1, BASE_GAMES, 6);
    expect(improvement(squad[0]!.seasonStats!)).toEqual({ from: 2, to: 6, lastSeason: false });
    squad = play(squad, 2, BASE_GAMES, 9);
    expect(improvement(squad[0]!.seasonStats!)).toEqual({ from: 4, to: 9, lastSeason: true });
    // A season out is not last season.
    expect(startSeason(squad[0]!.seasonStats, 4).base).toBeUndefined();
  });

  it('an older save, with no shooting kept, still reads; a broken one does not', () => {
    const { floor: _floor, ...old } = tally(9, { points: 4 });
    expect(validSeasonStats(old)).toBe(true);
    expect(seasonAverages(old)).toMatchObject({ points: 4, minutes: null, shots: null });
    expect(validSeasonStats({ ...old, floor: [1, 2] })).toBe(false);
    expect(validSeasonStats({ ...old, base: [1, 2, -3] })).toBe(false);
  });
});

describe('league leaders', () => {
  it('ranks both clubs, leaving out too few games, last season and other leagues', () => {
    expect(leaders(leagueMen(state, LEAGUE), 'points').map((m) => m.player.id)).toEqual(['star', 'sixth', 'kid', 'wall']);
    expect(leaders(leagueMen(state, LEAGUE), 'blocks').map((m) => m.player.id)).toEqual(['wall']);
  });

  it('five categories, with the club\'s best man below the leaders when none of them is his', () => {
    const crowd = { ...rival, squad: Array.from({ length: 7 }, (_, i) => man(`c${i}`, 'SG', tally(16, { points: 20 - i }))) } as RivalClub;
    const boards = leaderBoards({ ...state, league: { ...state.league, clubs: [state.league.clubs[0]!, crowd] } }, LEAGUE);
    expect(boards.map((b) => b.kind)).toEqual(['points', 'rebounds', 'assists', 'steals', 'blocks']);
    expect(boards[0]!.rows.map((r) => [r.place, r.man.player.id, r.ours])).toEqual([[1, 'c0', false], [2, 'c1', false], [3, 'c2', false], [4, 'c3', false], [5, 'c4', false], [8, 'sixth', true]]);
  });
});

describe('the awards', () => {
  const awards = seasonAwards(state, LEAGUE)!;
  it('go by the numbers', () => {
    expect(Object.fromEntries(Object.entries(awards.winners).map(([k, w]) => [k, w!.id]))).toEqual({ improved: 'kid', junior: 'kid', bench: 'sixth', defender: 'wall', best: 'star' });
    expect(awards.five.map((w) => [w.position, w.id])).toEqual([['PG', 'kid'], ['SG', 'sixth'], ['SF', 'star'], ['C', 'wall']]);
    expect(validSeasonAwards(JSON.parse(JSON.stringify(awards)))).toBe(true);
    expect(validSeasonAwards({ ...awards, five: [{}] })).toBe(false);
  });
  it('and say which', () => {
    expect(awardNumbers('best', awards.winners.best!)).toBe('9.0 points, 4.0 rebounds, 2.0 assists, 1.0 steals, 0.0 blocks a game');
    expect(awardNumbers('improved', awards.winners.improved!)).toBe('5.0 points a game, up from 2.0 last season');
    expect(awardNumbers('defender', awards.winners.defender!)).toBe('0.0 steals, 2.0 blocks, 6.0 rebounds a game');
    expect(awardNumbers('bench', awards.winners.bench!)).toContain('On the bench at tip-off in 13 of 14');
    expect(clubAwards(awards, 'player')).toBe('Best off the bench: Man sixth · Best junior: Man kid · Most improved: Man kid · Best five: Man kid, Man sixth');
  });
  it('are none before a game is played', () => {
    expect(seasonAwards({ ...state, season: 3 }, LEAGUE)).toBeNull();
  });
});
