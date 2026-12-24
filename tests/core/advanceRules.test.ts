import { describe, it, expect } from 'vitest';
import {
  forfeitRisk, newlyInjuredStarters, regularStarterIds, contractAlerts,
  postWeekStop, debtStop, targetReached, targetLabel, remainingTarget, targetSpan, FINALS_START_WEEK,
  type SquadMember,
} from '../../src/core/advanceRules';
import { ECON, ON_FIELD, SEASON_ROUNDS, SQUAD_MIN, WEEKS_PER_SEASON } from '../../src/config';

interface Mem extends SquadMember { rating: number }

function mem(id: string, rating: number, over: Partial<SquadMember> = {}): Mem {
  return { id, name: `P${id}`, rating, injuredWeeks: 0, contractWeeks: 52, ...over };
}
const byRating = (p: Mem) => p.rating;

/** Twenty fit players, rated 100 down to 81, so ids '1'..'9' are the starters. */
function squad(): Mem[] {
  return Array.from({ length: 20 }, (_, i) => mem(String(i + 1), 100 - i));
}

describe('forfeitRisk', () => {
  it('stops only when nobody is fit, so the match would be forfeited', () => {
    const r = forfeitRisk({ fitCount: 0, playerFixturePending: true });
    expect(r?.kind).toBe('forfeit');
    expect(r?.text).toContain('No fit players');
  });

  it('does not stop for a short squad: no minimum, the club plays a man short', () => {
    for (const fitCount of [1, 5, 8, SQUAD_MIN - 1, SQUAD_MIN]) expect(forfeitRisk({ fitCount, playerFixturePending: true })).toBeNull();
  });

  it('does not stop when there is no pending player fixture', () => {
    expect(forfeitRisk({ fitCount: 0, playerFixturePending: false })).toBeNull();
  });
});

describe('regularStarterIds', () => {
  it('takes the best ON_FIELD fit players by rating', () => {
    const ids = regularStarterIds(squad(), byRating);
    expect(ids.size).toBe(ON_FIELD);
    for (let i = 1; i <= ON_FIELD; i++) expect(ids.has(String(i))).toBe(true);
  });

  it('skips injured players when choosing starters', () => {
    const s = squad();
    s[0] = { ...s[0]!, injuredWeeks: 2 };
    const ids = regularStarterIds(s, byRating);
    expect(ids.has('1')).toBe(false);
    expect(ids.has(String(ON_FIELD + 1))).toBe(true);
  });
});

describe('newlyInjuredStarters', () => {
  it('reports a starter who became injured during the week', () => {
    const before = squad();
    const after = before.map((p) => (p.id === '2' ? { ...p, injuredWeeks: 3 } : p));
    expect(newlyInjuredStarters(before, after, byRating)).toEqual(['P2']);
  });

  it('ignores injuries to non-starters', () => {
    const before = squad();
    const after = before.map((p) => (p.id === '15' ? { ...p, injuredWeeks: 3 } : p));
    expect(newlyInjuredStarters(before, after, byRating)).toEqual([]);
  });

  it('ignores a starter already injured before the week', () => {
    const before = squad().map((p) => (p.id === '2' ? { ...p, injuredWeeks: 1 } : p));
    const after = before.map((p) => (p.id === '2' ? { ...p, injuredWeeks: 0 } : p));
    expect(newlyInjuredStarters(before, after, byRating)).toEqual([]);
  });

  it('is empty when nobody is injured', () => {
    expect(newlyInjuredStarters(squad(), squad(), byRating)).toEqual([]);
  });
});

describe('contractAlerts', () => {
  const EXP = 8; // MORALE.EXPIRING_WEEKS

  it('fires when a settled contract crosses into the expiring window', () => {
    const before = [mem('1', 50, { contractWeeks: EXP + 1 })];
    const after = [mem('1', 50, { contractWeeks: EXP })];
    expect(contractAlerts(before, after)).toEqual([`P1's contract is up in ${EXP} weeks.`]);
  });

  it('uses the singular for one week left', () => {
    const crossing = contractAlerts(
      [mem('1', 50, { contractWeeks: EXP + 1 })],
      [mem('1', 50, { contractWeeks: 1 })],
    );
    expect(crossing).toEqual(["P1's contract is up in 1 week."]);
  });

  it('does not repeat for a player who was already unsettled at the start', () => {
    const before = [mem('1', 50, { contractWeeks: 5 })];
    const after = [mem('1', 50, { contractWeeks: 4 })];
    expect(contractAlerts(before, after)).toEqual([]);
  });

  it('fires when an unsettled player leaves the squad at expiry', () => {
    const before = [mem('1', 50, { contractWeeks: 1 })];
    expect(contractAlerts(before, [])).toEqual(['P1 left the club (contract expired).']);
  });

  it('does not fire for a player who retires (contract still long)', () => {
    const before = [mem('1', 50, { contractWeeks: 30 })];
    expect(contractAlerts(before, [])).toEqual([]);
  });

  it('does not fire when an expiring contract is renewed (52 weeks)', () => {
    const before = [mem('1', 50, { contractWeeks: 1 })];
    const after = [mem('1', 50, { contractWeeks: 52 })];
    expect(contractAlerts(before, after)).toEqual([]);
  });
});

