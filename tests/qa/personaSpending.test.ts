// #1769: what the QA coaches buy, and the diary that says why when they buy nothing.
import { afterEach, describe, expect, it } from 'vitest';
import { createNewGame, getState, setState, type GameState, type Player } from '../../src/core/state';
import { __setStorage } from '../../src/core/save';
import { FACILITY_CATALOG, type FacilityDefId } from '../../src/data/facility';
import { STAFF_APPOINTMENT_PRICES } from '../../src/data/financeRules';
import { personaById, PERSONAS, STRATEGIES, type PersonaConfig } from '../../src/qa/personas';
import { leaguePersonaMarkdown, type LeaguePersonaResult } from '../../src/qa/personas/league';
import { createPersonaManager } from '../../src/qa/personas/policy';
import { buildFirstFree } from '../../src/qa/soak';
import { signingFee } from '../../src/systems/freeagency';
import { competitions, progress } from '../data/leagueCareerFixtures';

/** A League career with the club loop on: Video Room locked, Training Paddock open. */
function career(patch: Partial<GameState> = {}): GameState {
  const s = createNewGame('Spend FC', 1769);
  s.competitions = competitions(1, false);
  s.competitions.leagueCareer = { ...progress(), phase: 'active' };
  delete s.cardWeek;
  s.facilities = [];
  s.eventDeck = { ...s.eventDeck, pending: [] };
  Object.assign(s, patch);
  setState(s);
  return getState();
}
const base = personaById('min-maxer');
const coach = (patch: Partial<PersonaConfig> = {}) => createPersonaManager({ ...base, mistakeRate: 0, ...patch }, 1,
  { buildFirstFree, weeklyNet: () => 0, nextMatch: () => undefined });
const builder = (builds: FacilityDefId[], reserve = 0) => coach({
  facilities: { policy: 'invest', builds, reserve }, recruits: { ...base.recruits, policy: 'short', floor: 0 }, staff: { ...base.staff, roles: [] } });
const rated = (p: Player, id: string, position: Player['position'], rating: number): Player => ({
  ...p, id, name: id, position, injuredWeeks: 0, suspendedWeeks: 0,
  stats: Object.fromEntries(Object.keys(p.stats).map(k => [k, rating])) as unknown as Player['stats'],
});

