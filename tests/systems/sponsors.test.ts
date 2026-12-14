// Stage 3b's sponsor list and the read models later issues use (#1017,
// docs/specs/club-loop-stage-3b-sponsors.md, The list and Perks).
import { describe, expect, it } from 'vitest';
import { createNewGame, type GameState, type PlacedFacility } from '../../src/core/state';
import { DRILLS } from '../../src/data/drills';
import {
  LUNCH_SPONSOR_IDS, SIGN_SPACES, SPONSOR_IDS, SPONSOR_QUEST_IDS, SPONSOR_QUESTS, SPONSORS, type SponsorId,
} from '../../src/data/sponsors';
import { renewalPrice, signSpaces, sponsorBoardLevel, sponsorPerkOn, sponsorSigned } from '../../src/systems/sponsors';

const board = (level: 1 | 2 | 3, id = 'board'): PlacedFacility => ({ id, defId: 'sponsorBoard', level, x: 0, y: 0 });

function career(signed: SponsorId[], facilities: PlacedFacility[]): GameState {
  const s = createNewGame('Sponsor FC', 1017);
  return { ...s, facilities, clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, signed, renewed: Object.fromEntries(signed.map(id => [id, s.season])) } } };
}

describe('the list', () => {
  it('has the spec\'s eight ids, in order, saved so they never change', () => {
    expect(SPONSOR_IDS).toEqual(['dazzasUtes', 'wanderingDimSim', 'dummyHalfPizza', 'shedsFm',
      'crackinBacks', 'studsAndDuds', 'boltsAndAll', 'bigRegs']);
    expect(Object.keys(SPONSORS)).toEqual([...SPONSOR_IDS]);
    for (const id of SPONSOR_IDS) expect(SPONSORS[id].id).toBe(id);
  });

  it('prices the bars as the spec does: sit-downs by Snags, 945 in all', () => {
    expect(SPONSOR_IDS.map(id => [SPONSORS[id].sitDowns, SPONSORS[id].price])).toEqual(
      [[2, 15], [3, 20], [3, 20], [3, 25], [4, 25], [4, 30], [5, 40], [6, 50]]);
    expect(SPONSOR_IDS.reduce((n, id) => n + SPONSORS[id].sitDowns * SPONSORS[id].price, 0)).toBe(945);
  });

  it('pays as the spec does: seven pay cash, Sheds FM does not', () => {
    expect(SPONSOR_IDS.map(id => SPONSORS[id].pay)).toEqual([
      { percent: 2, when: 'match' }, { percent: 4, when: 'home' }, { percent: 5, when: 'win' }, null,
      { percent: 2, when: 'match' }, { percent: 3, when: 'match' }, { percent: 3, when: 'match' }, { percent: 6, when: 'match' }]);
  });

  it('unlocks as the spec does', () => {
    expect(SPONSOR_IDS.map(id => SPONSORS[id].unlock)).toEqual([
      { kind: 'board' },
      { kind: 'supporters', milestone: 'regulars', supporters: 1350 },
      { kind: 'quest', quest: 'winDerby' },
      { kind: 'quest', quest: 'outreachDays' },
      { kind: 'quest', quest: 'physioCentre' },
      { kind: 'supporters', milestone: 'gotASong', supporters: 1800 },
      { kind: 'supporters', milestone: 'awayBus', supporters: 2400 },
      { kind: 'supporters', milestone: 'wholeTown', supporters: 3000 },
    ]);
  });

  it('gives each sponsor one perk, as the spec does', () => {
    expect(SPONSOR_IDS.map(id => SPONSORS[id].perk)).toEqual([
      { kind: 'drillPrice', drill: 'chaseTheUte', electrolytes: 6 },
      { kind: 'weekly', currency: 'snags', amount: 2 },
      { kind: 'winElectrolytes', amount: 3 },
      { kind: 'outreachSupporters', amount: 30 },
      { kind: 'drillPrice', drill: 'iceBaths', electrolytes: 4 },
      { kind: 'boots' },
      { kind: 'buildDiscount', percent: 10 },
      { kind: 'weekly', currency: 'smarts', amount: 3 },
    ]);
  });

  it('makes both drill perks cheaper than the drill they change', () => {
    for (const id of SPONSOR_IDS) {
      const perk = SPONSORS[id].perk;
      if (perk.kind !== 'drillPrice') continue;
      const drill = DRILLS.find(d => d.id === perk.drill);
      expect(drill?.cost.electrolytes).toBeGreaterThan(perk.electrolytes);
    }
  });

  it('names the four longer bars as the lunch sponsors', () => {
    expect([...LUNCH_SPONSOR_IDS]).toEqual(SPONSOR_IDS.filter(id => SPONSORS[id].sitDowns >= 4));
  });
});

