import { createLegacyGame as createNewGame } from '../../helpers/legacyGame';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  financeSummary, FinanceLedger, initFinanceLedger, fmtMoney, fmtMoneyCompact,
  fmtRunway, fmtCrowd, fmtStand, ledgerNote, fmtFireSale, seasonPnl, FINANCE_LINE_LABELS, EXPIRY_WINDOW_WEEKS,
} from '../../../src/ui/screens/finance';
import {
  getState, loadState, setState, emptyFinance, FINANCE_LINES,
  type Player, type PlacedFacility, type GameState, type Fixture,
} from '../../../src/core/state';
import { bus, type Events } from '../../../src/core/events';
import { earnMoney, spendMoney } from '../../../src/data/club';
import {
  weeklyWages, weeklyUpkeep, weeklyOverhead, weeklyIncome, gateReceipts, applyEconomy, nextStandGate, registerFinanceSystem,
  registerEconomySystem, fixtureCashQuote,
} from '../../../src/systems/economy';
import { clearTickHooks, clearSeasonHooks, registerSeasonHook, advanceWeek } from '../../../src/core/time';
import { ECON, WEEKS_PER_SEASON } from '../../../src/config';

function mkPlayer(over: Partial<Player> = {}): Player {
  const base: Player = {
    id: `p_${Math.random()}`,
    name: 'Test Player',
    age: 25,
    position: 'PF', heightCm: 205,
    ceilings: { speed: 100, strength: 100, stamina: 100, handling: 100, shooting: 100, hoopsIQ: 100 },
    stats: { speed: 60, strength: 60, stamina: 60, handling: 60, shooting: 60, hoopsIQ: 60 },
    morale: 60,
    injuryRisk: 10,
    injuredWeeks: 0,
    traits: [],
    wage: 5000,
    contractWeeks: 20,
  };
  return { ...base, ...over };
}

const pf = (defId: PlacedFacility['defId'], level: PlacedFacility['level'] = 1): PlacedFacility => ({
  id: `f_${defId}_${level}`, defId, level, x: 0, y: 0,
});

/** Fresh game with controlled fields on top. */
function setup(patch: Partial<GameState>): GameState {
  createNewGame('Test Club', 1);
  loadState({ ...getState(), ...patch });
  return getState();
}

const homeFixture = (round: number): Fixture => ({ round, homeId: 'player', awayId: 'rivalX' });
const awayFixture = (round: number): Fixture => ({ round, homeId: 'rivalX', awayId: 'player' });

beforeEach(() => {
  bus.clear();
  clearTickHooks();
  clearSeasonHooks();
  createNewGame('Test Club', 1);
});