describe('QA coach spending (#1769)', () => {
  afterEach(() => { createNewGame('Reset', 1); });

  it('skips a locked first choice and builds the next one', () => {
    career({ money: 200_000, unlocks: { facilities: ['trainingPaddock'] } as GameState['unlocks'] });
    const manager = builder(['videoRoom', 'trainingPaddock']);
    manager.weekly();
    expect(getState().facilities.map(f => f.defId)).toEqual(['trainingPaddock']);
    manager.weekly();
    manager.weekly();
    expect(getState().facilities[0]!.level).toBe(3);
    manager.weekly();
    expect(manager.takeSpending().skipped).toContainEqual({ kind: 'building', reason: 'locked', target: 'Video Room' });
  });

  it('blames cash, not a lock, when something open was in reach of more money', () => {
    const { cost } = FACILITY_CATALOG.trainingPaddock;
    career({ money: cost - 1, unlocks: { facilities: ['trainingPaddock'] } as GameState['unlocks'] });
    const manager = builder(['videoRoom', 'trainingPaddock']);
    manager.weekly();
    expect(manager.takeSpending().skipped).toContainEqual({ kind: 'building', reason: 'cannot afford', target: 'Training Paddock', price: cost });
  });

  it('builds one of everything before it upgrades', () => {
    career({ money: 500_000, unlocks: undefined });
    const manager = builder(['trainingPaddock', 'weightsRoom']);
    for (let n = 0; n < 4; n++) manager.weekly();
    expect(getState().facilities.map(f => [f.defId, f.level])).toEqual([['trainingPaddock', 2], ['weightsRoom', 2]]);
  });

  it('pays the Build screen\'s price for buildings and upgrades, sponsor discount included', () => {
    const s = createNewGame('x', 1);
    const sponsors = { ...s.clubLoop.sponsors, signed: ['boltsAndAll' as const], renewed: { boltsAndAll: s.season } };
    career({ money: 200_000, unlocks: undefined, clubLoop: { ...s.clubLoop, sponsors },
      facilities: [{ id: 'board', defId: 'sponsorBoard', level: 1, x: 0, y: 0 }] });
    const manager = builder(['weightsRoom']);
    const { cost } = FACILITY_CATALOG.weightsRoom;
    manager.weekly();
    expect(200_000 - getState().money).toBe(cost * 0.9);
    manager.weekly();
    expect(200_000 - getState().money).toBe(cost * 0.9 * 3);
    // The real upgrade path keeps what was spent, so a demolition refund is right.
    expect(getState().facilities.find(f => f.defId === 'weightsRoom')).toMatchObject({ level: 2, constructionSpend: cost * 0.9 * 3 });
    expect(manager.takeSpending().bought).toEqual([{ kind: 'building', name: 'Weights Room L2', cost: cost * 0.9 * 2 }]);
  });

  it('tells a price it cannot meet from one its own reserve rules out', () => {
    const { cost } = FACILITY_CATALOG.trainingPaddock;
    for (const [money, reason] of [[cost - 1, 'cannot afford'], [cost + 1, 'saving']] as const) {
      career({ money, unlocks: undefined });
      const manager = builder(['trainingPaddock'], 5_000);
      manager.weekly();
      expect(manager.takeSpending()).toMatchObject({ cashBefore: money, cashAfter: money, bought: [] });
      expect(manager.takeSpending().skipped).toContainEqual({ kind: 'building', reason, target: 'Training Paddock', price: cost });
    }
  });

  it('min-maxer signs the man who lifts the nine in his position, not the best overall', () => {
    const fresh = createNewGame('x', 1);
    const seedMan = fresh.squad[0]!;
    const agent = fresh.freeAgents.find(p => !p.junior)!;
    const spots: Player['position'][] = ['fullback', 'winger', 'winger', 'centre', 'five-eighth', 'halfback', 'hooker', 'prop', 'second-row',
      'winger', 'centre', 'second-row', 'lock', 'five-eighth', 'hooker', 'fullback', 'centre'];
    const squad = spots.map((position, i) => rated(seedMan, `own${i}`, position, position === 'halfback' ? 70 : position === 'prop' ? 35 : 50));
    const halfback = rated(agent, 'classy-half', 'halfback', 66);
    const prop = rated(agent, 'solid-prop', 'prop', 58);
    career({ money: 5_000_000, squad, freeAgents: [halfback, prop], playerPopulation: { ...getState().playerPopulation, shortlistIds: ['classy-half', 'solid-prop'] } });
    setState({ capAccount: { ...getState().capAccount, tier: 'premier' } });
    const manager = coach({ facilities: { ...base.facilities, policy: 'none' }, staff: { ...base.staff, roles: [] } });
    manager.weekly();
    expect(manager.takeSpending().bought.map(b => b.name)).toEqual(['solid-prop']);
  });

  it('reserves against the appointment fee a hire really costs', () => {
    const fee = STAFF_APPOINTMENT_PRICES.welfare;
    career({ money: fee + base.staff.reserve, unlocks: undefined });
    const manager = coach({ facilities: { ...base.facilities, policy: 'none' }, recruits: { ...base.recruits, policy: 'short', floor: 0 }, staff: { ...base.staff, roles: ['welfare'] } });
    manager.weekly();
    expect(manager.takeSpending().bought).toEqual([{ kind: 'staff', name: 'welfare', cost: fee }]);
  });

  it('spends on a match-day side before a building', () => {
    career({ unlocks: undefined });
    const agent = getState().freeAgents.find(p => !p.junior)!;
    const fee = signingFee(getState(), agent);
    setState({ squad: getState().squad.slice(0, 10), freeAgents: [agent], money: fee + FACILITY_CATALOG.trainingPaddock.cost - 1,
      playerPopulation: { ...getState().playerPopulation, shortlistIds: [agent.id] } });
    const manager = coach({ facilities: { ...base.facilities, reserve: 0 }, recruits: { ...base.recruits, reserve: 0 }, staff: { ...base.staff, roles: [] } });
    manager.weekly();
    expect(manager.takeSpending().bought.map(b => b.kind)).toEqual(['signing']);
    // The rule is for a coach improving the side; the others keep their usual order.
    setState({ squad: getState().squad.slice(0, 10), facilities: [], freeAgents: [agent], money: fee + FACILITY_CATALOG.trainingPaddock.cost - 1 });
    const casual = coach({ facilities: { ...base.facilities, reserve: 0 }, recruits: { ...base.recruits, policy: 'short', reserve: 0 }, staff: { ...base.staff, roles: [] } });
    casual.weekly();
    expect(casual.takeSpending().bought.map(b => b.kind)).toEqual(['building']);
  });
});

