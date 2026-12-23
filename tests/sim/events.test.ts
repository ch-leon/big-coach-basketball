// tests/sim/events.test.ts — mkEvent shape + teamSheet builder aggregation.
import { describe, it, expect } from 'vitest';
import { mkEvent } from '../../src/sim/events';
import { teamSheetFromSquad, teamSheetFromRival } from '../../src/match/league/sheets';
import { makeRng } from '../../src/utils/rng';
import { generatePlayer } from '../../src/data/player';
import { ON_FIELD, STAT_MAX } from '../../src/config';
import type { Player, RivalClub, TraitInstance } from '../../src/core/state';

const COLORS: [string, string] = ['#001122', '#334455'];

function player(overrides: Partial<Player> & { stats?: Partial<Player['stats']> } = {}): Player {
  const rng = makeRng(1);
  const base = generatePlayer(rng);
  return {
    ...base,
    ...overrides,
    stats: { ...base.stats, ...(overrides.stats ?? {}) },
  };
}

describe('mkEvent', () => {
  it('builds a minimal event with rounded t', () => {
    const e = mkEvent(12.7, 'run', 'H');
    expect(e).toEqual({ t: 13, kind: 'run', teamId: 'H' });
  });

  it('spreads only provided extra fields', () => {
    const e = mkEvent(5, 'try', 'A', { player: 'Jones', x: 100, detail: 'good' });
    expect(e).toEqual({ t: 5, kind: 'try', teamId: 'A', player: 'Jones', x: 100, detail: 'good' });
    expect('y' in e).toBe(false);
  });
});