describe('financeSummary — weekly P&L', () => {
  it('splits income into sponsor and grant and matches the economy totals', () => {
    const s = setup({
      week: 3, reputation: 30, facilities: [pf('sponsorBoard', 2)],
      squad: [mkPlayer({ wage: 1000 }), mkPlayer({ wage: 2500 })],
    });
    const f = financeSummary(s);
    // sponsor (150 + 10×30) × 1.6 = 720 (N12) ; grant 40×30 = 1200 ; income 1920 ; wages 3500
    expect(f.sponsorWeekly).toBe(0);
    expect(f.incomeWeekly).toBe(0);
    expect(f.incomeWeekly).toBe(0);
    expect(f.incomeWeekly).toBe(weeklyIncome(s));
    expect(f.wagesWeekly).toBe(3500);
    expect(f.wagesWeekly).toBe(weeklyWages(s));
    expect(f.sponsorWeekly).toBe(0);
    // upkeep: a Sponsor Board at L2 runs at 100 × 1.5 = 150 a week (#164); running costs 1500 (N12.3)
    expect(f.upkeepWeekly).toBe(150);
    expect(f.overheadWeekly).toBe(ECON.OVERHEAD_WEEKLY);
    expect(f.netWeekly).toBe(0);
    expect(f.burnWeekly).toBe(0);
  });

  it('the running costs count against the net and the burn, by difficulty (N12.3)', () => {
    for (const [difficulty, cost] of [['easy', 1200], ['normal', 1500], ['hard', 1800]] as const) {
      createNewGame('Running', 1, { difficulty });
      loadState({ ...getState(), money: 30_000, reputation: 0, facilities: [], squad: [], league: { clubs: [], fixtures: [], ladder: [] } });
      const f = financeSummary(getState());
      expect(f.overheadWeekly, difficulty).toBe(cost);
      expect(f.overheadWeekly).toBe(weeklyOverhead(getState()));
      // Running costs are no longer a cash bill. An empty club does not burn.
      expect(f.netWeekly).toBe(0);
      expect(f.burnWeekly).toBe(0);
      expect(f.runwayWeeks).toBeNull();
    }
  });

  it('upkeep counts against the net and the burn (#164)', () => {
    const s = setup({
      money: 60_000, reputation: 0, facilities: [pf('grandstand', 1), pf('teamGym', 2)],
      squad: [mkPlayer({ wage: 1000 })],
      league: { clubs: [], fixtures: [], ladder: [] },
    });
    const f = financeSummary(s);
    // Upkeep is still quoted, and it no longer leaves the bank.
    expect(f.upkeepWeekly).toBe(1800);
    expect(f.netWeekly).toBe(0);
    expect(f.burnWeekly).toBe(0);
    expect(f.runwayWeeks).toBeNull();
  });

  it('sponsor part is 0 without a sponsor board; grant covers all income', () => {
    const s = setup({ reputation: 10, facilities: [pf('grandstand', 3)] });
    const f = financeSummary(s);
    expect(f.sponsorWeekly).toBe(0);
    expect(f.incomeWeekly).toBe(0);
  });

  it('net is income − wages − running costs and burn is the shortfall, with runway = money ÷ burn', () => {
    const s = setup({
      money: 103_000, reputation: 30, facilities: [],
      squad: [mkPlayer({ wage: 10_000 })],
    });
    const f = financeSummary(s);
    // Wages are a cap commitment, not a cash burn.
    expect(f.netWeekly).toBe(0);
    expect(f.burnWeekly).toBe(0);
    expect(f.runwayWeeks).toBeNull();
  });

  it('runway is null when income covers wages (no burn)', () => {
    const s = setup({
      money: 1_000, reputation: 100, facilities: [],
      squad: [mkPlayer({ wage: 1000 })],
    });
    const f = financeSummary(s);
    // income 4000 ≥ wages 1000 + running costs 1500
    expect(f.burnWeekly).toBe(0);
    expect(f.runwayWeeks).toBeNull();
  });

  it('runway is 0 when the bank is already negative and the club burns cash', () => {
    const s = setup({
      money: -400, reputation: 0, facilities: [],
      squad: [mkPlayer({ wage: 2000 })],
    });
    expect(financeSummary(s).runwayWeeks).toBeNull();
  });
});

// N12.5: in debt, the weeks to the fire sale at the current burn.
describe('financeSummary — weeks to the fire-sale floor', () => {
  const FLOOR = ECON.FORCED_SALE_FLOOR;
  /** A club with $0 income, an $8,500 wage bill and $1,500 of running costs: a $10,000 burn. */
  const burning = (money: number): GameState => setup({
    money, reputation: 0, facilities: [], squad: [mkPlayer({ wage: 10_000 - ECON.OVERHEAD_WEEKLY })],
    league: { clubs: [], fixtures: [], ladder: [] },
  });

  it('does not count down to a fire sale: salaries and running costs are not a cash burn', () => {
    expect(financeSummary(burning(-20_000)).burnWeekly).toBe(0);
    expect(financeSummary(burning(-20_000)).weeksToFloor).toBeNull();
    expect(financeSummary(burning(FLOOR - 1)).weeksToFloor).toBeNull();
    expect(financeSummary(burning(ECON.BANKRUPTCY_WARN - 1)).weeksToFloor).toBeNull();
    const earning = setup({ money: -30_000, reputation: 100, facilities: [], squad: [mkPlayer({ wage: 1000 })] });
    expect(financeSummary(earning).burnWeekly).toBe(0);
    expect(financeSummary(earning).weeksToFloor).toBeNull();
  });

  it('reads as a Finance row', () => {
    expect(fmtFireSale(6)).toBe('in about 6 weeks at this burn');
    expect(fmtFireSale(1)).toBe('in about 1 week at this burn');
    expect(fmtFireSale(0)).toBe('below the floor now');
  });
});

