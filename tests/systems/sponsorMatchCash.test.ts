// Signed sponsors pay at each match (#1020, docs/specs/club-loop-stage-3b-sponsors.md, Match cash):
// who is paying is fixed at kick-off, each is paid its percentage of the match base by its rule when
// the result is accepted, in the same change as the match's other cash, and the receipt keeps each amount.
import { beforeEach, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import type { CardWeekState } from '../../src/core/state';
import { createNewGame, getState, loadState, type Fixture, type GameState, type PlacedFacility } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { DEV_TEST_PREFIX } from '../../src/core/storageKeys';
import { createCompetitionInstance, competitionFixtureId } from '../../src/data/competition';
import { SPONSORS, SPONSOR_IDS, type SponsorId } from '../../src/data/sponsors';
import { freshCapAccount } from '../../src/systems/cap';
import { fixtureBridge } from '../../src/systems/competitionCalendar';
import { initLeague } from '../../src/systems/fixtures';
import { commitMatchState, freezeMatchIncome, reconcileMatchIncome, validMatchIncome } from '../../src/systems/matchIncome';
import { payingSponsors, sponsorPayments } from '../../src/systems/sponsors';
import { cupDefinition } from '../fixtures/competition';
import { competitions, progress } from '../data/leagueCareerFixtures';

beforeEach(() => setCareerNamespace(DEV_TEST_PREFIX));

const board = (level: 1 | 2 | 3): PlacedFacility => ({ id: 'board', defId: 'sponsorBoard', level, x: 0, y: 0 });
const FIRST_THREE: SponsorId[] = ['dazzasUtes', 'wanderingDimSim', 'dummyHalfPizza'];

type Outcome = 'win' | 'loss' | 'draw';
interface Setup { home?: boolean; trial?: boolean; neutral?: boolean; cardWeek?: boolean; marked?: boolean;
  signed?: SponsorId[]; boardLevel?: 0 | 1 | 2 | 3 }

/** A League career in the bottom league ($8,000 match base) with one scheduled match for the player. */
function setup({ home = true, trial = false, neutral = false, cardWeek = false, marked = true, signed = FIRST_THREE, boardLevel = 1 }: Setup = {}) {
  const base = createNewGame('Sponsor FC', 1020); initLeague(getState());
  const c = competitions(1, false);
  const rival = c.instances[0]!.entrantIds.find(id => id !== base.clubId)!;
  const entrants = home ? [base.clubId, rival] : [rival, base.clubId];
  const def = cupDefinition();
  const instance = createCompetitionInstance(trial
    ? { ...def, maxEntrants: 2, format: { kind: 'exhibition' }, stages: [{ id: 'trial', name: 'Trial', kind: 'exhibition', rounds: 1 }], rewards: [] }
    : def, base.season, 0, entrants);
  const actual = { id: competitionFixtureId(instance.id, 0), competitionId: instance.id,
    stageId: instance.definition.stages[0]!.id, round: 1, slot: 1, homeId: entrants[0]!, awayId: entrants[1]!,
    status: 'scheduled' as const, neutral };
  instance.fixtures = [actual]; instance.status = 'scheduled';
  const state: GameState = { ...base,
    capAccount: freshCapAccount('local'),
    league: { ...base.league, clubs: base.league.clubs.map(club => ({ ...club, capAccount: freshCapAccount('local') })) },
    facilities: boardLevel ? [board(boardLevel)] : [],
    clubLoop: { ...base.clubLoop, sponsors: { ...base.clubLoop.sponsors, signed, renewed: Object.fromEntries(signed.map(id => [id, base.season])) } },
    competitions: { ...c, instances: [...c.instances, instance], ...(marked ? { leagueCareer: { ...progress(), phase: 'active' } } : {}) },
  };
  // A Card Week career carries a card week; a League career with it off carries none.
  if (cardWeek) state.cardWeek = {} as CardWeekState; else delete state.cardWeek;
  return { state, fixture: fixtureBridge({ instance, fixture: actual }), rival };
}

/** Accept the result: the player's side wins, loses or draws, and the saved promise settles. */
function settle(state: GameState, f: Fixture, outcome: Outcome, decider: 'score' | 'forfeit' = 'score'): GameState {
  const playerHome = f.homeId === state.clubId;
  const win = outcome === 'win' ? 10 : outcome === 'draw' ? 10 : 0;
  const lose = outcome === 'win' ? 0 : outcome === 'draw' ? 10 : 10;
  const result = { homeScore: playerHome ? win : lose, awayScore: playerHome ? lose : win,
    ...(outcome === 'draw' ? {} : { winnerId: outcome === 'win' ? state.clubId : playerHome ? f.awayId : f.homeId }), decider };
  const c = state.competitions!;
  return reconcileMatchIncome({ ...state, competitions: { ...c, instances: c.instances.map(i => i.id !== f.competitionId ? i
    : { ...i, fixtures: i.fixtures.map(x => x.id !== f.id ? x : { ...x, status: 'completed' as const, result }) }) } });
}
function cancel(state: GameState, f: Fixture): GameState {
  const c = state.competitions!;
  return reconcileMatchIncome({ ...state, competitions: { ...c, instances: c.instances.map(i => i.id !== f.competitionId ? i
    : { ...i, fixtures: i.fixtures.map(x => x.id !== f.id ? x : { ...x, status: 'cancelled' as const }) }) } });
}

/** The cash a match gave the player, from a state frozen with `signed` against a control with none signed. */
function play(opts: Setup, outcome: Outcome) {
  const { state, fixture } = setup(opts);
  const control = setup({ ...opts, signed: [] });
  const paid = settle(freezeMatchIncome(state, fixture), fixture, outcome);
  const usual = settle(freezeMatchIncome(control.state, control.fixture), control.fixture, outcome);
  return { state, paid, usual, named: paid.matchIncome[0]!.receipt!.sponsors ?? [],
    extra: paid.money - state.money - (usual.money - control.state.money) };
}
const amounts = (p: { id: SponsorId; amount: number }[]) => Object.fromEntries(p.map(x => [x.id, x.amount]));

describe('the sponsors paying at kick-off', () => {
  it('are the signed ones inside the sign spaces that have a cash rule, in signing order', () => {
    const { state } = setup({ signed: ['bigRegs', 'shedsFm', 'dazzasUtes', 'wanderingDimSim', 'dummyHalfPizza'] });
    // Level 1 has three spaces: Big Reg's, Sheds FM (no cash) and Dazza's hold them.
    expect(payingSponsors(state)).toEqual(['bigRegs', 'dazzasUtes']);
    expect(payingSponsors({ ...state, facilities: [board(3)] })).toEqual(['bigRegs', 'dazzasUtes', 'wanderingDimSim', 'dummyHalfPizza']);
    expect(payingSponsors({ ...state, facilities: [] })).toEqual([]);
  });

  it('are saved on the kick-off record, and left off it when there are none', () => {
    const { state, fixture } = setup();
    expect(freezeMatchIncome(state, fixture).matchIncome[0]!.sponsors).toEqual(FIRST_THREE);
    const none = setup({ signed: [] });
    expect('sponsors' in freezeMatchIncome(none.state, none.fixture).matchIncome[0]!).toBe(false);
  });
});

describe('what each rule pays', () => {
  it.each([
    ['home', 'win', { dazzasUtes: 160, wanderingDimSim: 320, dummyHalfPizza: 400 }],
    ['home', 'loss', { dazzasUtes: 160, wanderingDimSim: 320 }],
    ['home', 'draw', { dazzasUtes: 160, wanderingDimSim: 320 }],
    ['away', 'win', { dazzasUtes: 160, dummyHalfPizza: 400 }],
    ['away', 'loss', { dazzasUtes: 160 }],
    ['neutral', 'win', { dazzasUtes: 160, dummyHalfPizza: 400 }],
    ['neutral', 'loss', { dazzasUtes: 160 }],
  ] as const)('in Local at %s with a %s', (venue, outcome, expected) => {
    expect(amounts(sponsorPayments(FIRST_THREE, 8_000, venue, outcome))).toEqual(expected);
  });

  it('is each sponsor\'s percentage of the match base, for every sponsor and every match base', () => {
    for (const base of [8_000, 12_000, 18_000]) {
      for (const id of SPONSOR_IDS) {
        const pay = SPONSORS[id].pay;
        expect(sponsorPayments([id], base, 'home', 'win')).toEqual(pay ? [{ id, amount: base * pay.percent / 100 }] : []);
      }
    }
  });
});

describe('a played match in a club loop career', () => {
  it('a Local home win with Dazza\'s, the Dim Sim and the pizza shop pays $160, $320 and $400 on top, once', () => {
    const { paid, named, extra, state } = play({ home: true }, 'win');
    expect(named).toEqual([{ id: 'dazzasUtes', amount: 160 }, { id: 'wanderingDimSim', amount: 320 }, { id: 'dummyHalfPizza', amount: 400 }]);
    expect(extra).toBe(880);
    expect(paid.matchIncome[0]!.matchBase).toBe(8_000);
    // The books' sponsor line holds the Sponsor Board's $240 and the three named sponsors.
    expect(paid.finance.find(b => b.season === state.season)!.sponsor).toBe(240 + 880);
    expect(paid.matchIncome[0]!.receipt!.home.sponsor).toBe(240);
    // Settling again changes nothing.
    expect(reconcileMatchIncome(paid)).toBe(paid);
    expect(validMatchIncome(paid.matchIncome, { season: paid.season, league: paid.league, competitions: paid.competitions, clubId: paid.clubId })).toBe(true);
  });

  it('an away loss pays Dazza\'s $160 only', () => {
    const { named, extra } = play({ home: false }, 'loss');
    expect(named).toEqual([{ id: 'dazzasUtes', amount: 160 }]);
    expect(extra).toBe(160);
  });

  it('an away win pays Dazza\'s and the pizza shop; a home draw pays Dazza\'s and the Dim Sim', () => {
    expect(amounts(play({ home: false }, 'win').named)).toEqual({ dazzasUtes: 160, dummyHalfPizza: 400 });
    expect(amounts(play({ home: true }, 'draw').named)).toEqual({ dazzasUtes: 160, wanderingDimSim: 320 });
  });

  it('a neutral ground is not the club\'s own ground, so the Dim Sim does not pay', () => {
    expect(amounts(play({ home: true, neutral: true }, 'win').named)).toEqual({ dazzasUtes: 160, dummyHalfPizza: 400 });
  });

  it('pays a sponsor in the sign spaces and not one past them', () => {
    const { named } = play({ signed: ['shedsFm', 'crackinBacks', 'studsAndDuds', 'bigRegs'], boardLevel: 1 }, 'win');
    // Sheds FM, Crackin' Backs and Studs & Duds hold the three spaces; Big Reg's has none.
    expect(amounts(named)).toEqual({ crackinBacks: 160, studsAndDuds: 240 });
  });

  it('keeps the cash by sponsor on the receipt, and the other lines as they were', () => {
    const { paid, usual } = play({ home: true }, 'win');
    const { sponsors, ...quotes } = paid.matchIncome[0]!.receipt!;
    expect(sponsors).toHaveLength(3);
    expect(quotes).toEqual(usual.matchIncome[0]!.receipt);
  });

  it('every other club\'s cash, and the rival\'s side of the receipt, are what they were before', () => {
    const { paid, usual } = play({ home: true }, 'win');
    expect(paid.league.clubs).toEqual(usual.league.clubs);
    expect(paid.matchIncome[0]!.receipt!.away).toEqual(usual.matchIncome[0]!.receipt!.away);
  });
});

describe('matches that pay nothing', () => {
  it('a trial pays no sponsor', () => {
    const { named, extra, paid } = play({ trial: true }, 'win');
    expect(named).toEqual([]);
    expect(extra).toBe(0);
    expect(paid.matchIncome[0]!.sponsors).toBeUndefined();
  });

  it('a forfeit pays no sponsor', () => {
    const { state, fixture } = setup();
    const frozen = freezeMatchIncome(state, fixture);
    expect(frozen.matchIncome[0]!.sponsors).toEqual(FIRST_THREE);
    const settled = settle(frozen, fixture, 'win', 'forfeit');
    expect(settled.matchIncome[0]!.receipt!.sponsors).toBeUndefined();
    expect(settled.money).toBe(state.money);
  });

  it('a cancelled match pays no sponsor', () => {
    const { state, fixture } = setup();
    const settled = cancel(freezeMatchIncome(state, fixture), fixture);
    expect(settled.matchIncome[0]!.receipt!.sponsors).toBeUndefined();
    expect(settled.money).toBe(state.money);
  });

  it('a match the player\'s club is not in records no sponsor', () => {
    const { state, fixture } = setup();
    const other = state.league.clubs.filter(c => c.id !== state.clubId).slice(0, 2).map(c => c.id);
    const away = { ...fixture, homeId: other[0]!, awayId: other[1]! };
    const c = state.competitions!;
    const moved = { ...state, competitions: { ...c, instances: c.instances.map(i => i.id !== fixture.competitionId ? i
      : { ...i, fixtures: i.fixtures.map(x => ({ ...x, homeId: away.homeId, awayId: away.awayId })) }) } };
    expect(freezeMatchIncome(moved, away).matchIncome[0]!.sponsors).toBeUndefined();
  });
});

describe('when a sponsor signs', () => {
  it('one signed after kick-off pays from the next match, not this one', () => {
    const { state, fixture } = setup({ signed: ['dazzasUtes'] });
    const frozen = freezeMatchIncome(state, fixture);
    const later = { ...frozen, clubLoop: { ...frozen.clubLoop, sponsors: { ...frozen.clubLoop.sponsors,
      renewed: { ...frozen.clubLoop.sponsors.renewed, dummyHalfPizza: frozen.season }, signed: ['dazzasUtes', 'dummyHalfPizza'] as SponsorId[] } } };
    const settled = settle(later, fixture, 'win');
    expect(settled.matchIncome[0]!.receipt!.sponsors).toEqual([{ id: 'dazzasUtes', amount: 160 }]);
    // The next match's kick-off sees both.
    const next = { ...later, matchIncome: [] };
    expect(freezeMatchIncome(next, fixture).matchIncome[0]!.sponsors).toEqual(['dazzasUtes', 'dummyHalfPizza']);
  });

  it('a sponsor that leaves its sign space after kick-off is still paid for this match', () => {
    const { state, fixture } = setup();
    const frozen = freezeMatchIncome(state, fixture);
    const settled = settle({ ...frozen, facilities: [] }, fixture, 'win');
    expect(amounts(settled.matchIncome[0]!.receipt!.sponsors!)).toEqual({ dazzasUtes: 160, wanderingDimSim: 320, dummyHalfPizza: 400 });
  });

  it('a retried kick-off keeps the sponsors it recorded the first time', () => {
    const { state, fixture } = setup({ signed: ['dazzasUtes'] });
    const frozen = freezeMatchIncome(state, fixture);
    const later = { ...frozen, clubLoop: { ...frozen.clubLoop, sponsors: { ...frozen.clubLoop.sponsors,
      renewed: Object.fromEntries(FIRST_THREE.map(id => [id, frozen.season])), signed: FIRST_THREE } } };
    expect(freezeMatchIncome(later, fixture)).toBe(later);
    expect(later.matchIncome[0]!.sponsors).toEqual(['dazzasUtes']);
  });
});

describe('paid once', () => {
  it('a reload and a second reconcile pay nothing more', () => {
    const { state, fixture } = setup();
    const paid = settle(freezeMatchIncome(state, fixture), fixture, 'win');
    const reloaded = JSON.parse(JSON.stringify(paid)) as GameState;
    expect(reconcileMatchIncome(reloaded)).toEqual(paid);
    expect(reconcileMatchIncome(reconcileMatchIncome(reloaded)).money).toBe(paid.money);
  });

  it('a saved kick-off reloaded before the result pays the same sponsors once', () => {
    const { state, fixture } = setup();
    const frozen = JSON.parse(JSON.stringify(freezeMatchIncome(state, fixture))) as GameState;
    const once = settle(frozen, fixture, 'win');
    expect(once.matchIncome[0]!.receipt!.sponsors).toHaveLength(3);
    expect(settle(once, fixture, 'win')).toEqual(once);
  });

  it('committing the settled state announces the sponsors\' cash once, on the sponsor line', () => {
    const { state, fixture } = setup();
    const paid = settle(freezeMatchIncome(state, fixture), fixture, 'win');
    const seen: { reason: string; delta: number }[] = [];
    bus.clear();
    loadState(state);
    const off = bus.on('money:changed', e => { seen.push({ reason: e.reason, delta: e.delta }); });
    try {
      commitMatchState(paid);
      commitMatchState(paid);
    } finally { off(); }
    expect(seen.filter(e => e.reason === 'sponsor')).toEqual([{ reason: 'sponsor', delta: 240 + 880 }]);
  });
});

// Dummy-Half Pizza's perk (#1021, Perks): +3 Protein after a win, on the matches its cash is paid.
describe('the pizza shop\'s feed', () => {
  const gained = (opts: Setup, outcome: Outcome) => { const { state, paid } = play(opts, outcome); return paid.clubLoop.electrolytes - state.clubLoop.electrolytes; };

  it('a win pays 3 Protein with the pizza shop\'s cash, home, away or neutral', () => {
    expect(gained({ home: true }, 'win')).toBe(3);
    expect(gained({ home: false }, 'win')).toBe(3);
    expect(gained({ neutral: true }, 'win')).toBe(3);
  });

  it('a loss, a draw, a trial, a forfeit and a cancelled match pay none', () => {
    expect(gained({}, 'loss')).toBe(0);
    expect(gained({}, 'draw')).toBe(0);
    expect(gained({ trial: true }, 'win')).toBe(0);
    const { state, fixture } = setup();
    const frozen = freezeMatchIncome(state, fixture);
    expect(settle(frozen, fixture, 'win', 'forfeit').clubLoop).toEqual(state.clubLoop);
    expect(cancel(frozen, fixture).clubLoop).toEqual(state.clubLoop);
  });

  it('only the pizza shop feeds the club: every other sponsor pays cash alone', () => {
    expect(gained({ signed: ['dazzasUtes', 'wanderingDimSim', 'crackinBacks'] }, 'win')).toBe(0);
    expect(gained({ signed: SPONSOR_IDS.filter(id => id !== 'dummyHalfPizza'), boardLevel: 3 }, 'win')).toBe(0);
    expect(gained({ signed: [] }, 'win')).toBe(0);
  });

  it('stops with the cash when the pizza shop is outside the sign spaces, and comes back with space', () => {
    const signed: SponsorId[] = ['dazzasUtes', 'wanderingDimSim', 'crackinBacks', 'dummyHalfPizza'];
    expect(gained({ signed, boardLevel: 1 }, 'win')).toBe(0);
    expect(gained({ signed, boardLevel: 2 }, 'win')).toBe(3);
    expect(gained({ signed, boardLevel: 0 }, 'win')).toBe(0);
  });

  it('a Card Week career gets none', () => {
    expect(gained({ cardWeek: true }, 'win')).toBe(0);
  });

  it('nothing else in the club loop moves, and a second reconcile pays no more', () => {
    const { state, paid } = play({}, 'win');
    expect(paid.clubLoop).toEqual({ ...state.clubLoop, electrolytes: state.clubLoop.electrolytes + 3 });
    expect(reconcileMatchIncome(paid)).toEqual(paid);
    expect(reconcileMatchIncome(JSON.parse(JSON.stringify(paid)) as GameState).clubLoop.electrolytes).toBe(paid.clubLoop.electrolytes);
  });

  it('committing the settled state installs the 3 once, however often it is committed', () => {
    const { state, fixture } = setup();
    const paid = settle(freezeMatchIncome(state, fixture), fixture, 'win');
    bus.clear();
    loadState(state);
    commitMatchState(paid);
    expect(getState().clubLoop.electrolytes).toBe(state.clubLoop.electrolytes + 3);
    commitMatchState(paid);
    commitMatchState(reconcileMatchIncome(getState()));
    expect(getState().clubLoop.electrolytes).toBe(state.clubLoop.electrolytes + 3);
    // Protein spent since the result are not handed back by a late commit.
    loadState({ ...getState(), clubLoop: { ...getState().clubLoop, electrolytes: 1 } });
    commitMatchState(paid);
    expect(getState().clubLoop.electrolytes).toBe(1);
  });

  it('committing a loss leaves the Protein alone', () => {
    const { state, fixture } = setup();
    const lost = settle(freezeMatchIncome(state, fixture), fixture, 'loss');
    bus.clear();
    loadState(state);
    commitMatchState(lost);
    expect(getState().clubLoop.electrolytes).toBe(state.clubLoop.electrolytes);
  });
});

describe('what does not change', () => {
  it('a career with no sponsors gets the cash it did before, with no new fields', () => {
    const { paid, usual, state } = play({ signed: [] }, 'win');
    expect(paid.money - state.money).toBe(usual.money - state.money);
    expect(paid.matchIncome[0]).toEqual(usual.matchIncome[0]);
    expect('sponsors' in paid.matchIncome[0]!).toBe(false);
    expect('sponsors' in paid.matchIncome[0]!.receipt!).toBe(false);
  });

  it('a career with a Sponsor Board and no signed sponsor gets the board\'s cash only', () => {
    const { paid, state } = play({ signed: [] }, 'win');
    expect(paid.matchIncome[0]!.receipt!.home.sponsor).toBe(240);
    expect(paid.finance.find(b => b.season === state.season)!.sponsor).toBe(240);
  });

  it('a Card Week career pays no named sponsor, whatever its clubLoop holds', () => {
    const { named, extra, paid } = play({ cardWeek: true }, 'win');
    expect(named).toEqual([]);
    expect(extra).toBe(0);
    expect(paid.matchIncome[0]!.sponsors).toBeUndefined();
  });

  it('a career outside the League careers pays no named sponsor', () => {
    expect(play({ marked: false }, 'win').extra).toBe(0);
  });

  it('the Sponsor Board\'s own cash is the same with or without the named sponsors', () => {
    const { paid, usual } = play({ boardLevel: 3, signed: [...FIRST_THREE] }, 'win');
    expect(paid.matchIncome[0]!.receipt!.home).toEqual(usual.matchIncome[0]!.receipt!.home);
    expect(paid.matchIncome[0]!.receipt!.home.sponsor).toBe(1_440);
  });
});

describe('save validation', () => {
  const ok = (s: GameState) => validMatchIncome(s.matchIncome, { season: s.season, league: s.league, competitions: s.competitions, clubId: s.clubId, cardWeek: s.cardWeek });
  const settled = () => { const { state, fixture } = setup(); return settle(freezeMatchIncome(state, fixture), fixture, 'win'); };
  const edit = (s: GameState, change: (r: Record<string, unknown>) => void): GameState => {
    const copy = JSON.parse(JSON.stringify(s)) as GameState; change(copy.matchIncome[0] as unknown as Record<string, unknown>); return copy;
  };

  it('accepts a kick-off record with sponsors, a settled receipt with them, and an older one without', () => {
    expect(ok(freezeMatchIncome(setup().state, setup().fixture))).toBe(true);
    expect(ok(settled())).toBe(true);
    const { state, fixture } = setup({ signed: [] });
    expect(ok(settle(freezeMatchIncome(state, fixture), fixture, 'win'))).toBe(true);
  });

  it.each([
    ['an unknown sponsor on the record', (r: Record<string, unknown>) => { r.sponsors = ['nobody']; }],
    ['a sponsor that pays no cash on the record', (r: Record<string, unknown>) => { r.sponsors = ['shedsFm']; }],
    ['an empty list on the record', (r: Record<string, unknown>) => { r.sponsors = []; }],
    ['a repeated sponsor on the record', (r: Record<string, unknown>) => { r.sponsors = ['dazzasUtes', 'dazzasUtes']; }],
    ['a record list that is not a list', (r: Record<string, unknown>) => { r.sponsors = 'dazzasUtes'; }],
    ['a payment for a sponsor that was not paying', (r: Record<string, unknown>) => { (r.receipt as Record<string, unknown>).sponsors = [{ id: 'bigRegs', amount: 480 }]; }],
    ['a fractional payment', (r: Record<string, unknown>) => { (r.receipt as { sponsors: { amount: number }[] }).sponsors[0]!.amount = 160.5; }],
    ['a zero payment', (r: Record<string, unknown>) => { (r.receipt as { sponsors: { amount: number }[] }).sponsors[0]!.amount = 0; }],
    ['a negative payment', (r: Record<string, unknown>) => { (r.receipt as { sponsors: { amount: number }[] }).sponsors[0]!.amount = -160; }],
    ['an amount that is not the rule\'s', (r: Record<string, unknown>) => { (r.receipt as { sponsors: { amount: number }[] }).sponsors[0]!.amount = 1_600; }],
    ['a repeated payment', (r: Record<string, unknown>) => { const s = (r.receipt as { sponsors: unknown[] }).sponsors; s[1] = s[0]; }],
    ['a payment missing from the receipt', (r: Record<string, unknown>) => { delete (r.receipt as Record<string, unknown>).sponsors; }],
    ['an unknown key on a payment', (r: Record<string, unknown>) => { (r.receipt as { sponsors: Record<string, unknown>[] }).sponsors[0]!.extra = 1; }],
    ['an unknown key on the receipt', (r: Record<string, unknown>) => { (r.receipt as Record<string, unknown>).bonus = 1; }],
    ['sponsors on a trial', (r: Record<string, unknown>) => { r.kind = 'trial'; }],
  ])('refuses %s', (_name, change) => {
    expect(ok(edit(settled(), change))).toBe(false);
  });

  it('refuses sponsors on a Card Week career or an unmarked one, and on a match the club is not in', () => {
    const s = settled();
    expect(ok({ ...s, cardWeek: {} as CardWeekState })).toBe(false);
    const { leagueCareer: _marked, ...unmarked } = s.competitions!;
    expect(ok({ ...s, competitions: unmarked })).toBe(false);
    expect(ok({ ...s, clubId: 'somebody-else' as unknown as 'player' })).toBe(false);
  });
});
