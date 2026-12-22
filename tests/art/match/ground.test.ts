// #824: the match-day ground follows the save. Home uses the buildings and the
// gate; away uses the home club's league. The same save draws the same ground.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { buildNewGameState, type Fixture, type GameState } from '../../../src/core/state';
import { awayGround, groundForMatch } from '../../../src/art/match/ground';
import { homeGate } from '../../../src/systems/economy';
import { ECON } from '../../../src/config';
import { closedGatesFlag } from '../../../src/data/events';
import { crowdSeats, standProfile } from '../../../src/art/match/stadium';
import { fixtureArtKey } from '../../../src/art/match/fixtureArt';
import { kitFromColors } from '../../../src/art/match/kit';

const home: Fixture = { round: 1, homeId: 'player', awayId: 'rival-reapers' };
const away: Fixture = { round: 1, homeId: 'rival-reapers', awayId: 'player' };
const kitA = kitFromColors(['#1e3a8a', '#facc15'], 'player');
const kitB = kitFromColors(['#7f1d1d', '#f5f5f5'], 'rival-reapers');

function withLeague(state: GameState, hostId: string, rank: 0 | 1 | 2, neutralId?: string): GameState {
  const fixtures = neutralId ? [{ id: neutralId, neutral: true }] : [];
  return {
    ...state,
    competitions: {
      schemaVersion: 1,
      instances: [{ id: 'div-i', entrantIds: [hostId], fixtures }],
      world: {
        profile: { id: 't', version: 1, pack: 'au', startingDivisionId: 'div' },
        divisions: [{ id: 'div', name: 'League', rank, ratingMean: 50, instanceId: 'div-i' }],
      },
    },
  } as GameState;
}

describe('the match-day ground (#824)', () => {
  it('a home hill fills in proportion to the gate, and a stand, board and canteen show on the ground', () => {
    const state = buildNewGameState('Hill FC', 4);
    const bare = groundForMatch(state, home);
    const gate = homeGate(state, home);
    expect(bare).toMatchObject({ stand: 0, sponsor: 0, canteen: 0 });
    expect(gate.capacity).toBe(ECON.CAPACITY[0]);
    expect(bare.fill).toBeCloseTo(gate.attendance / gate.capacity, 5);
    expect(bare.fill).toBeGreaterThan(0);
    expect(bare.fill).toBeLessThan(1);

    const built: GameState = {
      ...state,
      facilities: [
        { id: 'g', defId: 'grandstand', level: 3, x: 0, y: 0 },
        { id: 's', defId: 'sponsorBoard', level: 2, x: 2, y: 0 },
        { id: 'c', defId: 'canteen', level: 1, x: 4, y: 0 },
      ],
    };
    const stand = groundForMatch(built, home);
    const bigger = homeGate(built, home);
    expect(stand).toMatchObject({ stand: 3, sponsor: 2, canteen: 1 });
    expect(bigger.capacity).toBe(ECON.CAPACITY[3]);
    expect(stand.fill).toBeCloseTo(bigger.attendance / bigger.capacity, 5);
    expect(stand.fill).toBeLessThan(bare.fill);
    const reloaded = groundForMatch(JSON.parse(JSON.stringify(built)) as GameState, home);
    expect(reloaded).toEqual(stand);
  });

  it('an away ground follows the home club’s league, not what the player has built', () => {
    const state = buildNewGameState('Travellers', 9);
    state.facilities = [{ id: 'g', defId: 'grandstand', level: 1, x: 0, y: 0 }];
    expect(groundForMatch(state, away)).toEqual(awayGround('premier'));
    expect(groundForMatch(withLeague(state, 'rival-local', 0), { ...away, homeId: 'rival-local' })).toEqual(awayGround('local'));
    expect(groundForMatch(withLeague(state, 'rival-champ', 1), { ...away, homeId: 'rival-champ' })).toEqual(awayGround('championship'));
    expect(awayGround('local').stand).toBeLessThan(awayGround('championship').stand);
    expect(awayGround('championship').stand).toBeLessThan(awayGround('premier').stand);
  });

  it('a neutral venue does not wear the player’s grandstand', () => {
    const state = buildNewGameState('Neutrals', 3);
    state.facilities = [
      { id: 'g', defId: 'grandstand', level: 3, x: 0, y: 0 },
      { id: 'c', defId: 'canteen', level: 3, x: 2, y: 0 },
    ];
    const fixture: Fixture = { id: 'final', competitionId: 'div-i', round: 20, homeId: 'player', awayId: 'rival-reapers' };
    const ground = groundForMatch(withLeague(state, 'player', 0, 'final'), fixture);
    expect(ground).toEqual(awayGround('local'));
  });
});