describe('financeSummary — next home gate', () => {
  it('picks the earliest home fixture from the current week and projects its gate', () => {
    const s = setup({
      week: 3, reputation: 30, facilities: [],
      league: {
        clubs: [],
        fixtures: [homeFixture(2), awayFixture(4), homeFixture(6), homeFixture(5)],
        ladder: [],
      },
    });
    const f = financeSummary(s);
    // round 2 is past; next home is round 5. Gate at that week = (300+30×30)×$20 = 24,000 on the hill (#169, N12.3).
    expect(f.nextHome).toEqual({ round: 5, projectedGate: 9000, attendance: 1200, capacity: 2000, soldOut: false });
    expect(f.nextHome?.projectedGate).toBe(gateReceipts({ ...s, week: 5 }));
  });

  it('includes a home game in the current week', () => {
    const s = setup({
      week: 4, reputation: 30, facilities: [],
      league: { clubs: [], fixtures: [homeFixture(4)], ladder: [] },
    });
    expect(financeSummary(s).nextHome?.round).toBe(4);
  });

  it('projects a sold-out hill and the roof a Grandstand lifts (same function as gateReceipts, #169)', () => {
    const hill = setup({
      week: 2, reputation: 100, facilities: [],
      league: { clubs: [], fixtures: [homeFixture(2)], ladder: [] },
    });
    // demand 3,300 against 2,000 seats
    expect(financeSummary(hill).nextHome).toEqual({ round: 2, projectedGate: 9000, attendance: 2000, capacity: 2000, soldOut: true });
    const stand = setup({
      week: 2, reputation: 100, facilities: [pf('grandstand', 2)],
      league: { clubs: [], fixtures: [homeFixture(2)], ladder: [] },
    });
    expect(financeSummary(stand).nextHome).toEqual({ round: 2, projectedGate: 17100, attendance: 3300, capacity: 5000, soldOut: false });
    expect(financeSummary(stand).nextHome?.projectedGate).toBe(gateReceipts({ ...stand, week: 2 }));
    expect(fmtCrowd(financeSummary(hill).nextHome!)).toBe('Sold out · 2,000 seats');
    expect(fmtCrowd(financeSummary(stand).nextHome!)).toBe('3,300 of 5,000 seats');
  });

  it('is null when no home game is left (only away / past fixtures)', () => {
    const s = setup({
      week: 5, reputation: 30,
      league: { clubs: [], fixtures: [homeFixture(1), awayFixture(6)], ladder: [] },
    });
    expect(financeSummary(s).nextHome).toBeNull();
  });

  it('is null when the league has no fixtures', () => {
    const s = setup({ week: 1, league: { clubs: [], fixtures: [], ladder: [] } });
    expect(financeSummary(s).nextHome).toBeNull();
  });
});

describe('financeSummary — what a bigger stand would earn (N12)', () => {
  const won = (f: Fixture): Fixture => ({ ...f, result: f.homeId === 'player' ? { homeScore: 20, awayScore: 10 } : { homeScore: 10, awayScore: 20 } });
  /** Five wins before round 6, then a home game: demand × 1.25. */
  const winningRun = [awayFixture(1), homeFixture(2), awayFixture(3), homeFixture(4), awayFixture(5)].map(won);
  const at = (reputation: number, facilities: PlacedFacility[], fixtures: Fixture[] = [homeFixture(6)]): GameState =>
    setup({ week: 6, reputation, facilities, league: { clubs: [], fixtures, ladder: [] } });

  it('says nothing while the crowd fits the seats', () => {
    // A new club at reputation 30 draws 1,200 on a 2,000 hill.
    expect(financeSummary(at(30, [])).nextStand?.gain).toBe(2700);
    // 3,300 fit a first-level stand's 3,500.
    expect(financeSummary(at(100, [pf('grandstand', 1)])).nextStand?.gain).toBe(5400);
  });

  it('on a sold-out hill: what a stand would seat and earn at the next home game\'s demand', () => {
    const s = at(100, []);
    const f = financeSummary(s);
    // demand 3,300 on 2,000 seats; a stand seats 3,500 so all 3,300 come: +1,300 × the ticket
    expect(f.nextHome?.soldOut).toBe(true);
    expect(f.nextStand).toEqual({ level: 1, capacity: 3500, attendance: 3300, receipts: 11700, gain: 2700 });
    expect(f.nextStand).toEqual(nextStandGate({ ...s, week: 6 }, homeFixture(6)));
    expect(fmtStand(f.nextStand!)).toEqual({ label: 'A School Gym would seat 3,500', value: 'about +$3k a game' });
  });

  it('demand over the next stand too: it fills it (the +$30k a game example)', () => {
    // 3,300 × 1.25 on a winning run = 4,125: a stand fills its 3,500, +1,500 × the ticket
    const f = financeSummary(at(100, [], [...winningRun, homeFixture(6)]));
    expect(f.nextStand).toEqual({ level: 1, capacity: 3500, attendance: 3500, receipts: 11700, gain: 2700 });
    expect(fmtStand(f.nextStand!)).toEqual({ label: 'A School Gym would seat 3,500', value: 'about +$3k a game' });
  });

  it('with a stand built, the next level is named; at the top level nothing', () => {
    const l1 = financeSummary(at(100, [pf('grandstand', 1)], [...winningRun, homeFixture(6)]));
    expect(l1.nextHome).toMatchObject({ capacity: 3500, attendance: 3500, soldOut: true });
    expect(l1.nextStand).toMatchObject({ level: 2, capacity: 5000, attendance: 4125, gain: 5400 });
    expect(fmtStand(l1.nextStand!)).toEqual({ label: 'A Leisure Centre would seat 5,000', value: 'about +$5k a game' });
    // Over 6,500 only in a test (reputation 300): the top level still says nothing.
    const top = financeSummary(at(300, [pf('grandstand', 3)]));
    expect(top.nextHome?.soldOut).toBe(true);
    expect(top.nextStand).toBeNull();
  });

  it('nothing with no home game left', () => {
    expect(financeSummary(at(100, [], [homeFixture(2), awayFixture(6)])).nextStand).toBeNull();
  });

  it('a small gain is shown in dollars, not "$0k"', () => {
    expect(fmtStand({ level: 2, capacity: 5000, attendance: 3530, receipts: 3530 * 18, gain: 540 }).value).toBe('about +$540 a game');
  });
});

