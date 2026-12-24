import { describe, expect, it } from 'vitest';
import type { Player, Position } from '../../src/core/state';
import { generatePlayerAround } from '../../src/data/player';
import { autoPick, describeFills, effectiveRating, LINEUP_SLOTS, resolveLineup } from '../../src/systems/lineup';
import { makeRng } from '../../src/utils/rng';

function player(name: string, position: Position, rating: number): Player {
  return {
    ...generatePlayerAround(makeRng(15838), rating, { position }),
    id: name, name, injuredWeeks: 0,
    stats: { speed: rating, strength: rating, stamina: rating, handling: rating, shooting: rating, hoopsIQ: rating },
  };
}

function side(bench: Player[], reserves: Player[] = []) {
  const five = LINEUP_SLOTS.map((pos, i) => player(pos === 'C' ? 'Barrow' : 'Starter' + i, pos, 75));
  const lineup = { ...autoPick(five), bench: bench.map((p) => p.id) };
  five[4]!.injuredWeeks = 1;
  return { lineup, squad: [...five, ...bench, ...reserves] };
}

describe('day-of cover (#1333)', () => {
  const wolstenby = player('Wolstenby', 'PG', 60);
  const bombscombe = player('Bombscombe', 'C', 51);

  it('starts the better reserve centre, keeps the coach’s bench and names the cover', () => {
    const bench = [wolstenby, player('A', 'SG', 55), player('B', 'SF', 56), player('C', 'PG', 59)];
    const { lineup, squad } = side(bench, [bombscombe]);
    expect(effectiveRating(wolstenby, 'C')).toBe(48);
    expect(effectiveRating(bombscombe, 'C')).toBe(51);
    const r = resolveLineup(lineup, squad);
    expect(r.starters[4]).toBe(bombscombe);
    expect(r.bench).toEqual(bench);
    expect(r.changed).toBe(false);
    expect(r.lineup).toBe(lineup);
    expect(r.lineup.starters[4]).toBe('Barrow');
    expect(describeFills(r.fills)).toBe('Lineup: Bombscombe fills in at centre for the injured Barrow.');
  });

  it('breaks an effective rating tie in favour of the bench even against a higher overall', () => {
    const benchCentre = player('Z', 'C', 48);
    const { lineup, squad } = side([benchCentre], [wolstenby]);
    const r = resolveLineup(lineup, squad);
    expect(r.starters[4]).toBe(benchCentre);
    expect(r.bench).toEqual([wolstenby]);
  });

  it('keeps the specialist for the slot that needs him and reports fills in slot order', () => {
    const centre = player('Centre', 'C', 70);
    const point = player('Point', 'PG', 55);
    const { lineup, squad } = side([centre, point]);
    squad[0]!.injuredWeeks = 1;
    // The centre would win the earlier point guard slot 56 to 55.
    const r = resolveLineup(lineup, squad);
    expect(r.starters[0]).toBe(point);
    expect(r.starters[4]).toBe(centre);
    expect(r.fills.map((f) => f.slot)).toEqual([0, 4]);
  });

  it('uses the best bench cover and leaves the other players in order with no reserves', () => {
    const other = player('Other', 'SG', 59);
    const { lineup, squad } = side([wolstenby, bombscombe, other]);
    const r = resolveLineup(lineup, squad);
    expect(r.starters[4]).toBe(bombscombe);
    expect(r.bench).toEqual([wolstenby, other]);
    expect(r.lineup).toBe(lineup);
  });

  it('breaks ties by overall, id and slot consistently across calls and squad order', () => {
    const { lineup, squad } = side([], [player('Z', 'SF', 60), player('A', 'SF', 60), player('B', 'SG', 55)]);
    squad[4]!.injuredWeeks = 0;
    squad[1]!.injuredWeeks = squad[2]!.injuredWeeks = 1;
    const r = resolveLineup(lineup, squad);
    expect(r.fills.map((f) => f.player.id)).toEqual(['A', 'Z']);
    expect(resolveLineup(lineup, squad)).toEqual(r);
    expect(resolveLineup(lineup, [...squad].reverse())).toEqual(r);
  });

  it('saves the reserve replacing a departed centre and tops up the bench without him', () => {
    const extra = player('Extra', 'SF', 56);
    const { lineup, squad } = side([wolstenby], [bombscombe, extra]);
    const r = resolveLineup(lineup, squad.filter((p) => p.id !== 'Barrow'));
    expect(r.fills[0]).toMatchObject({ why: 'gone', player: bombscombe });
    expect(r.changed).toBe(true);
    expect(r.lineup.starters[4]).toBe(bombscombe.id);
    expect(r.bench).toEqual([wolstenby, extra]);
    expect(r.lineup.bench).toEqual([wolstenby.id, extra.id]);
  });

  it('never spends a point of fit to prefer a selected bench player', () => {
    const bench = player('Bench', 'C', 48);
    const reserve = player('Reserve', 'C', 49);
    const { lineup, squad } = side([bench], [reserve]);
    expect(resolveLineup(lineup, squad).starters[4]).toBe(reserve);
  });

  it('prefers selected bench players only after the combined fit ties', () => {
    const bench = player('Z', 'C', 70);
    const { lineup, squad } = side([bench], [player('A', 'C', 70), player('B', 'C', 70)]);
    squad[0]!.injuredWeeks = 1;
    const r = resolveLineup(lineup, squad);
    expect(r.fills.map(f => f.player.id).sort()).toEqual(['A', 'Z']);
    expect(resolveLineup(lineup, [...squad].reverse())).toEqual(r);
  });

  it('puts insufficient cover where it fits best and leaves a stable empty slot', () => {
    const centre = player('Only cover', 'C', 70);
    const { lineup, squad } = side([centre]);
    squad[0]!.injuredWeeks = 1;
    const r = resolveLineup(lineup, squad);
    expect(r.starters[0]).toBeNull();
    expect(r.starters[4]).toBe(centre);
    expect(r.starters.filter(Boolean)).toHaveLength(4);
    expect(resolveLineup(lineup, [...squad].reverse())).toEqual(r);
    expect(resolveLineup(lineup, squad.filter(p => p !== centre)).starters.filter(Boolean)).toHaveLength(3);
  });

  it('uses slot order when insufficient cover has exactly equal fit', () => {
    const cover = player('Only cover', 'SF', 70);
    const { lineup, squad } = side([cover]);
    squad[4]!.injuredWeeks = 0;
    squad[1]!.injuredWeeks = squad[2]!.injuredWeeks = 1;
    const r = resolveLineup(lineup, squad);
    expect(r.starters[1]).toBe(cover);
    expect(r.starters[2]).toBeNull();
    expect(resolveLineup(lineup, [...squad].reverse())).toEqual(r);
  });

  it('handles all five vacancies and a large pool without permuting every side', () => {
    const specialists = LINEUP_SLOTS.map((pos, i) => player('Cover' + i, pos, 80));
    const reserves = Array.from({ length: 40 }, (_, i) => player('Reserve' + i, LINEUP_SLOTS[i % 5], 60));
    const { lineup, squad } = side([], [...specialists, ...reserves]);
    for (const p of squad.slice(0, 5)) p.injuredWeeks = 1;
    const r = resolveLineup(lineup, squad);
    expect(r.starters.map(p => p!.id)).toEqual(specialists.map(p => p.id));
    expect(r.starters.reduce((sum, p, i) => sum + effectiveRating(p!, LINEUP_SLOTS[i]), 0)).toBe(400);
    expect(resolveLineup(lineup, [...squad].reverse())).toEqual(r);
  });

  it('matches exhaustive three-vacancy optima for varied cover pools', () => {
    const slots = [0, 3, 4];
    for (let seed = 0; seed < 12; seed++) {
      const pool = Array.from({ length: 5 }, (_, i) =>
        player('Cover' + i, LINEUP_SLOTS[(seed + i * 2) % 5], 45 + (seed * 7 + i * 11) % 40));
      const { lineup, squad } = side(pool.slice(0, 2), pool.slice(2));
      for (const slot of slots) squad[slot]!.injuredWeeks = 1;
      let best = 0;
      for (const a of pool) for (const b of pool) for (const c of pool) {
        if (a === b || a === c || b === c) continue;
        best = Math.max(best, effectiveRating(a, 'PG') + effectiveRating(b, 'PF') + effectiveRating(c, 'C'));
      }
      const r = resolveLineup(lineup, squad);
      expect(slots.reduce((sum, slot) => sum + effectiveRating(r.starters[slot]!, LINEUP_SLOTS[slot]), 0)).toBe(best);
      expect(new Set(r.starters.map(p => p!.id)).size).toBe(5);
    }
  });
});
