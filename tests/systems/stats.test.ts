import { describe, it, expect } from 'vitest';
import { foldBox, playerOfTheMatch, applyMatchStats, topScorer, applyTenure, addPotm, potmSummary } from '../../src/systems/stats';
import { createNewGame } from '../../src/core/state';
import { playerBox } from '../helpers/result';

const log = [
  playerBox({ teamId: 'player', name: 'Ann', points: 22, rebounds: 3, assists: 4, threesMade: 2, score: 25, best: true }),
  playerBox({ teamId: 'player', name: 'Bob', points: 6, rebounds: 9, steals: 1, blocks: 2, starter: false, score: 12 }),
  playerBox({ teamId: 'rival', name: 'Zed', points: 18, score: 17 }),
];
const ann = { points: 22, rebounds: 3, assists: 4, steals: 0, blocks: 0, threes: 2 };
const bob = { points: 6, rebounds: 9, assists: 0, steals: 1, blocks: 2, threes: 0 };

describe('foldBox', () => {
  it('gives each man on the sheet his own line, and leaves the other side out', () => {
    const sheet = { clubId: 'player', roster: [{ id: 'a', name: 'Ann', position: 'C' as const }, { id: 'b', name: 'Bob', position: 'SF' as const }] };
    expect(foldBox(log, sheet)).toEqual(new Map([['a', { games: 0, ...ann }], ['b', { games: 0, ...bob }]]));
  });
});

describe('playerOfTheMatch', () => {
  it('is the man the match picked, and nobody when nobody played', () => {
    expect(playerOfTheMatch({ players: log })).toEqual({ name: 'Ann', teamId: 'player', score: 25, points: 22, rebounds: 3, assists: 4 });
    expect(playerOfTheMatch({ players: [] })).toBeNull();
  });
});

describe('applyMatchStats / tenure', () => {
  it('gives a line only to players on the frozen sheet, including the bench', () => {
    const [starter, bench, absent] = createNewGame('T', 1).squad.slice(0, 3).map((p, i) => ({ ...p, name: i === 0 ? 'Ann' : 'Bob' }));
    const out = applyMatchStats([absent!, starter!, bench!], log, { clubId: 'player', roster: [starter!], bench: [bench!] }, 1);
    expect(out[0]).toBe(absent);
    expect(out[1]!.career).toEqual({ games: 1, ...ann });
    expect(out[2]!.career).toEqual({ games: 1, ...bob });
  });

  it('no game for a man who never got on the floor', () => {
    const [p] = createNewGame('T', 1).squad.map((x) => ({ ...x, name: 'Ann' }));
    const sat = [playerBox({ teamId: 'player', name: 'Ann', seconds: 0, starter: false })];
    expect(applyMatchStats([p!], sat, { clubId: 'player', roster: [], bench: [p!] }, 1)[0]).toBe(p);
  });

  it('adds career and season tallies; legend after 3 seasons', () => {
    const squad = createNewGame('T', 1).squad.slice(0, 2).map((p, i) => ({ ...p, name: ['Ann', 'Bob'][i]! }));
    const sheet = { clubId: 'player', roster: [squad[0]!], bench: [squad[1]!] };
    const out = applyMatchStats(applyMatchStats(squad, log, sheet, 1), log, sheet, 1);
    expect(out[0]!.career).toMatchObject({ games: 2, points: 44, threes: 4 });
    expect(out[0]!.seasonStats).toMatchObject({ season: 1, games: 2, points: 44 });
    expect(applyMatchStats(out, log, sheet, 2)[0]!.seasonStats).toMatchObject({ season: 2, games: 1, points: 22 });
    expect(topScorer(out, 1)).toEqual({ name: 'Ann', points: 44 });
    expect(topScorer(out, 2)).toBeUndefined();
    const stamped = applyTenure(out, 1, 2);
    expect(stamped[0]!.joinedSeason).toBe(1);
    expect(stamped[0]!.traits.map((t) => t.id)).not.toContain('clubLegend');
    expect(applyTenure(stamped, 3, 4)[0]!.traits.map((t) => t.id)).toContain('clubLegend');
  });
});

it('matches by ID on the frozen side, and never substitutes a name for an explicit ID', () => {
  const player = { id: 'p', name: 'Alex', position: 'C' as const };
  const own = { clubId: 'player', roster: [player], bench: [{ ...player, id: 'bench' }] };
  const players = [
    playerBox({ teamId: 'player', name: 'Alex', points: 1 }), // two men of that name: nobody's
    playerBox({ teamId: 'player', name: 'Alex', playerId: 'unknown', points: 2 }),
    playerBox({ teamId: 'player', name: 'Display from tip-off', playerId: 'p', points: 3 }),
    playerBox({ teamId: 'player', name: 'Alex', playerId: 'bench', points: 4 }),
    playerBox({ teamId: 'rival', name: 'Alex', playerId: 'p', points: 5 }),
  ];
  expect([...foldBox(players, own)].map(([id, t]) => [id, t.points])).toEqual([['p', 3], ['bench', 4]]);
  expect(foldBox(players, { clubId: 'rival', roster: [player] }).get('p')?.points).toBe(5);
});

it('keeps the season awards of namesakes separate and reads historical name counts', () => {
  const old = { season: 1, counts: { 'Legacy Alex': 2 } };
  const first = addPotm(old, 1, 'Alex', 'starter');
  const second = addPotm(first, 1, 'Alex', 'bench');
  const third = addPotm(second, 1, 'Alex', 'starter');
  expect(third.byPlayer).toEqual({ starter: { name: 'Alex', count: 2 }, bench: { name: 'Alex', count: 1 } });
  expect(potmSummary(third, 1)).toEqual({ total: 5, best: { name: 'Alex', count: 2 } });
  expect(potmSummary(old, 1)).toEqual({ total: 2, best: { name: 'Legacy Alex', count: 2 } });
});