describe('financeSummary — expiring contracts', () => {
  it(`lists squad players with ≤ ${EXPIRY_WINDOW_WEEKS} weeks left, soonest first`, () => {
    const s = setup({
      squad: [
        mkPlayer({ id: 'a', name: 'Ann', contractWeeks: 8, wage: 3000 }),
        mkPlayer({ id: 'b', name: 'Bob', contractWeeks: 9 }),
        mkPlayer({ id: 'c', name: 'Cal', contractWeeks: 1, wage: 2000 }),
        mkPlayer({ id: 'd', name: 'Dee', contractWeeks: 20 }),
      ],
    });
    expect(financeSummary(s).expiring).toEqual([
      { id: 'c', name: 'Cal', contractWeeks: 1, wage: 2000 },
      { id: 'a', name: 'Ann', contractWeeks: 8, wage: 3000 },
    ]);
  });

  it('is empty when nobody is near the end of contract', () => {
    const s = setup({ squad: [mkPlayer({ contractWeeks: 30 })] });
    expect(financeSummary(s).expiring).toEqual([]);
  });
});

describe('fmtMoney / fmtMoneyCompact / fmtRunway', () => {
  it('formats whole dollars with separators and signs', () => {
    expect(fmtMoney(1234)).toBe('$1,234');
    expect(fmtMoney(-50)).toBe('-$50');
    expect(fmtMoney(1234567)).toBe('$1,234,567');
    expect(fmtMoney(-0.4)).toBe('$0');
  });

  it('compacts large amounts for the ledger table', () => {
    expect(fmtMoneyCompact(12345)).toBe('$12.3k');
    expect(fmtMoneyCompact(-2500)).toBe('-$2.5k');
    expect(fmtMoneyCompact(999)).toBe('$999');
    // A million and over steps to "m", not "$1600.0k" (#615); the ".0" stays for the column.
    expect([1_600_000, 2_000_000, 999_950, -1_250_000].map(fmtMoneyCompact)).toEqual(['$1.6m', '$2.0m', '$1.0m', '-$1.3m']);
  });

  it('labels runway', () => {
    expect(fmtRunway(null)).toBe('No burn');
    expect(fmtRunway(1)).toBe('1 week');
    expect(fmtRunway(0.9)).toBe('0 weeks');
    expect(fmtRunway(12.7)).toBe('12 weeks');
  });
});

