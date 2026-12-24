// tests/systems/legs.test.ts — a big game stays in a player's legs for a week, less with a Physio Centre.
import { beforeEach, describe, expect, it } from 'vitest';
import { createNewGame, getState, type PlacedFacility } from '../../src/core/state';
import { autoPick, resolveLineup } from '../../src/systems/lineup';
import { afterMatchLegs, HEAVY_LEGS, startingLegs, withStartingLegs } from '../../src/systems/legs';
import { playerMatchSheet } from '../../src/systems/playerMatchSheet';
import type { PlayerBox } from '../../src/sim/events';

const physio = (level: 0 | 1 | 2 | 3): PlacedFacility[] => (level ? [{ id: 'p', defId: 'physioCentre', level, x: 0, y: 0 }] : []);
const at = (week: number, level: 0 | 1 | 2 | 3 = 0, season = 1) => ({ season, week, facilities: physio(level) });
const big = { bigGame: { season: 1, week: 4 } };

describe('startingLegs', () => {
  it('short the week after a big game, fresh after a week off, a new season or a small game', () => {
    expect(startingLegs(at(5), big)).toBe(100 - HEAVY_LEGS.short);
    expect(startingLegs(at(4), big)).toBe(100 - HEAVY_LEGS.short);
    expect(startingLegs(at(6), big)).toBe(100);
    expect(startingLegs(at(5, 0, 2), big)).toBe(100);
    expect(startingLegs(at(5), {})).toBe(100);
  });
  it('the Physio Centre gives back 3, 6 and 9, and never more than he lost', () => {
    expect(([1, 2, 3] as const).map(l => startingLegs(at(5, l), big))).toEqual([94, 97, 100]);
  });
});

describe('after a match', () => {
  beforeEach(() => { createNewGame('Legs', 88); });
  const box = (playerId: string, seconds: number): PlayerBox => ({ teamId: getState().clubId, playerId, seconds }) as PlayerBox;

  it('marks the men who played most of it and clears the rest', () => {
    const squad = getState().squad.map((p, i) => (i === 1 ? { ...p, ...big } : p));
    const [a, b, c] = squad as [typeof squad[number], typeof squad[number], typeof squad[number]];
    // Five men's worth of 480 seconds.
    const players = [box(a.id, 384), box(b.id, 383), box(c.id, 480), box('x', 480), box('y', 480), box('z', 193)];
    const after = afterMatchLegs(squad, { players }, getState().clubId, { season: 1, week: 7 });
    expect(after[0]!.bigGame).toEqual({ season: 1, week: 7 });
    expect(after[1]).not.toHaveProperty('bigGame');
    expect(after[2]!.bigGame).toEqual({ season: 1, week: 7 });
    expect(after[3]).toBe(squad[3]);
  });

  it('the sheet carries it to the tip, and a fresh side\'s sheet is untouched', () => {
    const s = getState();
    const picked = resolveLineup(autoPick(s.squad), s.squad);
    const fresh = playerMatchSheet(s, picked, new Set());
    expect(withStartingLegs(s, fresh)).toEqual(fresh);
    expect(fresh.roster!.every(r => r.startingEnergy === undefined)).toBe(true);
    const id = fresh.roster![0]!.id!;
    const tired = { ...s, squad: s.squad.map(p => (p.id === id ? { ...p, bigGame: { season: s.season, week: s.week } } : p)) };
    const sheet = playerMatchSheet(tired, picked, new Set());
    expect(sheet.roster!.map(r => r.startingEnergy)).toEqual([0.91, undefined, undefined, undefined, undefined]);
  });
});