describe('the match-day ground at every level (#824)', () => {
  const levels = [0, 1, 2, 3] as const;
  const withStand = (state: GameState, level: 0 | 1 | 2 | 3, sponsor = 0, canteen = 0): GameState => ({
    ...state,
    facilities: [
      ...(level ? [{ id: 'g', defId: 'grandstand' as const, level, x: 0, y: 0 }] : []),
      ...(sponsor ? [{ id: 's', defId: 'sponsorBoard' as const, level: sponsor as 1 | 2 | 3, x: 2, y: 0 }] : []),
      ...(canteen ? [{ id: 'c', defId: 'canteen' as const, level: canteen as 1 | 2 | 3, x: 4, y: 0 }] : []),
    ],
  });

  it('each Grandstand level is its own stand, seats and painting, filled by the gate against capacity', () => {
    const state = buildNewGameState('Levels', 5);
    const grounds = levels.map((n) => groundForMatch(withStand(state, n), home));
    grounds.forEach((g, n) => {
      const gate = homeGate(withStand(state, n as 0 | 1 | 2 | 3), home);
      expect(g.stand).toBe(n);
      expect(gate.capacity).toBe(ECON.CAPACITY[n]);
      expect(g.fill).toBeCloseTo(gate.attendance / gate.capacity, 5);
    });
    const tiers = grounds.map((g) => standProfile(g).tiers);
    expect(tiers).toEqual([...tiers].sort((a, b) => a - b));
    expect(new Set(tiers).size).toBe(4);
    // The same supporters spread over a bigger ground: fewer per seat as it grows.
    expect(grounds.map((g) => g.fill)).toEqual([...grounds.map((g) => g.fill)].sort((a, b) => b - a));
    expect(new Set(grounds.map((g) => fixtureArtKey(0, { home: kitA, away: kitB }, g))).size).toBe(4);
    // At a full house each bigger stand seats more people.
    const full = levels.map((n) => crowdSeats({ ...grounds[n]!, fill: 1 }).length);
    expect(full).toEqual([...full].sort((a, b) => a - b));
    expect(new Set(full).size).toBe(4);
  });

  it('the crowd follows the gate: a sell-out fills the seats, closed gates empty them', () => {
    const state = withStand(buildNewGameState('Gates', 6), 0);
    const sellOut = { ...state, reputation: 100 };
    expect(homeGate(sellOut, home).soldOut).toBe(true);
    expect(groundForMatch(sellOut, home).fill).toBe(1);
    const closed: GameState = { ...state, eventDeck: { ...state.eventDeck, flags: [...state.eventDeck.flags, closedGatesFlag(state.season, home.round)] } };
    expect(homeGate(closed, home).attendance).toBe(0);
    const empty = groundForMatch(closed, home);
    expect(empty.fill).toBe(0);
    const usual = groundForMatch(state, home);
    expect(crowdSeats(empty).length).toBeLessThan(crowdSeats(usual).length);
    expect(crowdSeats(usual).length).toBeLessThan(crowdSeats(groundForMatch(sellOut, home)).length);
  });

  it('the Sponsor Board and the Canteen show at their own levels, apart from the stand', () => {
    const state = buildNewGameState('Signs', 7);
    for (const n of [1, 2, 3] as const) {
      expect(groundForMatch(withStand(state, 0, n, 0), home)).toMatchObject({ stand: 0, sponsor: n, canteen: 0 });
      expect(groundForMatch(withStand(state, 0, 0, n), home)).toMatchObject({ stand: 0, sponsor: 0, canteen: n });
    }
    const keys = [withStand(state, 2), withStand(state, 2, 3), withStand(state, 2, 0, 3)]
      .map((s) => fixtureArtKey(0, { home: kitA, away: kitB }, groundForMatch(s, home)));
    expect(new Set(keys).size).toBe(3);
  });

  it('away grounds differ by the host’s league, and are painted differently', () => {
    const state = buildNewGameState('Tourists', 8);
    const tiers = (['local', 'championship', 'premier'] as const).map(awayGround);
    expect(new Set(tiers.map((g) => fixtureArtKey(0, { home: kitA, away: kitB }, g))).size).toBe(3);
    expect(standProfile(tiers[0]).tiers).toBeLessThan(standProfile(tiers[2]).tiers);
    expect(crowdSeats(tiers[0]).length).toBeLessThan(crowdSeats(tiers[2]).length);
    // The player's own buildings never travel.
    expect(groundForMatch(withStand(state, 3, 3, 3), away)).toEqual(groundForMatch(state, away));
  });

  it('reads the save without changing it or rolling a die, so match results stay put', () => {
    const state = withStand(buildNewGameState('Same Seed', 11), 2, 1, 3);
    const before = JSON.stringify(state);
    const random = vi.spyOn(Math, 'random');
    try {
      const first = groundForMatch(state, home);
      expect(groundForMatch(state, home)).toEqual(first);
      expect(groundForMatch(JSON.parse(before) as GameState, home)).toEqual(first);
      groundForMatch(state, away);
      expect(random).not.toHaveBeenCalled();
    } finally {
      random.mockRestore();
    }
    expect(JSON.stringify(state)).toBe(before);
  });

  it('the match sim never imports the ground', () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));
    const sim = [...files('src/sim'), ...files('src/match')];
    expect(sim.length).toBeGreaterThan(0);
    for (const f of sim) expect(readFileSync(f, 'utf8'), f).not.toMatch(/art\/match\/(ground|stadium)'/);
  });
});