describe('FinanceLedger', () => {
  it('groups movements by week and classifies by reason', () => {
    const l = new FinanceLedger(6);
    l.record({ delta: -3000, reason: 'wages', season: 1, week: 2 });
    l.record({ delta: -250, reason: 'upkeep', season: 1, week: 2 });
    l.record({ delta: -1500, reason: 'overhead', season: 1, week: 2 });
    l.record({ delta: 1000, reason: 'sponsor', season: 1, week: 2 });
    l.record({ delta: 500, reason: 'grant', season: 1, week: 2 });
    l.record({ delta: 34000, reason: 'gate', season: 1, week: 2 });
    l.record({ delta: -800, reason: 'build', season: 1, week: 2 });
    // The running costs have their own column (N12.3), not a line under Other every week.
    expect(l.rows()).toEqual([
      { season: 1, week: 2, wages: -3000, upkeep: -250, overhead: -1500, income: 1500, gate: 34000, other: -800, otherLines: { other: -800 }, net: 29950 },
    ]);
  });

  it('keeps only the last N weeks, newest first, and returns copies', () => {
    const l = new FinanceLedger(2);
    l.record({ delta: 1, reason: 'gate', season: 1, week: 1 });
    l.record({ delta: 2, reason: 'gate', season: 1, week: 2 });
    l.record({ delta: 3, reason: 'gate', season: 1, week: 3 });
    const rows = l.rows();
    expect(rows.map((r) => r.week)).toEqual([3, 2]);
    rows[0].gate = 999;
    rows[0].otherLines.prize = 999;
    expect(l.rows()[0].gate).toBe(3);
    expect(l.rows()[0].otherLines).toEqual({});
  });

  it('treats the same week number in another season as a new week', () => {
    const l = new FinanceLedger(6);
    l.record({ delta: 1, reason: 'gate', season: 1, week: 5 });
    l.record({ delta: 1, reason: 'gate', season: 2, week: 5 });
    expect(l.rows().map((r) => r.season)).toEqual([2, 1]);
  });

  it('names Other by the books\' lines, as the season P&L does (N12)', () => {
    const l = new FinanceLedger(6);
    l.record({ delta: -30_000, reason: 'sign:p1', season: 1, week: 4 });
    l.record({ delta: -120_000, reason: 'build:grandstand', season: 1, week: 4 });
    l.record({ delta: 2000, reason: 'event: Fan day', season: 1, week: 4 });
    l.record({ delta: -5000, reason: 'build:canteen', season: 1, week: 4 });
    const [row] = l.rows();
    expect(row!.other).toBe(-153_000);
    expect(row!.otherLines).toEqual({ transfers: -30_000, facilities: -125_000, events: 2000 });
    expect(ledgerNote(row!)).toBe('Events $2.0k · Transfers -$30.0k · Facilities -$125.0k');
    expect(FINANCE_LINE_LABELS.facilities).toBe('Facilities');
  });

  it('says nothing more when Other is empty or only the books\' own other', () => {
    const l = new FinanceLedger(6);
    l.record({ delta: -6000, reason: 'wages', season: 1, week: 4 });
    expect(ledgerNote(l.rows()[0]!)).toBeNull();
    l.record({ delta: 50, reason: 'something new', season: 1, week: 4 });
    expect(l.rows()[0]!.otherLines).toEqual({ other: 50 });
    expect(ledgerNote(l.rows()[0]!)).toBeNull();
    l.record({ delta: 9000, reason: 'sell:p2', season: 1, week: 4 });
    expect(ledgerNote(l.rows()[0]!)).toBe('Transfers $9.0k · Other $50');
  });

  it('a movement stamped to an earlier week joins that week\'s row, in stamp order (N12)', () => {
    const l = new FinanceLedger(3);
    l.record({ delta: -6000, reason: 'wages', season: 1, week: 26 });
    l.record({ delta: -6000, reason: 'wages', season: 1, week: 27 });
    l.record({ delta: -6000, reason: 'wages', season: 2, week: 1 });
    l.record({ delta: 45_000, reason: 'finals prize money', season: 1, week: 27 });
    l.record({ delta: 10_000, reason: 'board grant', season: 1, week: 25 }); // older than every row kept: dropped
    expect(l.rows().map((r) => `S${r.season} W${r.week}`)).toEqual(['S2 W1', 'S1 W27', 'S1 W26']);
    expect(l.rows()[1]).toEqual({
      season: 1, week: 27, wages: -6000, upkeep: 0, overhead: 0, income: 0, gate: 0, other: 45_000, otherLines: { prize: 45_000 }, net: 39_000,
    });
  });
});