describe('teamSheetFromSquad', () => {
  it('excludes injured players', () => {
    const fitPlayers = Array.from({ length: ON_FIELD }, () =>
      player({ injuredWeeks: 0, stats: { speed: 40, strength: 40, stamina: 40, handling: 40, kicking: 40, footyIQ: 40 }, morale: 50 }),
    );
    // Add injured superstars that would inflate stats if wrongly included.
    const injured = Array.from({ length: 4 }, () =>
      player({ injuredWeeks: 3, stats: { speed: 99, strength: 99, stamina: 99, handling: 99, kicking: 99, footyIQ: 99 }, morale: 50 }),
    );
    const sheet = teamSheetFromSquad([...fitPlayers, ...injured], 'player', 'Sharks', COLORS);
    // All fit players are 40-rated → aggregates should be ~40, nowhere near 99.
    expect(sheet.attack).toBeLessThan(60);
    expect(sheet.defense).toBeLessThan(60);
  });

  it('carries player id and injuryRisk onto roster entries (GitHub #7)', () => {
    const fitPlayers = Array.from({ length: ON_FIELD }, (_, i) =>
      player({
        id: `id-${i}`,
        injuryRisk: 10 + i,
        injuredWeeks: 0,
        stats: { speed: 50, strength: 50, stamina: 50, handling: 50, kicking: 50, footyIQ: 50 },
        morale: 50,
      }),
    );
    const sheet = teamSheetFromSquad(fitPlayers, 'player', 'Sharks', COLORS);
    expect(sheet.roster).toHaveLength(ON_FIELD);
    for (const entry of sheet.roster ?? []) {
      expect(entry.id).toMatch(/^id-/);
      expect(entry.injuryRisk).toBeGreaterThanOrEqual(10);
    }
  });

  it('uses the best ON_FIELD by overall rating', () => {
    const strong = Array.from({ length: ON_FIELD }, () =>
      player({ injuredWeeks: 0, stats: { speed: 80, strength: 80, stamina: 80, handling: 80, kicking: 80, footyIQ: 80 }, morale: 50 }),
    );
    const weak = Array.from({ length: 10 }, () =>
      player({ injuredWeeks: 0, stats: { speed: 20, strength: 20, stamina: 20, handling: 20, kicking: 20, footyIQ: 20 }, morale: 50 }),
    );
    const sheet = teamSheetFromSquad([...weak, ...strong], 'player', 'Sharks', COLORS);
    expect(sheet.roster).toHaveLength(ON_FIELD);
    // Best ON_FIELD are the 80s (morale 50 → no modifier), so aggregates ~80.
    expect(sheet.attack).toBe(80);
    expect(sheet.defense).toBe(80);
  });

  it('rates the side on ability: morale is a match-day read (match/league/morale.ts), not part of the ratings', () => {
    const highMorale = Array.from({ length: ON_FIELD }, () =>
      player({ injuredWeeks: 0, stats: { speed: 60, strength: 60, stamina: 60, handling: 60, kicking: 60, footyIQ: 60 }, morale: 100 }),
    );
    const lowMorale = Array.from({ length: ON_FIELD }, () =>
      player({ injuredWeeks: 0, stats: { speed: 60, strength: 60, stamina: 60, handling: 60, kicking: 60, footyIQ: 60 }, morale: 0 }),
    );
    const hi = teamSheetFromSquad(highMorale, 'player', 'A', COLORS);
    const lo = teamSheetFromSquad(lowMorale, 'player', 'B', COLORS);
    expect(hi.attack).toBe(60);
    expect(lo.attack).toBe(60);
    expect(lo.defense).toBe(60);
  });

  it('clamps aggregates to 1..STAT_MAX', () => {
    const maxed = Array.from({ length: ON_FIELD }, () =>
      player({ injuredWeeks: 0, stats: { speed: 100, strength: 100, stamina: 100, handling: 100, kicking: 100, footyIQ: 100 }, morale: 100 }),
    );
    const sheet = teamSheetFromSquad(maxed, 'player', 'A', COLORS);
    expect(sheet.attack).toBe(STAT_MAX);
    expect(sheet.defense).toBe(STAT_MAX);
    expect(sheet.kicking).toBeLessThanOrEqual(STAT_MAX);
  });

  it('derives kicking from halfback/five-eighth Kicking when present', () => {
    const forwards = Array.from({ length: ON_FIELD - 1 }, () =>
      player({ position: 'prop', injuredWeeks: 0, stats: { speed: 50, strength: 50, stamina: 50, handling: 30, kicking: 30, footyIQ: 50 }, morale: 50 }),
    );
    const half = player({ position: 'halfback', injuredWeeks: 0, stats: { speed: 50, strength: 50, stamina: 50, handling: 10, kicking: 90, footyIQ: 50 }, morale: 50 });
    const sheet = teamSheetFromSquad([...forwards, half], 'player', 'A', COLORS);
    expect(sheet.kicking).toBe(90);
  });

  it('throws when no fit players', () => {
    const allInjured = Array.from({ length: ON_FIELD }, () => player({ injuredWeeks: 2 }));
    expect(() => teamSheetFromSquad(allInjured, 'player', 'A', COLORS)).toThrow('no fit players');
  });

  it('uses all fit players when fewer than ON_FIELD', () => {
    const five = Array.from({ length: 5 }, () =>
      player({ injuredWeeks: 0, stats: { speed: 70, strength: 70, stamina: 70, handling: 70, kicking: 70, footyIQ: 70 }, morale: 50 }),
    );
    const sheet = teamSheetFromSquad(five, 'player', 'A', COLORS);
    expect(sheet.roster).toHaveLength(5);
    expect(sheet.attack).toBe(70);
  });

  it('teamSheetFromSquad carries traits onto roster entries', () => {
    const mk = (i: number, traits: TraitInstance[]): Player => ({
      ceilings: { speed: 100, strength: 100, stamina: 100, handling: 100, kicking: 100, footyIQ: 100 },
      id: `p${i}`, name: `P${i}`, age: 25, position: (['halfback', 'prop'] as const)[i % 2]!,
      stats: { speed: 60, strength: 60, stamina: 60, handling: 60, kicking: 60, footyIQ: 60 },
      morale: 60, injuryRisk: 20, injuredWeeks: 0, traits, wage: 1000, contractWeeks: 10,
    });
    const squad = [mk(0, [{ id: 'finisher', level: 1 }, { id: 'hitman', level: 1 }]), mk(1, [])];
    const s = teamSheetFromSquad(squad, 'P', 'P', ['#000', '#fff']);
    expect(s.roster!.find((r) => r.name === 'P0')!.traits).toEqual([{ id: 'finisher', level: 1 }, { id: 'hitman', level: 1 }]);
    expect(s.roster!.find((r) => r.name === 'P1')!.traits).toBeUndefined();
  });
});

describe('teamSheetFromRival', () => {
  const rival: RivalClub = { id: 'club-x', name: 'Titans', colors: ['#abc', '#def'], strength: 60 };

  it('derives all four aggregates near strength (±5)', () => {
    const sheet = teamSheetFromRival(rival);
    for (const v of [sheet.attack, sheet.defense, sheet.kicking, sheet.fitness]) {
      expect(v).toBeGreaterThanOrEqual(55);
      expect(v).toBeLessThanOrEqual(65);
    }
    expect(sheet.colors).toEqual(['#abc', '#def']);
  });

  it('is deterministic per clubId', () => {
    expect(teamSheetFromRival(rival)).toEqual(teamSheetFromRival(rival));
  });

  it('clamps to 1..100 for extreme strengths', () => {
    const weak = teamSheetFromRival({ id: 'w', name: 'W', colors: ['#000', '#fff'], strength: 2 });
    const strong = teamSheetFromRival({ id: 's', name: 'S', colors: ['#000', '#fff'], strength: 99 });
    for (const v of [weak.attack, weak.defense, weak.kicking, weak.fitness]) {
      expect(v).toBeGreaterThanOrEqual(1);
    }
    for (const v of [strong.attack, strong.defense, strong.kicking, strong.fitness]) {
      expect(v).toBeLessThanOrEqual(100);
    }
  });
});
