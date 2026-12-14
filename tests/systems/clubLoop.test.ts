// The club loop's payout and XP rules (#965), pure: who it runs for, which slot
// pays, how much, and that a Card Week career keeps the buildings' XP bonus.
import { describe, expect, it } from 'vitest';
import { PROGRESSION } from '../../src/config';
import { createNewGame, newCardWeek, openGear, openMissions, openOutreach, openSponsors, openSupporters, type GameState, type PlacedFacility } from '../../src/core/state';

/** Stage 3a's parts (#992), Stage 4's kit bag (#1006) and Stage 3b's sponsors (#1017), untouched by the payout. */
const stage3a = { missions: openMissions(), recruitRefresh: { season: 1, used: 0 }, gear: openGear(1), sponsors: openSponsors(), camp: { season: 1, used: 0, startedAt: null },
  supporters: openSupporters(), outreach: openOutreach() };
import { clubLoopOn, payClubLoopSlot, slotAfter } from '../../src/systems/clubLoop';
import { applyMatchXp, applyTraining, facilityXpMultiplier, trainWeek, xpBonusFacilities } from '../../src/systems/training';
import { getState, loadState } from '../../src/core/state';
import type { MatchResult, TeamSheet } from '../../src/sim/events';

const placed = (defId: PlacedFacility['defId'], level: 1 | 2 | 3, x = 0): PlacedFacility => ({ id: `${defId}-${x}`, defId, level, x, y: 0 });
const buildings = [placed('trainingPaddock', 3), placed('videoRoom', 2, 3), placed('canteen', 1, 6), placed('weightsRoom', 1, 9)];

/** A League career (the marker on slot 4 of season 1) with buildings and some currency banked. */
function league(extra: Partial<GameState> = {}): GameState {
  const s = createNewGame('Loop FC', 5);
  return { ...s, facilities: buildings,
    competitions: { leagueCareer: { phase: 'active' } } as unknown as NonNullable<GameState['competitions']>,
    clubLoop: { electrolytes: 3, smarts: 1, snags: 0, lastPaidSlot: { season: 1, elapsedIntervals: 4 }, ...stage3a }, ...extra };
}

describe('who the club loop runs for', () => {
  it('is on in a League career with Card Week off, and off in Card Week and Classic careers', () => {
    expect(clubLoopOn(league())).toBe(true);
    expect(clubLoopOn(league({ cardWeek: newCardWeek(5) }))).toBe(false);
    expect(clubLoopOn(createNewGame('Classic', 5))).toBe(false);
  });
});

