// Stage 2 switches Snags on (#986, docs/specs/club-loop-stage-2.md): the weekly
// read model, the supporters' share, milestones marked with their gift once in the
// payout, the Razzle coach's milestone check, and Card Week careers untouched.
import { describe, expect, it } from 'vitest';
import { createNewGame, newCardWeek, type GameState, type PlacedFacility } from '../../src/core/state';
import { clubLoopOn, milestonesDue, payClubLoopSlot, settleMilestones, supporterSnags, weeklyClubIncome } from '../../src/systems/clubLoop';
import { attackCoachRefusal, razzleCoachOpen } from '../../src/systems/staff';
import { supporterCount } from '../../src/systems/supporters';

const placed = (defId: PlacedFacility['defId'], level: 1 | 2 | 3, x = 0): PlacedFacility => ({ id: `${defId}-${x}`, defId, level, x, y: 0 });
/** Reputation for a head count: 300 + 30 a point. */
const repFor = (count: number): number => (count - 300) / 30;

/** A League career (club loop on) with a level-1 Canteen, the marker on slot 4 of season 1. */
function league(extra: Partial<GameState> = {}): GameState {
  const s = createNewGame('Snags FC', 9);
  return { ...s, facilities: [placed('canteen', 1)],
    competitions: { leagueCareer: { phase: 'active' } } as unknown as NonNullable<GameState['competitions']>,
    clubLoop: { ...s.clubLoop, lastPaidSlot: { season: 1, elapsedIntervals: 4 } }, ...extra };
}
const slot = (n: number) => ({ season: 1, elapsedIntervals: n });

describe('the weekly read model', () => {
  it('a level-1 Canteen and 1,200 supporters make 7 Snags a slot', () => {
    const s = league({ reputation: repFor(1200) });
    // No sponsor signed and no Nan's Scarf: the Sponsors line (#1021) is zeros, and so is the scarf's (#1013).
    expect(weeklyClubIncome(s)).toEqual({ buildings: { electrolytes: 0, smarts: 0, snags: 4 }, supporterSnags: 3,
      sponsors: { electrolytes: 0, smarts: 0, snags: 0 }, scarfSnags: 0,
      total: { electrolytes: 0, smarts: 0, snags: 7 } });
    expect(payClubLoopSlot(s, slot(5)).clubLoop.snags).toBe(7);
  });

  it('pays 1 Snag for every 400 supporters, rounded down, from 0 at 330 to 8 at 3,300', () => {
    expect(supporterSnags(1)).toBe(0);
    expect(supporterSnags(repFor(1170))).toBe(2);
    expect(supporterSnags(repFor(1200))).toBe(3);
    expect(supporterSnags(repFor(1590))).toBe(3);
    expect(supporterSnags(repFor(1620))).toBe(4);
    expect(supporterSnags(100)).toBe(8);
  });

  it('adds the Canteen, Grandstand and Sponsor Board at Stage 1 rates, each type once at its best level', () => {
    const s = league({ reputation: repFor(1200), facilities: [placed('canteen', 2), placed('canteen', 1, 3), placed('grandstand', 1, 6), placed('sponsorBoard', 3, 9)] });
    expect(weeklyClubIncome(s).total.snags).toBe(5 + 5 + 5 + 3);
  });
});

describe('milestones in the payout', () => {
  it('a count that passed 1,350 between slots marks Regulars and adds 20 Snags at the next settled slot, once', () => {
    const before = league({ reputation: repFor(1200) });
    const afterCup = { ...payClubLoopSlot(before, slot(5)), reputation: repFor(1380) };
    expect(afterCup.clubLoop.supporters.reached).toEqual([]);
    const paid = payClubLoopSlot(afterCup, slot(6));
    expect(paid.clubLoop.supporters.reached).toEqual(['regulars']);
    expect(paid.clubLoop.snags).toBe(7 + (4 + 3) + 20);
    const again = payClubLoopSlot(paid, slot(7));
    expect(again.clubLoop.supporters.reached).toEqual(['regulars']);
    expect(again.clubLoop.snags).toBe(paid.clubLoop.snags + 7);
  });

  it('marks every milestone passed at once, in ladder order, with every gift', () => {
    const s = league({ reputation: repFor(2400) });
    const paid = payClubLoopSlot(s, slot(5));
    expect(paid.clubLoop.supporters.reached).toEqual(['regulars', 'standingRoom', 'gotASong', 'awayBus']);
    expect(paid.clubLoop.snags).toBe(4 + 6 + 20 + 20 + 30 + 40);
  });

  it('keeps a milestone when the count falls, and pays its gift only the first time', () => {
    const reached = payClubLoopSlot(league({ reputation: repFor(1800) }), slot(5));
    expect(reached.clubLoop.supporters.reached).toContain('gotASong');
    const fallen = payClubLoopSlot({ ...reached, reputation: repFor(1740) }, slot(6));
    expect(fallen.clubLoop.supporters.reached).toEqual(reached.clubLoop.supporters.reached);
    expect(fallen.clubLoop.snags).toBe(reached.clubLoop.snags + 4 + 4);
    expect(milestonesDue(fallen)).toEqual([]);
  });

  it('settleMilestones returns the same state when nothing is due', () => {
    const s = league({ reputation: repFor(1200) });
    expect(settleMilestones(s)).toBe(s);
  });

  it('pays nothing and marks nothing for a slot already paid', () => {
    const s = league({ reputation: repFor(3000) });
    expect(payClubLoopSlot(s, slot(4))).toBe(s);
  });
});

describe('the Razzle coach', () => {
  it('in a club loop career, one that reached 1,800 and fell to 1,740 can still hire him', () => {
    const reached = payClubLoopSlot(league({ reputation: repFor(1800) }), slot(5));
    const fallen = { ...reached, reputation: repFor(1740) };
    expect(supporterCount(fallen.reputation)).toBe(1740);
    expect(razzleCoachOpen(fallen)).toBe(true);
    expect(attackCoachRefusal(fallen, 'razzle')).toBeNull();
  });

  it('in a club loop career, checks the milestone, not the count at that moment', () => {
    const s = league({ reputation: repFor(1800) });
    expect(razzleCoachOpen(s)).toBe(false);
    expect(attackCoachRefusal(s, 'razzle')).toBe("1,800 supporters: he'll take the job once the week settles");
    expect(attackCoachRefusal({ ...s, reputation: repFor(1740) }, 'razzle')).toBe('Needs 1,800 supporters. You have 1,740.');
  });

  it('a Card Week career keeps the count check', () => {
    const card = league({ cardWeek: newCardWeek(9), reputation: repFor(1800) });
    expect(clubLoopOn(card)).toBe(false);
    expect(razzleCoachOpen(card)).toBe(true);
    expect(razzleCoachOpen({ ...card, reputation: repFor(1740) })).toBe(false);
  });
});

describe('Card Week careers', () => {
  it('earn no Snags and mark no milestones', () => {
    const card = league({ cardWeek: newCardWeek(9), reputation: repFor(3000) });
    expect(payClubLoopSlot(card, slot(5))).toBe(card);
    expect(settleMilestones(card)).toBe(card);
    expect(card.clubLoop.snags).toBe(0);
    expect(card.clubLoop.supporters.reached).toEqual([]);
  });
});