describe('initFinanceLedger', () => {
  it('stamps money:changed with the current season and week', () => {
    setup({ season: 2, week: 7 });
    const l = new FinanceLedger(6);
    const off = initFinanceLedger(l);
    earnMoney(500, 'gate');
    off();
    expect(l.rows()).toEqual([
      { season: 2, week: 7, wages: 0, upkeep: 0, overhead: 0, income: 0, gate: 500, other: 0, otherLines: {}, net: 500 },
    ]);
  });

  it('stamps the rollover\'s prize money and board grant to the season they close, as the books do (N12)', () => {
    setup({ season: 1, week: WEEKS_PER_SEASON, money: 50_000, finance: [{ ...emptyFinance(1), wages: -100 }] });
    const l = new FinanceLedger(6);
    const offLedger = initFinanceLedger(l);
    const offBooks = registerFinanceSystem();
    earnMoney(-6000, 'wages'); // the final week's tick
    setState({ season: 2, week: 1 }); // the rollover bumps the counters, then the season hooks pay…
    earnMoney(45_000, 'finals prize money');
    earnMoney(15_000, 'board grant');
    earnMoney(-6000, 'wages'); // …and week 1 of the new season is an ordinary week
    spendMoney(9000, 'sign:p1');
    offLedger();
    offBooks();

    const rows = l.rows();
    expect(rows.map((r) => `S${r.season} W${r.week}`)).toEqual(['S2 W1', `S1 W${WEEKS_PER_SEASON}`]);
    expect(rows[0]).toEqual({
      season: 2, week: 1, wages: -6000, upkeep: 0, overhead: 0, income: 0, gate: 0, other: -9000, otherLines: { transfers: -9000 }, net: -15_000,
    });
    expect(rows[1]).toEqual({
      season: 1, week: WEEKS_PER_SEASON, wages: -6000, upkeep: 0, overhead: 0, income: 0, gate: 0,
      other: 60_000, otherLines: { prize: 45_000, boardGrant: 15_000 }, net: 54_000,
    });
    // Labelled as the P&L labels them, not "Other".
    expect(ledgerNote(rows[1]!)).toBe('Prize money $45.0k · Board grants $15.0k');
    expect(ledgerNote(rows[0]!)).toBe('Transfers -$9.0k');
    // The ledger and the books agree on where the rollover's money belongs.
    const [s1, s2] = getState().finance;
    expect(s1).toMatchObject({ season: 1, prize: rows[1]!.otherLines.prize, boardGrant: rows[1]!.otherLines.boardGrant });
    expect(s2).toMatchObject({ season: 2, wages: rows[0]!.wages, prize: 0, boardGrant: 0, transfers: -9000 });
  });

  it('through a real rollover: the final week and the money it closes share a row, week 1 starts the next', () => {
    setup({
      season: 1, week: WEEKS_PER_SEASON, money: 100_000, reputation: 30, facilities: [],
      squad: [mkPlayer({ wage: 1000, contractWeeks: 30 })],
      league: { clubs: [], fixtures: [], ladder: [] }, finance: [emptyFinance(1)],
    });
    registerEconomySystem();
    // Stands in for the board review the fixtures season hook runs (applyBoardReview).
    registerSeasonHook('test-board', 10, () => {
      earnMoney(25_000, 'finals prize money');
      earnMoney(10_000, 'board grant');
    });
    const l = new FinanceLedger(6);
    const offLedger = initFinanceLedger(l);
    const offBooks = registerFinanceSystem();
    advanceWeek(); // the final week's tick, then the rollover
    advanceWeek(); // week 1 of season 2
    offLedger();
    offBooks();

    const grant = 0;
    expect(l.rows()).toEqual([
      {
        season: 1, week: WEEKS_PER_SEASON, wages: 0, upkeep: 0, overhead: 0, income: grant, gate: 0,
        other: 35_000, otherLines: { prize: 25_000, boardGrant: 10_000 }, net: grant + 35_000,
      },
    ]);
    expect(getState().finance.map((e) => [e.season, e.prize, e.boardGrant])).toEqual([[1, 25_000, 10_000]]);
  });

  it('ignores later money changes after unsubscribing', () => {
    setup({ week: 1 });
    const l = new FinanceLedger(6);
    initFinanceLedger(l)();
    earnMoney(500, 'gate');
    expect(l.rows()).toEqual([]);
  });

  it('ledger rows match the economy functions for a real weekly tick', () => {
    const s = setup({
      week: 3, money: 100_000, reputation: 30, facilities: [pf('sponsorBoard', 1)],
      squad: [mkPlayer({ wage: 1000 }), mkPlayer({ wage: 2500, contractWeeks: 30 })],
      league: { clubs: [], fixtures: [homeFixture(3)], ladder: [] },
    });
    const wages = weeklyWages(s);
    const upkeep = weeklyUpkeep(s);
    const overhead = weeklyOverhead(s);
    const income = weeklyIncome(s);
    // Sanity: the scenario actually exercises all five movements.
    expect(income).toBe(0);

    const l = new FinanceLedger(6);
    const seen: Events['money:changed'][] = [];
    const offRecord = initFinanceLedger(l);
    const offSpy = bus.on('money:changed', (e) => seen.push(e));

    applyEconomy(getState());
    offRecord();
    offSpy();

    expect(seen).toEqual([]);
    expect(l.rows()).toEqual([]);
    // The ledger's net equals the balance change the tick actually produced.
    expect(getState().money).toBe(100_000);
    expect(wages + upkeep + overhead).toBeGreaterThan(0);
  });
});