describe('postWeekStop', () => {
  const quiet = { injuredStarters: [], contractAlerts: [], moneyBefore: 50_000, moneyAfter: 45_000, forcedSales: [] };

  it('returns null when nothing needs attention', () => {
    expect(postWeekStop(quiet)).toBeNull();
  });

  it('stops for a new event card, after every other reason (#75)', () => {
    expect(postWeekStop({ ...quiet, newDecisions: ['Fan day'] })).toEqual({ kind: 'decision', text: 'Decision needed: Fan day.' });
    expect(postWeekStop({ ...quiet, newDecisions: ['Fan day'], contractAlerts: ['x'] })?.kind).toBe('contract');
    expect(postWeekStop({ ...quiet, newDecisions: [] })).toBeNull();
  });

  it('stops on an injury to a regular starter and names them', () => {
    const r = postWeekStop({ ...quiet, injuredStarters: ['Smith', 'Jones'] });
    expect(r?.kind).toBe('injury');
    expect(r?.text).toContain('Smith, Jones');
  });

  it('stops on a contract alert', () => {
    const r = postWeekStop({ ...quiet, contractAlerts: ["Smith's contract is up in 8 weeks."] });
    expect(r?.kind).toBe('contract');
    expect(r?.text).toBe("Smith's contract is up in 8 weeks.");
  });

  it('reports the highest-priority event when several fire in one week', () => {
    const r = postWeekStop({
      injuredStarters: ['Smith'],
      contractAlerts: ['Jones left'],
      moneyBefore: 2_000,
      moneyAfter: -3_000,
      forcedSales: [],
    });
    expect(r?.kind).toBe('bankruptcy');
    expect(postWeekStop({ ...quiet, injuredStarters: ['Smith'], contractAlerts: ['x'] })?.kind).toBe('injury');
  });
});

// N12.5 (QA finding 10): debt stops a multi-week advance once, not every week in the red.
describe('postWeekStop — debt', () => {
  const quiet = { injuredStarters: [], contractAlerts: [], forcedSales: [] };
  const FLOOR = ECON.FORCED_SALE_FLOOR;
  const FLOOR_TEXT = `Balance below the fire-sale floor (-$${(-FLOOR).toLocaleString('en-US')}).`;

  it('stops on the crossing into the red', () => {
    expect(postWeekStop({ ...quiet, moneyBefore: 4_000, moneyAfter: -2_500 }))
      .toEqual({ kind: 'bankruptcy', text: 'Club has gone into debt.' });
    // From exactly $0 counts: the balance was not yet in the red.
    expect(postWeekStop({ ...quiet, moneyBefore: 0, moneyAfter: -1 })?.text).toBe('Club has gone into debt.');
  });

  it('does not stop in the red when nothing is crossed', () => {
    expect(postWeekStop({ ...quiet, moneyBefore: -2_500, moneyAfter: -9_000 })).toBeNull();
    expect(postWeekStop({ ...quiet, moneyBefore: -40_000, moneyAfter: -30_000 })).toBeNull();
    // Below the floor already, with nobody left to sell: no stop either.
    expect(postWeekStop({ ...quiet, moneyBefore: FLOOR - 5_000, moneyAfter: FLOOR - 12_000 })).toBeNull();
    // Climbing back to $0 or above is not a stop.
    expect(postWeekStop({ ...quiet, moneyBefore: -1_000, moneyAfter: 0 })).toBeNull();
  });

  it('stops when the balance first passes the fire-sale floor', () => {
    expect(postWeekStop({ ...quiet, moneyBefore: FLOOR + 3_000, moneyAfter: FLOOR - 4_000 }))
      .toEqual({ kind: 'bankruptcy', text: FLOOR_TEXT });
    expect(FLOOR_TEXT).toBe('Balance below the fire-sale floor (-$100,000).');
    // At the floor exactly is not below it.
    expect(postWeekStop({ ...quiet, moneyBefore: FLOOR + 3_000, moneyAfter: FLOOR })).toBeNull();
  });

  it('stops on a forced sale and names who went', () => {
    expect(postWeekStop({ ...quiet, moneyBefore: FLOOR - 5_000, moneyAfter: FLOOR - 9_000, forcedSales: ['J. Smith'] }))
      .toEqual({ kind: 'bankruptcy', text: 'Forced sale: J. Smith sold to cover debts.' });
    expect(postWeekStop({ ...quiet, moneyBefore: FLOOR - 5_000, moneyAfter: FLOOR - 9_000, forcedSales: ['A', 'B'] })?.text)
      .toBe('Forced sales: A, B sold to cover debts.');
    // The cascade can sell several in one week: three names, then how many more.
    expect(debtStop({ moneyBefore: FLOOR - 5_000, moneyAfter: FLOOR - 9_000, forcedSales: ['A', 'B', 'C'] })?.text)
      .toBe('Forced sales: A, B, C sold to cover debts.');
    expect(debtStop({ moneyBefore: FLOOR - 5_000, moneyAfter: FLOOR - 9_000, forcedSales: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] })?.text)
      .toBe('Forced sales: A, B, C and 4 more sold to cover debts.');
  });

  it('a week that does several says the most pressing: sale, then floor, then the red', () => {
    expect(postWeekStop({ ...quiet, moneyBefore: 10_000, moneyAfter: FLOOR - 1, forcedSales: ['A'] })?.text)
      .toBe('Forced sale: A sold to cover debts.');
    expect(postWeekStop({ ...quiet, moneyBefore: 10_000, moneyAfter: FLOOR - 1 })?.text).toBe(FLOOR_TEXT);
  });

  it('debt comes before an injury or a contract in the same week', () => {
    const r = postWeekStop({ ...quiet, moneyBefore: 1, moneyAfter: -1, injuredStarters: ['Smith'], contractAlerts: ['x'] });
    expect(r?.text).toBe('Club has gone into debt.');
    // In the red with nothing crossed, the injury is what stops it.
    expect(postWeekStop({ ...quiet, moneyBefore: -1, moneyAfter: -2, injuredStarters: ['Smith'] })?.kind).toBe('injury');
  });

  it('debtStop is the same verdict on its own', () => {
    expect(debtStop({ moneyBefore: 500, moneyAfter: -500, forcedSales: [] })?.text).toBe('Club has gone into debt.');
    expect(debtStop({ moneyBefore: -500, moneyAfter: -900, forcedSales: [] })).toBeNull();
  });
});