describe('payClubLoopSlot', () => {
  it('pays one week of all three currencies for the next slot and marks it paid', () => {
    const s = league();
    // Paddock L3 6 + Weights Room L1 4 Protein; Video Room L2 5 Electrolytes; Canteen L1 4 + 1,200 supporters 3 Snags (#986).
    expect(payClubLoopSlot(s, { season: 1, elapsedIntervals: 5 }).clubLoop)
      .toEqual({ electrolytes: 13, smarts: 6, snags: 7, lastPaidSlot: { season: 1, elapsedIntervals: 5 }, ...stage3a });
  });

  it('pays the marked slot or an earlier one nothing', () => {
    const s = league();
    expect(payClubLoopSlot(s, { season: 1, elapsedIntervals: 4 })).toBe(s);
    expect(payClubLoopSlot(s, { season: 1, elapsedIntervals: 3 })).toBe(s);
  });

  it('pays one week however far behind the marker is (no back-pay)', () => {
    const s = league({ clubLoop: { electrolytes: 0, smarts: 0, snags: 0, lastPaidSlot: { season: 1, elapsedIntervals: 0 }, ...stage3a } });
    expect(payClubLoopSlot(s, { season: 1, elapsedIntervals: 9 }).clubLoop)
      .toEqual({ electrolytes: 10, smarts: 5, snags: 7, lastPaidSlot: { season: 1, elapsedIntervals: 9 }, ...stage3a });
  });

  it('pays the first slot of a new season after the last slot of the old one', () => {
    const s = league({ season: 2, clubLoop: { electrolytes: 0, smarts: 0, snags: 0, lastPaidSlot: { season: 1, elapsedIntervals: 25 }, ...stage3a } });
    expect(slotAfter({ season: 2, elapsedIntervals: 26 }, s.clubLoop.lastPaidSlot)).toBe(true);
    expect(payClubLoopSlot(s, { season: 2, elapsedIntervals: 26 }).clubLoop.lastPaidSlot).toEqual({ season: 2, elapsedIntervals: 26 });
  });

  it('counts each building type once at its best level', () => {
    const s = league({ facilities: [placed('trainingPaddock', 1), placed('trainingPaddock', 2, 3), placed('trainingPaddock', 1, 6)] });
    expect(payClubLoopSlot(s, { season: 1, elapsedIntervals: 5 }).clubLoop.electrolytes).toBe(3 + 5);
  });

  it('pays nothing and moves nothing in a Card Week or Classic career', () => {
    const cardWeek = league({ cardWeek: newCardWeek(5) });
    expect(payClubLoopSlot(cardWeek, { season: 1, elapsedIntervals: 5 })).toBe(cardWeek);
    const classic = { ...createNewGame('Classic', 5), facilities: buildings };
    expect(payClubLoopSlot(classic, { season: 1, elapsedIntervals: 5 })).toBe(classic);
  });
});

describe('the buildings’ XP bonus', () => {
  const player = createNewGame('XP', 5).squad.find(p => p.age >= 22 && p.age <= 27 && p.injuredWeeks === 0)!;
  const fresh = { ...player, xp: 0, level: 1, unspentPoints: 0, traits: [] };
  const sheet = { clubId: 'player', roster: [{ id: fresh.id }], bench: [] } as unknown as TeamSheet;
  const result = { events: [], homeScore: 12, awayScore: 0 } as unknown as MatchResult;
  const bonus = facilityXpMultiplier(buildings);

  it('is gone from weekly and match XP in a League career with Card Week off', () => {
    const s = league();
    expect(xpBonusFacilities(s)).toEqual([]);
    expect(trainWeek(fresh, xpBonusFacilities(s), 'balanced', true).xp).toBe(PROGRESSION.WEEKLY_XP);
    expect(applyMatchXp([fresh], sheet, result, 'player', 'rival', xpBonusFacilities(s), 'balanced', true)[0]!.xp).toBe(PROGRESSION.STARTER_XP);
  });

  it('stays exactly as it was in a Card Week career, and in Classic', () => {
    expect(bonus).toBeGreaterThan(1);
    for (const s of [league({ cardWeek: newCardWeek(5) }), { ...createNewGame('Classic', 5), facilities: buildings }]) {
      expect(xpBonusFacilities(s)).toBe(s.facilities);
      expect(trainWeek(fresh, xpBonusFacilities(s), 'balanced', true)).toEqual(trainWeek(fresh, buildings, 'balanced', true));
      expect(trainWeek(fresh, xpBonusFacilities(s), 'balanced', true).xp).toBeCloseTo(PROGRESSION.WEEKLY_XP * bonus);
      expect(applyMatchXp([fresh], sheet, result, 'player', 'rival', xpBonusFacilities(s), 'balanced', true)[0]!.xp).toBeCloseTo(PROGRESSION.STARTER_XP * bonus);
    }
  });

  it('the weekly hook gives a Card Week squad what it gave before, and a League squad no bonus', () => {
    for (const [s, facilities] of [[league({ cardWeek: newCardWeek(5) }), buildings], [league(), []]] as const) {
      loadState(s);
      const expected = s.squad.map(p => trainWeek(p, [...facilities], s.training?.focus ?? 'balanced', !s.cardWeek));
      applyTraining(getState());
      expect(getState().squad).toEqual(expected);
    }
  });
});