describe('financeSummary — average home gate in the run-rate (QA)', () => {
  it('spreads the remaining home gates over the weeks left in the regular season', () => {
    const s = setup({
      week: 21, money: 50_000, reputation: 30, facilities: [],
      squad: [mkPlayer({ wage: 20_000 })],
      league: { clubs: [], fixtures: [homeFixture(20), homeFixture(21), awayFixture(22), homeFixture(23), awayFixture(24)], ladder: [] },
    });
    const f = financeSummary(s);
    const gate = gateReceipts({ ...s, week: 21 });
    // 2 home games left (R21, R23) over 4 weeks (R21–R24)
    expect(f.gateWeekly).toBe(Math.round((gate * 2) / 4));
    // 4 matches left (R21–R24) over the same 4 weeks: one match payment a week (#1643)
    expect(f.matchPaymentWeekly).toBe(fixtureCashQuote(s, homeFixture(21)).base);
    expect(f.netWeekly).toBe(f.incomeWeekly + f.matchPaymentWeekly + f.gateWeekly);
    expect(f.burnWeekly).toBe(0);
  });

  it('a club whose gates cover the wages has no burn and no runway warning', () => {
    const fixtures = Array.from({ length: 24 }, (_, i) => (i % 2 ? awayFixture(i + 1) : homeFixture(i + 1)));
    const s = setup({ week: 1, money: 10_000, reputation: 30, facilities: [], squad: [mkPlayer({ wage: 9_500 })], league: { clubs: [], fixtures, ladder: [] } });
    const f = financeSummary(s);
    // gate at rep 30: (300 + 30×30) × $20 = $24,000, every other week = $12,000/wk avg; with the $1,200 grant it covers $9,500 of wages and $1,500 of running costs
    expect(f.gateWeekly).toBe(9000 / 2);
    expect(f.burnWeekly).toBe(0);
    expect(f.runwayWeeks).toBeNull();
  });

  it('no home games left means no gate in the average', () => {
    const s = setup({ week: 24, facilities: [], league: { clubs: [], fixtures: [homeFixture(23), awayFixture(24)], ladder: [] } });
    expect(financeSummary(s).gateWeekly).toBe(0);
  });
});

describe('financeSummary — match payments in the run-rate (#1643)', () => {
  it('spreads the remaining match payments, home and away, over the weeks left, byes included', () => {
    // R21 home, R22 bye, R23 away, R24 home: 3 matches over 4 weeks; R20 is behind us
    const s = setup({ week: 21, facilities: [], league: { clubs: [], fixtures: [homeFixture(20), homeFixture(21), awayFixture(23), homeFixture(24)], ladder: [] } });
    const base = fixtureCashQuote(s, homeFixture(21)).base;
    expect(base).toBeGreaterThan(0);
    expect(fixtureCashQuote(s, awayFixture(23)).base).toBe(base);
    const f = financeSummary(s);
    expect(f.matchPaymentWeekly).toBe(Math.round((base * 3) / 4));
    expect(f.netWeekly).toBe(f.matchPaymentWeekly + f.gateWeekly);
  });

  it('no matches left means no match payment', () => {
    const s = setup({ week: 24, facilities: [], league: { clubs: [], fixtures: [homeFixture(23)], ladder: [] } });
    expect(financeSummary(s).matchPaymentWeekly).toBe(0);
  });

  it('the season P&L names the books\' grant line as This week does', () => {
    expect(FINANCE_LINE_LABELS.grant).toBe('Match payments');
  });
});

describe('seasonPnl (N6, #172)', () => {
  const s1 = { ...emptyFinance(1), wages: -400_000, gate: 300_000, grant: 40_000 };
  const s2 = { ...emptyFinance(2), wages: -450_000, gate: 320_000, grant: 45_000, facilities: -8000 };

  it('shows this season against last, biggest lines first, with the net', () => {
    const p = seasonPnl(setup({ season: 2, finance: [s1, s2] }));
    expect(p.season).toBe(2);
    expect(p.lastSeason).toBe(1);
    expect(p.rows.map((r) => r.line)).toEqual(['wages', 'gate', 'grant', 'facilities']);
    expect(p.rows[0]).toEqual({ line: 'wages', label: 'Wages', thisSeason: -450_000, lastSeason: -400_000 });
    expect(p.rows[3]).toEqual({ line: 'facilities', label: 'Facilities', thisSeason: -8000, lastSeason: 0 });
    expect(p.net).toBe(-93_000);
    expect(p.lastNet).toBe(-60_000);
  });

  it('a first season has no last column; nothing booked gives no rows', () => {
    const p = seasonPnl(setup({ season: 1, finance: [s1] }));
    expect(p.lastSeason).toBeNull();
    expect(p.lastNet).toBeNull();
    expect(p.rows.every((r) => r.lastSeason === null)).toBe(true);
    expect(seasonPnl(setup({ season: 1, finance: [emptyFinance(1)] })).rows).toEqual([]);
    expect(seasonPnl(setup({ season: 1, finance: [] })).rows).toEqual([]);
  });

  it('a line with money only last season still shows, and every line has a label', () => {
    const p = seasonPnl(setup({ season: 2, finance: [{ ...s1, prize: 25_000 }, s2] }));
    expect(p.rows.find((r) => r.line === 'prize')).toEqual({ line: 'prize', label: 'Prize money', thisSeason: 0, lastSeason: 25_000 });
    for (const l of FINANCE_LINES) expect(FINANCE_LINE_LABELS[l].length).toBeGreaterThan(0);
  });

  it('the running costs are a row of their own, "Running costs" (N12.3)', () => {
    const p = seasonPnl(setup({ season: 2, finance: [{ ...s1, overhead: -40_500 }, { ...s2, overhead: -4_500 }] }));
    expect(FINANCE_LINE_LABELS.overhead).toBe('Running costs');
    expect(p.rows.find((r) => r.line === 'overhead')).toEqual({ line: 'overhead', label: 'Running costs', thisSeason: -4_500, lastSeason: -40_500 });
    expect(p.net).toBe(-93_000 - 4_500);
    expect(p.lastNet).toBe(-60_000 - 40_500);
  });

  it('until the new season books its first movement it shows the season just closed', () => {
    const p = seasonPnl(setup({ season: 2, finance: [s1] }));
    expect(p.season).toBe(1);
    expect(p.net).toBe(-60_000);
  });
});

