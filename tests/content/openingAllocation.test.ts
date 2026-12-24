import { describe, expect, it } from 'vitest';
import { AU_CAREER_PROFILE } from '../../src/content/career/au';
import { BIG_THREE_SQUAD_SIZE, bigThreeForProfile } from '../../src/content/career/bigThree';
import { dealOpeningPlayers } from '../../src/content/career/openingAllocation';
import { CAPTAIN_ID, RIVAL_REGULARS } from '../../src/content/career/playerCatalogue';
import { overallRating, POSITIONS } from '../../src/data/player';
import { LINEUP_SLOTS } from '../../src/systems/lineup';
import { RIVAL_SQUAD_SIZE } from '../../src/systems/rivals';

const profile = AU_CAREER_PROFILE;
const big = bigThreeForProfile(profile.id)!;
const settings = ['easy', 'normal', 'hard'] as const;

function cover(people: readonly { position: string }[], slots: readonly string[]): boolean {
  return slots.every(position => people.filter(player => player.position === position).length
    >= slots.filter(slot => slot === position).length);
}

describe('opening catalogue supply', () => {
  it('makes identical deals for identical inputs', () => {
    expect(dealOpeningPlayers(12, 'normal')).toEqual(dealOpeningPlayers(12, 'normal'));
  });

  it('can fill over 1,000 budgeted openings with rival regulars and room to vary', () => {
    const starters = new Set<string>();
    const strengths = new Map<string, Set<string>>();
    const flexibleSlots = new Map<string, Set<string>>();
    for (const difficulty of settings) for (let seed = 1; seed <= 336; seed++) {
      const opening = dealOpeningPlayers(seed, difficulty);
      const everyone = [...opening.squad, ...opening.freeAgents, ...Object.values(opening.rivals).flat()];
      expect(new Set(everyone.map(player => player.profile.id)).size, `${difficulty} ${seed}`).toBe(everyone.length);
      expect(opening.squad).toHaveLength(profile.startingSquad.size);
      expect(cover(opening.squad.map(p => p.profile), LINEUP_SLOTS)).toBe(true);
      expect(opening.freeAgents).toHaveLength(12);
      expect(opening.freeAgents.every(p => overallRating(p.profile) < 82)).toBe(true);
      expect(opening.squad.some(p => p.profile.id === CAPTAIN_ID)).toBe(true);
      starters.add(opening.squad.find(p => p.profile.cohort === 'standout')!.profile.id);
      for (const [index, person] of opening.squad.entries()) {
        if (person.profile.id === CAPTAIN_ID) continue;
        const key = `${difficulty}/${index}`;
        const seen = flexibleSlots.get(key) ?? new Set<string>();
        seen.add(person.profile.id);
        flexibleSlots.set(key, seen);
      }
      for (const [id, squad] of Object.entries(opening.rivals)) {
        expect(squad).toHaveLength(Object.prototype.hasOwnProperty.call(big, id) ? BIG_THREE_SQUAD_SIZE : RIVAL_SQUAD_SIZE);
        expect(cover(squad.map(p => p.profile), [...POSITIONS, ...POSITIONS])).toBe(true);
        expect(squad.some(p => p.profile.id === RIVAL_REGULARS[id])).toBe(true);
        const seen = strengths.get(id) ?? new Set<string>();
        seen.add(squad.map(p => p.profile.id).sort().join(','));
        strengths.set(id, seen);
      }
    }
    expect(starters.size).toBeGreaterThan(10);
    expect([...flexibleSlots].filter(([, choices]) => choices.size < 2).map(([slot]) => slot)).toEqual([]);
    expect(Math.min(...[...strengths.values()].map(seen => seen.size))).toBeGreaterThan(40);
  }, 120_000);
});