describe('the quests', () => {
  it('has three, each for the sponsor that wants it, with the spec\'s targets', () => {
    expect([...SPONSOR_QUEST_IDS]).toEqual(['winDerby', 'outreachDays', 'physioCentre']);
    expect(SPONSOR_QUEST_IDS.map(q => [SPONSOR_QUESTS[q].sponsor, SPONSOR_QUESTS[q].target]))
      .toEqual([['dummyHalfPizza', 3], ['shedsFm', 3], ['crackinBacks', 1]]);
  });

  it('is named by exactly the sponsors that unlock by quest', () => {
    for (const q of SPONSOR_QUEST_IDS) expect(SPONSORS[SPONSOR_QUESTS[q].sponsor].unlock).toEqual({ kind: 'quest', quest: q });
    expect(SPONSOR_IDS.filter(id => SPONSORS[id].unlock.kind === 'quest')).toHaveLength(SPONSOR_QUEST_IDS.length);
  });
});

describe('signSpaces', () => {
  it('is 0, 3, 5 or 8 by Sponsor Board level', () => {
    expect([...SIGN_SPACES]).toEqual([0, 3, 5, 8]);
    expect(signSpaces(career([], []))).toBe(0);
    expect([1, 2, 3].map(l => signSpaces(career([], [board(l as 1 | 2 | 3)])))).toEqual([3, 5, 8]);
  });

  it('counts the best board when an old save holds two, and ignores other buildings', () => {
    const grandstand: PlacedFacility = { id: 'g', defId: 'grandstand', level: 3, x: 4, y: 4 };
    expect(sponsorBoardLevel(career([], [grandstand]))).toBe(0);
    expect(signSpaces(career([], [board(1), board(3, 'second'), grandstand]))).toBe(8);
  });
});

describe('sponsorSigned', () => {
  it('is true from the moment a sponsor signs, whatever happens to the board', () => {
    expect(sponsorSigned(career([], [board(1)]), 'dazzasUtes')).toBe(false);
    expect(sponsorSigned(career(['dazzasUtes'], [board(1)]), 'dazzasUtes')).toBe(true);
    expect(sponsorSigned(career(['dazzasUtes'], []), 'dazzasUtes')).toBe(true);
    expect(sponsorSigned(career(['dazzasUtes'], [board(1)]), 'bigRegs')).toBe(false);
  });
});

describe('sponsorPerkOn', () => {
  const five: SponsorId[] = ['dazzasUtes', 'wanderingDimSim', 'dummyHalfPizza', 'shedsFm', 'crackinBacks'];

  it('with five signed and a level-1 board, is true for the first three signed and false for the other two', () => {
    const s = career(five, [board(1)]);
    expect(five.map(id => sponsorPerkOn(s, id))).toEqual([true, true, true, false, false]);
    expect(five.map(id => sponsorSigned(s, id))).toEqual([true, true, true, true, true]);
  });

  it('follows signing order, not the list\'s order', () => {
    const s = career(['bigRegs', 'dazzasUtes', 'shedsFm', 'crackinBacks'], [board(1)]);
    expect((['bigRegs', 'dazzasUtes', 'shedsFm', 'crackinBacks'] as SponsorId[]).map(id => sponsorPerkOn(s, id)))
      .toEqual([true, true, true, false]);
  });

  it('is false for a sponsor that has not signed', () => {
    expect(sponsorPerkOn(career(['dazzasUtes'], [board(3)]), 'bigRegs')).toBe(false);
  });

  it('is false for everyone with no board, and true again when one is rebuilt', () => {
    expect(five.map(id => sponsorPerkOn(career(five, []), id))).toEqual([false, false, false, false, false]);
    expect(five.map(id => sponsorPerkOn(career(five, [board(2)]), id))).toEqual([true, true, true, true, true]);
  });
});

it('rounds each renewal up to five Snags before summing', () => {
  const prices = (['local', 'championship', 'premier'] as const).map(t => SPONSOR_IDS.map(id => renewalPrice(id, t)));
  expect(prices).toEqual([[10, 15, 15, 20, 25, 30, 50, 75], [15, 25, 25, 30, 35, 45, 70, 105], [15, 30, 30, 40, 50, 60, 100, 150]]);
  expect(prices.map(row => row.reduce((a, b) => a + b))).toEqual([240, 350, 475]);
});