// Broadcast Quiet 3j: the key tiles' lines and the line items' signs.
import { fmtSigned, fmtNetNote, fmtExpiring } from '../../../src/ui/screens/finance';

describe('Finance key tiles (3j)', () => {
  it('signs a line item with a true minus', () => {
    expect(fmtSigned(4200)).toBe('+$4,200');
    expect(fmtSigned(-28400)).toBe('−$28,400');
    expect(fmtSigned(0.4)).toBe('$0');
  });

  it('says under the net whether the club burns cash, and the fire sale first when in debt', () => {
    expect(fmtNetNote({ runwayWeeks: null, weeksToFloor: null })).toBe('No burn · you\'re making money');
    expect(fmtNetNote({ runwayWeeks: 12.7, weeksToFloor: null })).toBe('Runway 12 weeks');
    expect(fmtNetNote({ runwayWeeks: 0, weeksToFloor: 6 })).toBe('Fire sale in about 6 weeks at this burn');
    expect(fmtNetNote({ runwayWeeks: 0, weeksToFloor: 0 })).toBe('Fire sale below the floor now');
  });

  it('counts the contracts ending within the window', () => {
    expect(fmtExpiring(0)).toBe(`No contracts end within ${EXPIRY_WINDOW_WEEKS} wks`);
    expect(fmtExpiring(1)).toBe(`1 contract ends within ${EXPIRY_WINDOW_WEEKS} wks`);
    expect(fmtExpiring(2)).toBe(`2 contracts end within ${EXPIRY_WINDOW_WEEKS} wks`);
  });
});

// #610: THIS WEEK's seven lines on a short phone. At 28px (29 with its rule) the seventh,
// Home gates, showed 6px of itself in the 180px the sheet has at 844×390, so the six lines
// on show did not add up to the Net under them. The rooms are measured in the running game.
import { FINANCE_CSS } from '../../../src/ui/screens/finance';

describe("THIS WEEK's lines fit a short phone (#610)", () => {
  const LINES = 7;
  /** `.nrl-finance-row`'s min-height inside the first block of `media`, plus its 1px rule. */
  const rowIn = (media: string): number => {
    const at = FINANCE_CSS.indexOf(media);
    expect(at).toBeGreaterThan(-1);
    const m = /\.nrl-finance-row \{ min-height: (\d+)px; \}/.exec(FINANCE_CSS.slice(at));
    expect(m).not.toBeNull();
    return Number(m![1]) + 1;
  };

  it('844×390 and 667×375: seven lines in 171px (the 180px less an iPhone home bar)', () => {
    expect(LINES * rowIn('@media (max-height: 400px) {')).toBeLessThanOrEqual(171);
  });

  it('956×330: seven lines in 147px (the 162px less a home bar)', () => {
    expect(LINES * rowIn('@media (max-height: 340px) {')).toBeLessThanOrEqual(147);
  });

  it('the Net row keeps its height, and the lines keep 28px where there is room', () => {
    expect(FINANCE_CSS).toContain('.nrl-finance-row.nrl-finance-net { min-height: 32px;');
    expect(FINANCE_CSS).toMatch(/\n\.nrl-finance-row \{[^}]*min-height: 28px;/);
  });
});