describe('targetReached', () => {
  const base = { weeksPlayed: 0, week: 1, startSeason: 1, season: 1 };

  it('weeks: met after exactly n weeks', () => {
    const t = { kind: 'weeks', weeks: 4 } as const;
    expect(targetReached(t, { ...base, weeksPlayed: 3 })).toBe(false);
    expect(targetReached(t, { ...base, weeksPlayed: 4 })).toBe(true);
  });

  it('finals: met on reaching the first finals week, not before', () => {
    expect(FINALS_START_WEEK).toBe(SEASON_ROUNDS + 1);
    expect(targetReached({ kind: 'finals' }, { ...base, weeksPlayed: 5, week: FINALS_START_WEEK - 1 })).toBe(false);
    expect(targetReached({ kind: 'finals' }, { ...base, weeksPlayed: 24, week: FINALS_START_WEEK })).toBe(true);
  });

  it('finals: does not count as met before any week is played', () => {
    expect(targetReached({ kind: 'finals' }, { ...base, weeksPlayed: 0, week: FINALS_START_WEEK })).toBe(false);
  });

  it('seasonEnd: met on rollover (season changes), not mid-season', () => {
    expect(targetReached({ kind: 'seasonEnd' }, { ...base, weeksPlayed: WEEKS_PER_SEASON - 1, week: WEEKS_PER_SEASON })).toBe(false);
    expect(targetReached({ kind: 'seasonEnd' }, { ...base, weeksPlayed: WEEKS_PER_SEASON, week: 1, season: 2 })).toBe(true);
  });
});

describe('remainingTarget (#350 N4: Keep advancing)', () => {
  const base = { weeksPlayed: 0, week: 1, startSeason: 1, season: 1 };

  it('weeks: what is left of the n', () => {
    expect(remainingTarget({ kind: 'weeks', weeks: 4 }, { ...base, weeksPlayed: 1, week: 2 })).toEqual({ kind: 'weeks', weeks: 3 });
    expect(remainingTarget({ kind: 'weeks', weeks: 4 }, { ...base, weeksPlayed: 4, week: 5 })).toBeNull();
  });

  it('finals and season end carry on to the same end, or stop when the week met it', () => {
    expect(remainingTarget({ kind: 'finals' }, { ...base, weeksPlayed: 3, week: 4 })).toEqual({ kind: 'finals' });
    expect(remainingTarget({ kind: 'finals' }, { ...base, weeksPlayed: 3, week: FINALS_START_WEEK })).toBeNull();
    expect(remainingTarget({ kind: 'seasonEnd' }, { ...base, weeksPlayed: 3, week: 4 })).toEqual({ kind: 'seasonEnd' });
    expect(remainingTarget({ kind: 'seasonEnd' }, { ...base, weeksPlayed: 3, week: 1, season: 2 })).toBeNull();
  });
});

describe('targetSpan', () => {
  it('counts the weeks a run plays with no stops', () => {
    expect(targetSpan({ kind: 'weeks', weeks: 4 }, 7)).toBe(4);
    expect(targetSpan({ kind: 'finals' }, 1)).toBe(FINALS_START_WEEK - 1);
    expect(targetSpan({ kind: 'seasonEnd' }, 1)).toBe(WEEKS_PER_SEASON);
    expect(targetSpan({ kind: 'seasonEnd' }, WEEKS_PER_SEASON)).toBe(1);
  });
});

describe('targetLabel', () => {
  it('labels each target for the completion toast', () => {
    expect(targetLabel({ kind: 'weeks', weeks: 4 })).toBe('4 weeks');
    expect(targetLabel({ kind: 'finals' })).toBe('to finals');
    expect(targetLabel({ kind: 'seasonEnd' })).toBe('to season end');
  });
});
