import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AU_CAREER_PROFILE } from '../../src/content/career/au';
import { CAPTAIN_ID, OPENING_CATALOGUE, OPENING_CATALOGUE_VERSION, RIVAL_REGULARS,
  validatePlayerCatalogue } from '../../src/content/career/playerCatalogue';
import { overallRating } from '../../src/data/player';
import { goalChance } from '../../src/match/league/goals';
import { refillSeconds, stepGas, tankSeconds } from '../../src/match/league/gas';
import { highBall } from '../../src/match/league/kickContest';
import { salaryDemand } from '../../src/systems/cap';

const player = (id: string) => OPENING_CATALOGUE.find(entry => entry.id === id)!;

describe('the versioned opening player catalogue', () => {
  it('stores legal, uniquely named profiles and one regular for every rival', () => {
    expect(OPENING_CATALOGUE_VERSION).toBe(1);
    expect(validatePlayerCatalogue(OPENING_CATALOGUE)).toEqual([]);
    expect(new Set(Object.keys(RIVAL_REGULARS))).toEqual(new Set(AU_CAREER_PROFILE.clubs.map(club => club.id)));
    expect(player(CAPTAIN_ID)).toMatchObject({ name: 'Mick Barrow', position: 'C', cohort: 'captain' });
    for (const clubId of Object.keys(RIVAL_REGULARS)) expect(player(RIVAL_REGULARS[clubId]!)).toBeDefined();
  });

  it('pins the released identity rows and club anchors for version one', () => {
    expect(OPENING_CATALOGUE).toHaveLength(816);
    const content = JSON.stringify({ players: OPENING_CATALOGUE, regulars: RIVAL_REGULARS });
    expect(createHash('sha256').update(content).digest('hex')).toBe('1755124947b35835325aeef59b89e19596fd37414298e823bcb3aec4841f0fa8');
  });

  it('reports invalid entries without relying on the live generator', () => {
    const original = player(CAPTAIN_ID);
    const invalid = { ...original, stats: { ...original.stats, shooting: 0 } };
    expect(validatePlayerCatalogue([original, invalid])).toEqual(expect.arrayContaining([
      expect.stringContaining('duplicate ID'), expect.stringContaining('duplicate name'), expect.stringContaining('shooting'),
    ]));
  });

  it('keeps the named strengths and weaknesses on real position stats', () => {
    const merv = player('v1-premier-merv-clatterbuck');
    const darryl = player('v1-premier-darryl-halfstep');
    const kel = player('v1-premier-kel-paddock');
    const john = player('v1-later-john-sampson');
    expect(merv).toMatchObject({ position: 'C', stats: { strength: 88, stamina: 38 }, ceilings: { stamina: 42 } });
    expect(darryl).toMatchObject({ position: 'SG', stats: { speed: 85, handling: 39 }, ceilings: { handling: 43 } });
    expect(kel).toMatchObject({ position: 'SG', stats: { shooting: 84, hoopsIQ: 41 }, ceilings: { hoopsIQ: 45 } });
    expect(kel.stats.shooting).toBeGreaterThan(kel.stats.handling);
    expect(john.cohort).toBe('later');
    expect(overallRating(john)).toBeGreaterThanOrEqual(82);
  });

  it('affects repeated sprints, contested bombs and goal kicking at the same overall', () => {
    const merv = player('v1-premier-merv-clatterbuck');
    const darryl = player('v1-premier-darryl-halfstep');
    const kel = player('v1-premier-kel-paddock');
    for (const entry of [merv, darryl, kel]) {
      expect(overallRating(entry)).toBe(61);
      expect(salaryDemand(entry)).toBeGreaterThan(20_000);
      expect(salaryDemand(entry)).toBeLessThan(33_000);
    }
    function repeatedSprints(stamina: number) {
      const gas = { gas: 1, blown: false };
      let timesBlown = 0;
      for (let tick = 0; tick < 600; tick++) {
        const sprinting = tick % 120 < 33;
        if (stepGas(gas, sprinting, false, 1, tankSeconds(stamina), refillSeconds(stamina), 0.1)) timesBlown++;
      }
      return timesBlown;
    }
    expect(repeatedSprints(merv.stats.stamina)).toBeGreaterThan(repeatedSprints(overallRating(merv)));
    const bomb = (handling: number) => highBall(65, handling, 20, false);
    expect(bomb(darryl.stats.handling).spill).toBeGreaterThan(bomb(overallRating(darryl)).spill);
    const goal = (shooting: number) => goalChance({ x: 50, y: 13 }, { x: 100, y: 34 }, kicking);
    expect(goal(kel.stats.shooting)).toBeGreaterThan(goal(overallRating(kel)));
  });
});
