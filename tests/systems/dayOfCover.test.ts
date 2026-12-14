import { describe, expect, it } from 'vitest';
import type { Player, Position } from '../../src/core/state';
import { generatePlayerAround } from '../../src/data/player';
import { autoPick, describeFills, effectiveRating, LINEUP_SLOTS, resolveLineup } from '../../src/systems/lineup';
import { makeRng } from '../../src/utils/rng';

function player(name: string, position: Position, rating: number): Player {
  return {
    ...generatePlayerAround(makeRng(15838), rating, { position }),
    id: name, name, injuredWeeks: 0,
    stats: { speed: rating, strength: rating, stamina: rating, handling: rating, kicking: rating, footyIQ: rating },
  };
}

function side(bench: Player[], reserves: Player[] = []) {
  const nine = LINEUP_SLOTS.map((pos, i) => player(pos === 'prop' ? 'Barrow' : 'Starter' + i, pos, 75));
  const lineup = { ...autoPick(nine), bench: bench.map((p) => p.id) };
  nine[7]!.injuredWeeks = 1;
  return { lineup, squad: [...nine, ...bench, ...reserves] };
}

describe('day-of cover (#1333)', () => {
  const wolstenby = player('Wolstenby', 'five-eighth', 60);
  const bombscombe = player('Bombscombe', 'prop', 51);

  it('starts the better reserve prop, keeps the coach’s bench and names the cover', () => {
    const bench = [wolstenby, player('A', 'winger', 55), player('B', 'centre', 56), player('C', 'hooker', 59)];
    const { lineup, squad } = side(bench, [bombscombe]);
    expect(effectiveRating(wolstenby, 'prop')).toBe(48);
    expect(effectiveRating(bombscombe, 'prop')).toBe(51);
    const r = resolveLineup(lineup, squad);
    expect(r.starters[7]).toBe(bombscombe);
    expect(r.bench).toEqual(bench);
    expect(r.changed).toBe(false);
    expect(r.lineup).toBe(lineup);
    expect(r.lineup.starters[7]).toBe('Barrow');
    expect(describeFills(r.fills)).toBe('Lineup: Bombscombe fills in at prop for the injured Barrow.');
  });

  it('breaks an effective rating tie in favour of the bench even against a higher overall', () => {
    const benchProp = player('Z', 'prop', 48);
    const { lineup, squad } = side([benchProp], [wolstenby]);
    const r = resolveLineup(lineup, squad);
    expect(r.starters[7]).toBe(benchProp);
    expect(r.bench).toEqual([wolstenby]);
  });

  it('keeps the specialist for the slot that needs him and reports fills in slot order', () => {
    const prop = player('Prop', 'prop', 70);
    const fullback = player('Fullback', 'fullback', 55);
    const { lineup, squad } = side([prop, fullback]);
    squad[0]!.injuredWeeks = 1;
    // The prop would win the earlier fullback slot 56 to 55.
    const r = resolveLineup(lineup, squad);
    expect(r.starters[0]).toBe(fullback);
    expect(r.starters[7]).toBe(prop);
    expect(r.fills.map((f) => f.slot)).toEqual([0, 7]);
  });

  it('uses the best bench cover and leaves the other players in order with no reserves', () => {
    const other = player('Other', 'winger', 59);
    const { lineup, squad } = side([wolstenby, bombscombe, other]);
    const r = resolveLineup(lineup, squad);
    expect(r.starters[7]).toBe(bombscombe);
    expect(r.bench).toEqual([wolstenby, other]);
    expect(r.lineup).toBe(lineup);
  });

  it('breaks ties by overall, id and slot consistently across calls and squad order', () => {
    const { lineup, squad } = side([], [player('Z', 'centre', 60), player('A', 'centre', 60), player('B', 'winger', 55)]);
    squad[7]!.injuredWeeks = 0;
    squad[1]!.injuredWeeks = squad[2]!.injuredWeeks = 1;
    const r = resolveLineup(lineup, squad);
    expect(r.fills.map((f) => f.player.id)).toEqual(['A', 'Z']);
    expect(resolveLineup(lineup, squad)).toEqual(r);
    expect(resolveLineup(lineup, [...squad].reverse())).toEqual(r);
  });

  it('saves the reserve replacing a departed prop and tops up the bench without him', () => {
    const extra = player('Extra', 'centre', 56);
    const { lineup, squad } = side([wolstenby], [bombscombe, extra]);
    const r = resolveLineup(lineup, squad.filter((p) => p.id !== 'Barrow'));
    expect(r.fills[0]).toMatchObject({ why: 'gone', player: bombscombe });
    expect(r.changed).toBe(true);
    expect(r.lineup.starters[7]).toBe(bombscombe.id);
    expect(r.bench).toEqual([wolstenby, extra]);
    expect(r.lineup.bench).toEqual([wolstenby.id, extra.id]);
  });

  it('never spends a point of fit to prefer a selected bench player', () => {
    const bench = player('Bench', 'prop', 48);
    const reserve = player('Reserve', 'prop', 49);
    const { lineup, squad } = side([bench], [reserve]);
    expect(resolveLineup(lineup, squad).starters[7]).toBe(reserve);
  });

  it('prefers selected bench players only after the combined fit ties', () => {
    const bench = player('Z', 'prop', 70);
    const { lineup, squad } = side([bench], [player('A', 'prop', 70), player('B', 'prop', 70)]);
    squad[0]!.injuredWeeks = 1;
    const r = resolveLineup(lineup, squad);
    expect(r.fills.map(f => f.player.id).sort()).toEqual(['A', 'Z']);
    expect(resolveLineup(lineup, [...squad].reverse())).toEqual(r);
  });

  it('puts insufficient cover where it fits best and leaves a stable empty slot', () => {
    const prop = player('Only cover', 'prop', 70);
    const { lineup, squad } = side([prop]);
    squad[0]!.injuredWeeks = 1;
    const r = resolveLineup(lineup, squad);
    expect(r.starters[0]).toBeNull();
    expect(r.starters[7]).toBe(prop);
    expect(r.starters.filter(Boolean)).toHaveLength(8);
    expect(resolveLineup(lineup, [...squad].reverse())).toEqual(r);
    expect(resolveLineup(lineup, squad.filter(p => p !== prop)).starters.filter(Boolean)).toHaveLength(7);
  });

  it('uses slot order when insufficient cover has exactly equal fit', () => {
    const cover = player('Only cover', 'centre', 70);
    const { lineup, squad } = side([cover]);
    squad[7]!.injuredWeeks = 0;
    squad[1]!.injuredWeeks = squad[2]!.injuredWeeks = 1;
    const r = resolveLineup(lineup, squad);
    expect(r.starters[1]).toBe(cover);
    expect(r.starters[2]).toBeNull();
    expect(resolveLineup(lineup, [...squad].reverse())).toEqual(r);
  });

  it('handles all nine vacancies and a large pool without permuting every side', () => {
    const specialists = LINEUP_SLOTS.map((pos, i) => player('Cover' + i, pos, 80));
    const reserves = Array.from({ length: 40 }, (_, i) => player('Reserve' + i, LINEUP_SLOTS[i % 9], 60));
    const { lineup, squad } = side([], [...specialists, ...reserves]);
    for (const p of squad.slice(0, 9)) p.injuredWeeks = 1;
    const r = resolveLineup(lineup, squad);
    expect(r.starters.map(p => p!.id)).toEqual(specialists.map(p => p.id));
    expect(r.starters.reduce((sum, p, i) => sum + effectiveRating(p!, LINEUP_SLOTS[i]), 0)).toBe(720);
    expect(resolveLineup(lineup, [...squad].reverse())).toEqual(r);
  });

  it('matches exhaustive three-vacancy optima for varied cover pools', () => {
    const slots = [0, 4, 7];
    for (let seed = 0; seed < 12; seed++) {
      const pool = Array.from({ length: 5 }, (_, i) =>
        player('Cover' + i, LINEUP_SLOTS[(seed + i * 2) % 9], 45 + (seed * 7 + i * 11) % 40));
      const { lineup, squad } = side(pool.slice(0, 2), pool.slice(2));
      for (const slot of slots) squad[slot]!.injuredWeeks = 1;
      let best = 0;
      for (const a of pool) for (const b of pool) for (const c of pool) {
        if (a === b || a === c || b === c) continue;
        best = Math.max(best, effectiveRating(a, 'fullback') + effectiveRating(b, 'five-eighth') + effectiveRating(c, 'prop'));
      }
      const r = resolveLineup(lineup, squad);
      expect(slots.reduce((sum, slot) => sum + effectiveRating(r.starters[slot]!, LINEUP_SLOTS[slot]), 0)).toBe(best);
      expect(new Set(r.starters.map(p => p!.id)).size).toBe(9);
    }
  });
});