describe('spending strategies (#562)', () => {
  afterEach(() => { createNewGame('Reset', 1); });
  const championship = (money: number, patch: Partial<GameState['capAccount']> = {}): void => {
    career({ money });
    setState({ capAccount: { ...getState().capAccount, tier: 'championship', purchasedLevel: 0, ...patch }, facilities: [], freeAgents: [] });
  };
  const PRICE = 60_000; // Championship's first cap upgrade.
  const capCoach = (policy: 'first' | 'spare', reserve = 0) => coach({
    capUpgrade: { policy, reserve }, facilities: { policy: 'invest', builds: ['trainingPaddock'], reserve: 0 }, staff: { ...base.staff, roles: [] } });

  it('differs from the min-maxer only in what it does with cash', () => {
    expect(PERSONAS.some(p => STRATEGIES.includes(p))).toBe(false);
    for (const { id, label, goals, facilities, recruits, staff, capUpgrade, ...coaching } of STRATEGIES) {
      const { id: _i, label: _l, goals: _g, facilities: f, recruits: r, staff: st, ...same } = base;
      expect(personaById(id).label).toBe(label);
      expect(goals).toHaveLength(1);
      expect(capUpgrade).toBeDefined();
      expect(coaching).toEqual(same);
      expect({ ...facilities, reserve: 0 }).toEqual({ ...f, reserve: 0 });
      expect({ ...staff, reserve: 0 }).toEqual({ ...st, reserve: 0 });
      expect({ ...recruits, reserve: 0, coverReserve: 0 }).toEqual({ ...r, reserve: 0, coverReserve: 0 });
    }
  });

  it('buys a cap upgrade once a season at its real price', () => {
    const saved = new Map<string, string>(); // The purchase only stands once it is saved.
    __setStorage({ getItem: k => saved.get(k) ?? null, setItem: (k, v) => { saved.set(k, v); }, removeItem: k => { saved.delete(k); } });
    championship(200_000);
    const manager = capCoach('first');
    manager.weekly();
    expect(manager.takeSpending().bought).toContainEqual({ kind: 'cap', name: 'cap upgrade L1', cost: PRICE });
    manager.weekly();
    expect(manager.takeSpending().skipped).toContainEqual({ kind: 'cap', reason: 'nothing left', target: 'cap upgrade' });
    expect(getState().capAccount.purchasedLevel).toBe(1);
    __setStorage(null);
  });

  it('holds the price back from buildings only when the cap comes first', () => {
    for (const policy of ['first', 'spare'] as const) {
      championship(PRICE - 1);
      const manager = capCoach(policy);
      manager.weekly();
      const week = manager.takeSpending();
      expect(week.skipped).toContainEqual({ kind: 'cap', reason: 'cannot afford', target: 'cap upgrade', price: PRICE });
      expect(week.bought.map(b => b.kind)).toEqual(policy === 'first' ? [] : ['building']);
    }
  });

  it('counts held Card Week cap cards towards the limit, as the game does', () => {
    championship(200_000, { purchasedLevel: 2 });
    const card = { offered: { kind: 'capBoost' } };
    setState({ cardWeek: { hand: [card] } as unknown as NonNullable<GameState['cardWeek']> });
    const manager = capCoach('first');
    manager.weekly();
    expect(manager.takeSpending().skipped).toContainEqual({ kind: 'cap', reason: 'nothing left', target: 'cap upgrade' });
  });

  it('does not wait for a cap upgrade the Local league never sells', () => {
    championship(PRICE - 1, { tier: 'local' });
    const manager = capCoach('first');
    manager.weekly();
    const week = manager.takeSpending();
    expect(week.skipped).toContainEqual({ kind: 'cap', reason: 'locked', target: 'cap upgrade' });
    expect(week.bought.map(b => b.kind)).toEqual(['building']);
  });
});

describe('paired gaps in the League report (#1783)', () => {
  const run = (persona: string, seed: number, wins: number[], problems: string[] = []) => ({
    careerMode: 'league', cardWeek: false, pack: 'au', persona, difficulty: 'normal', seed, intervals: 0, saves: [], problems,
    seasons: wins.map((w, i) => ({ season: i + 1, status: 'complete', leagueId: 'au-local', wins: w, draws: 0, losses: 0, premiership: false, patience: 5,
      bestNine: 60, payroll: 0, capLevel: 0, cash: 0, spending: [], cardsKept: {}, cardsPlayed: {} })),
  }) as unknown as LeaguePersonaResult;
  const row = (report: string) => report.split('\n').filter(l => l.startsWith('| a |') && l.includes('['))[0];

  it('compares each coach with the others on the same seeds', () => {
    const report = leaguePersonaMarkdown([1, 2, 3].flatMap(s => [run('a', s, [8, 8]), run('b', s, [6, 7])]));
    expect(row(report)).toContain('| a | 3 | 3.0 [3.0, 3.0] * |');
    expect(report).not.toContain('left out');
  });

  it('leaves out a seed where a career broke, and says so', () => {
    const report = leaguePersonaMarkdown([1, 2, 3].flatMap(s => [s === 3 ? run('a', s, [8], ['boom']) : run('a', s, [8, 8]), run('b', s, [6, 7])]));
    expect(row(report)).toContain('| a | 2 | 3.0 [3.0, 3.0] * |');
    expect(report).toContain('**1 left out**');
  });
});
