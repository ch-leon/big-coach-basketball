import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { validDeckForWrite } from '../../src/core/saveValidation';
import { __setStorage, __unlockSaves, importSave, loadSlot, saveIfChanged, setActiveSlot } from '../../src/core/save';
import { getState, loadState, type GameState } from '../../src/core/state';
import { advanceWeek, advanceWeeks, clearHeldWeek, clearSeasonHooks, clearTickHooks, weekHeld } from '../../src/core/time';
import { CARDS } from '../../src/data/cards';
import type { CompetitionFixture } from '../../src/data/competition';
import { FINANCE_TIERS } from '../../src/data/financeRules';
import { deckCards, deckVersion } from '../../src/data/rogueliteDeck';
import { LOCAL_DERBY_RIVAL, ROGUELITE_SPONSOR_CARDS, type RogueliteSponsorId } from '../../src/data/rogueliteSponsors';
import { runMatch } from '../../src/match/league/match';
import { mkEvent } from '../../src/sim/events';
import { cardHandView, cardOfferView, drawOffer, pickBlocked, plantCard, playCard, playChosenCard, playPickCard, registerCardWeekSystem, takeCard } from '../../src/systems/cardWeek';
import { classifyReason, financeNet } from '../../src/systems/economy';
import { registerFixturesSystem } from '../../src/systems/fixtures';
import { prepareLeagueCareer, type LeagueCareerOptions } from '../../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { resolveLineup } from '../../src/systems/lineup';
import { registerPlayerMatchSystem } from '../../src/systems/matchday';
import { playerMatchSheet } from '../../src/systems/playerMatchSheet';
import { sponsorMatchFacts } from '../../src/systems/rogueliteSponsors';
import { expireImpossibleSponsorDeal, settleSponsorFixture, sponsorDealRefusal, sponsorProgressLine } from '../../src/systems/sponsorDeals';
import { ownLeague, ownsFixture } from '../../src/systems/sponsorFixture';
import { weekSnapshot, weekSummary } from '../../src/ui/weekSummary';
import { stubLocalStorage } from '../commercial/memStorage';

beforeEach(() => {
  __setStorage(stubLocalStorage());
  __unlockSaves();
  setActiveSlot(1);
});

afterEach(() => {
  clearHeldWeek();
  clearTickHooks();
  clearSeasonHooks();
  bus.clear();
  vi.unstubAllGlobals();
  __setStorage(null);
});

async function career(options: Partial<LeagueCareerOptions> = {}): Promise<GameState> {
  const base = await prepareLeagueCareer({ clubName: 'Hill', seed: 875, roguelite: true, ...options });
  if (base.roguelite) base.roguelite.opening.confirmed = true;
  const preview = previewLeagueEntry(base, 'au-local');
  if (!preview.ok) throw Error(preview.message);
  const start = acceptLeagueEntry(base, preview.preview);
  if (!start.ok) throw Error(start.message);
  return start.state;
}

function accepted<T>(value: T | string): T {
  if (typeof value === 'string') throw Error(value);
  return value;
}

function sign(state: GameState, id: string) {
  return accepted(playPickCard(accepted(plantCard(state, id)), 0)).state;
}

function reload(state: GameState) {
  const saved = importSave(JSON.stringify(state));
  if (!saved.ok) throw Error(saved.message);
  return saved.state;
}

function games(state: GameState) {
  const instance = ownLeague(state)!;
  return state.cardWeek!.sponsorDeal!.window!.fixtureIds.map(id => instance.fixtures.find(f => f.id === id)!);
}

function finish(state: GameState, fixture: CompetitionFixture, opts: {
  against?: number; forfeit?: boolean; tries?: number[]; sub?: boolean;
} = {}): GameState {
  const league = ownLeague(state)!;
  const home = state.clubId === fixture.homeId;
  const against = opts.against ?? 0;
  const rival = home ? fixture.awayId : fixture.homeId;
  const played: CompetitionFixture = { ...fixture, status: 'completed', result: {
    homeScore: home ? 16 : against, awayScore: home ? against : 16,
    winnerId: against > 16 ? rival : state.clubId, decider: opts.forfeit ? 'forfeit' : 'score',
  } };
  const before = { ...state, week: fixture.slot! };
  const sheet = playerMatchSheet(before, resolveLineup(before.lineup, before.squad), new Set());
  const players = [...sheet.roster!, ...(sheet.bench ?? [])];
  const facts = sponsorMatchFacts(before, fixture, sheet, {
    events: [
      ...(opts.tries ?? []).map(i => mkEvent(1, 'try', state.clubId, { player: players[i]!.name })),
      mkEvent(2, 'try', rival, { player: players[4]!.name }),
      mkEvent(3, 'try', state.clubId, { player: 'Nobody on the sheet' }),
    ],
    benchPlayed: opts.sub ? [sheet.bench![0]!.id!] : [],
  });
  const next = settleSponsorFixture(before, league, played, 0, facts);
  expect(settleSponsorFixture(next, league, played, 0, facts)).toBe(next);
  return next;
}

const contracts = [
  { id: 'cleanSheet', pay: 2.5, matches: 3 },
  { id: 'travellingFans', pay: 1.5, matches: 2 },
  { id: 'packedHill', pay: 2, matches: 2 },
  { id: 'keepThemQuiet', pay: 1.5, matches: 2 },
  { id: 'acrossThePark', pay: 2, matches: 3 },
  { id: 'benchSpark', pay: 2, matches: 3 },
  { id: 'localDerby', pay: 1.5, matches: 1 },
  { id: 'steadyHands', pay: 1.5, matches: 3 },
] satisfies { id: RogueliteSponsorId; pay: number; matches: number }[];

describe('Roguelite League sponsor deals', () => {
  it.each(contracts)('draws $id only in a match pick, saves its window and pays just once', async ({ id, pay, matches }) => {
    const state = await career();
    const deck = deckVersion(state);
    const exclude = deckCards(deck, 'match').filter(c => c.id !== id).map(c => c.id);
    const { offer } = drawOffer(state, 'match', [], { exclude });
    expect(offer?.cards).toEqual([{ cardId: id, kind: 'sponsor' }]);
    expect(drawOffer(state, 'starter', [], { exclude }).offer).toBeNull();
    for (const source of ['founding', 'library', 'decree'] as const) expect(deckCards(deck, source).some(c => c.id === id)).toBe(false);
    expect(CARDS.some(c => c.id === id)).toBe(false);
    const offered = accepted(plantCard(state, id));
    const face = cardOfferView(offered).cards[0]!;
    expect(face.effect).toContain('Pays $');
    expect(face.detail).toMatch(/W\d+ · (Home|Away) v /);
    expect(face.refusal).toBeNull();
    const held = reload(accepted(takeCard(offered, 0)));
    expect(cardHandView(held)[0]).toMatchObject({ title: face.title, effect: face.effect, level: 1 });
    const signed = reload(accepted(playCard(held, 0)).state);
    const payout = pay * FINANCE_TIERS.local.matchBase;
    expect(signed.cardWeek!.sponsorDeal).toMatchObject({ cardId: id, payout, matchesLeft: matches });
    const fixtures = games(signed);
    expect(fixtures).toHaveLength(matches);
    if (id === 'localDerby') {
      expect(face.detail).toContain('Broken Hill Brollys');
      expect([fixtures[0]!.homeId, fixtures[0]!.awayId]).toContain(LOCAL_DERBY_RIVAL);
    }
    const success = fixtures.reduce((s, f, i) => finish(s, f, {
      against: id === 'keepThemQuiet' ? 12 : i === matches - 1 || id === 'packedHill' ? 0 : 20,
      tries: i === matches - 1 ? [0, 1, 9] : [0, 0, 1], sub: true,
    }), signed);
    expect(success.cardWeek!.sponsorDeal).toBeUndefined();
    expect(success.cardWeek!.sponsorResult).toMatchObject({ cardId: id, payout, week: fixtures[matches - 1]!.slot });
    expect(success.money - signed.money).toBe(payout);
    expect(success.finance[0]!.sponsor - signed.finance[0]!.sponsor).toBe(payout);
    expect(financeNet(success.finance[0]!) - financeNet(signed.finance[0]!)).toBe(payout);
    expect(classifyReason('card: ' + face.title)).toBe('sponsor');
    const missed = fixtures.reduce((s, f) => finish(s, f, { against: 20, tries: [0, 0, 1], forfeit: id === 'steadyHands' }), signed);
    expect(missed.cardWeek!.sponsorResult).toMatchObject({ cardId: id, payout: 0 });
    expect(missed.money).toBe(state.money);
    const walkover = finish(signed, fixtures[0]!, { forfeit: true, tries: [0, 1, 9], sub: true });
    expect(walkover.money).toBe(state.money);
    if (['packedHill', 'keepThemQuiet', 'localDerby', 'steadyHands'].includes(id))
      expect(walkover.cardWeek!.sponsorResult?.payout).toBe(0);
    else expect(walkover.cardWeek!.sponsorDeal?.matchesLeft).toBe(matches - 1);
  });

  it('counts each scorer once, ignores non-participants and never invents missing evidence', async () => {
    const state = await career({ startingClub: 'academy' });
    const across = sign(state, 'acrossThePark');
    const [first, second] = games(across);
    const pending = finish(across, first!, { tries: [0, 1, 0, 9] });
    expect(sponsorProgressLine(pending)).toContain('2 of 3 try scorers');
    expect(finish(pending, second!, { tries: [2] }).cardWeek!.sponsorDeal?.matchesLeft).toBe(1);
    const bench = sign(state, 'benchSpark');
    expect(finish(bench, first!, { tries: [9] }).cardWeek!.sponsorDeal?.matchesLeft).toBe(2);
    expect(finish(bench, first!, { tries: [9], sub: true }).cardWeek!.sponsorResult?.payout).toBe(16000);
    const clean = sign(state, 'cleanSheet');
    expect(settleSponsorFixture(clean, ownLeague(clean)!, { ...first!, status: 'completed' })).toBe(clean);
  });

  it('counts same-name starters and a bench scorer by ID for the match pick', async () => {
    const state = await career({ startingClub: 'academy' });
    const across = sign(state, 'acrossThePark');
    const benchSpark = sign(state, 'benchSpark');
    const sheet = playerMatchSheet(state, resolveLineup(state.lineup, state.squad), new Set());
    const [first, second] = sheet.roster!;
    const [bench] = sheet.bench!;
    second!.name = first!.name;
    bench!.name = first!.name;
    const events = [
      mkEvent(1, 'try', state.clubId, { player: first!.name, playerId: first!.id! }),
      mkEvent(2, 'try', state.clubId, { player: first!.name, playerId: first!.id! }),
      mkEvent(3, 'try', state.clubId, { player: second!.name, playerId: second!.id! }),
      mkEvent(4, 'try', state.clubId, { player: bench!.name }),
    ];
    expect(sponsorMatchFacts(across, games(across)[0]!, sheet, { events, benchPlayed: [bench!.id!] }))
      .toMatchObject({ scorers: 2 });
    expect(sponsorMatchFacts(benchSpark, games(benchSpark)[0]!, sheet, { events, benchPlayed: [bench!.id!] }))
      .toMatchObject({ benchTry: false });
    events.push(mkEvent(5, 'try', state.clubId, { player: bench!.name, playerId: bench!.id! }));
    expect(sponsorMatchFacts(benchSpark, games(benchSpark)[0]!, sheet, { events, benchPlayed: [bench!.id!] }))
      .toMatchObject({ benchTry: true });
    expect(sponsorMatchFacts(benchSpark, games(benchSpark)[0]!, sheet, { events, benchPlayed: [] }))
      .toMatchObject({ benchTry: false });
  });

  it('locks the first pair at kick-off, then ends unpaid when an injured half is covered', async () => {
    const signed = sign(await career(), 'steadyHands');
    const [first, second] = games(signed);
    const started = finish(signed, first!);
    const [halfback, five] = started.cardWeek!.sponsorDeal!.window!.halves!;
    expect([halfback, five]).toEqual([started.lineup.starters[5], started.lineup.starters[4]]);
    expect(sponsorProgressLine(started)).toContain(started.squad.find(p => p.id === halfback)!.name);
    const injured = { ...started, squad: started.squad.map(p => p.id === five ? { ...p, injuredWeeks: 1 } : p) };
    expect(finish(injured, second!).cardWeek!.sponsorResult).toMatchObject({ cardId: 'steadyHands', payout: 0 });
  });

  it('uses official order, ignores neutral ground for venue deals, and refuses impossible deals', async () => {
    const state = await career();
    const league = ownLeague(state)!;
    league.fixtures.reverse();
    const own = league.fixtures.filter(f => ownsFixture(state, f)).sort((a, b) => a.slot! - b.slot!);
    const [first, second] = own;
    const pending = sign(state, 'cleanSheet');
    expect(games(pending)).toEqual(own.slice(0, 3));
    expect(finish(pending, second!).cardWeek).toBe(pending.cardWeek);
    const cup = { ...league, id: 'cup' };
    const cupWeek = { ...pending, week: first!.slot! };
    expect(settleSponsorFixture(cupWeek, cup, { ...first!, status: 'completed', result: { homeScore: 0, awayScore: 0, decider: 'draw' } })).toBe(cupWeek);
    first!.neutral = true;
    for (const id of ['packedHill', 'travellingFans'] as const) {
      const venues = games(sign(state, id));
      expect(venues).not.toContain(first);
      expect(venues.every(f => (id === 'packedHill' ? f.homeId : f.awayId) === state.clubId)).toBe(true);
    }
    const late = { ...state, week: own[own.length - 1]!.slot! + 1 };
    for (const { id } of contracts) expect(sponsorDealRefusal(late, id)).toBeTruthy();
    const held = accepted(takeCard(accepted(plantCard(state, 'keepThemQuiet')), 0));
    const expired = { ...held, week: late.week };
    expect(playCard(expired, 0)).toMatch(/2 League matches left/);
    expect(cardHandView(expired)[0]!.refusal).toMatch(/2 League matches left/);
    expect(expired.money).toBe(state.money);
    expect(sponsorDealRefusal({ ...state, squad: state.squad.slice(0, 9) }, 'benchSpark')).toMatch(/bench/);
    const derby = sign(state, 'localDerby');
    for (const f of own) if ([f.homeId, f.awayId].includes(LOCAL_DERBY_RIVAL)) f.status = 'cancelled';
    expect(sponsorDealRefusal(state, 'localDerby')).toMatch(/No League derby/);
    expect(expireImpossibleSponsorDeal(derby).cardWeek!.sponsorResult?.payout).toBe(0);
  });
});

it('rejects forged progress, a second deal, excluded careers and an action from a different slot', async () => {
  const state = await career();
  expect(ROGUELITE_SPONSOR_CARDS).toHaveLength(8);
  const signed = sign(state, 'steadyHands');
  const active = signed.cardWeek!.sponsorDeal!;
  const stale = accepted(plantCard(signed, 'cleanSheet'));
  expect(playPickCard(stale, 0)).toMatch(/already running/);
  expect(stale.cardWeek!.sponsorDeal).toEqual(active);
  for (const broken of [
    { ...active, payout: 1_000_000 },
    { ...active, matchesLeft: 2 },
    { ...active, window: { ...active.window, fixtureIds: [...active.window!.fixtureIds].reverse() } },
    { ...active, window: { ...active.window, halves: ['a', 'a'] } },
  ]) {
    const invalid = { ...signed, cardWeek: { ...signed.cardWeek!, sponsorDeal: broken } };
    expect(importSave(JSON.stringify(invalid)).ok).toBe(false);
    expect(validDeckForWrite(invalid as GameState)).toBe(false);
  }
  expect(validDeckForWrite(signed)).toBe(true);
  const held = accepted(takeCard(accepted(plantCard(state, 'cleanSheet')), 0));
  loadState(held);
  expect(saveIfChanged(held)).toBe(true);
  const other = await career({ roguelite: false, cardWeek: true });
  setActiveSlot(2);
  loadState(other);
  expect(playChosenCard('hand', 0, undefined, undefined, 'cleanSheet').ok).toBe(false);
  expect(getState()).toBe(other);
  expect(loadSlot(2).status).toBe('empty');
  const { deckVersion: _deckVersion, ...legacy } = state.roguelite!;
  for (const excluded of [other, { ...state, roguelite: legacy }, await career({ mickPreset: 'ready' }), await career({ pinnedPlaytest: true })]) {
    for (const { id } of contracts) expect(plantCard(excluded, id)).toEqual(expect.any(String));
    const injected = { ...excluded, cardWeek: held.cardWeek! };
    expect(cardHandView(injected)).toEqual([]);
    expect(playCard(injected, 0)).toEqual(expect.any(String));
    expect(importSave(JSON.stringify(injected)).ok).toBe(false);
    const deal = { ...excluded, cardWeek: sign(state, 'cleanSheet').cardWeek! };
    expect(sponsorProgressLine(deal)).toBeUndefined();
    const ignored = finish(deal, games(deal)[0]!);
    expect(ignored.cardWeek).toBe(deal.cardWeek);
    expect(ignored.money).toBe(deal.money);
  }
});

function watchAndReplay() {
  const kickoff = () => {
    let started: Parameters<typeof bus.emit<'match:started'>>[1] | undefined;
    const off = bus.on('match:started', match => { started = match; });
    try { advanceWeek(); } finally { off(); }
    if (!started) throw Error('Expected a League match');
    return started;
  };
  const before = getState();
  const first = kickoff();
  clearHeldWeek();
  loadState(reload(before));
  const match = kickoff();
  expect([match.home, match.away]).toEqual([first.home, first.away]);
  const result = runMatch(match.home, match.away, match.live);
  bus.emit('match:finished', { fixture: match.fixture, result });
  expect(weekHeld()).toBe(false);
  bus.emit('match:finished', { fixture: match.fixture, result });
}

it('keeps the same starters, progress, ledger and weekly news on watch, skip and reload', async () => {
  const initial = sign(await career(), 'steadyHands');
  const fixtures = games(initial);
  loadState(initial);
  registerFixturesSystem();
  registerPlayerMatchSystem();
  advanceWeeks(fixtures[0]!.slot! - initial.week);
  const prepared = getState();
  expect(prepared.cardWeek!.sponsorDeal).toEqual(initial.cardWeek!.sponsorDeal);
  const run = (slot: number, watch: boolean) => {
    setActiveSlot(slot);
    loadState(reload(prepared));
    const cash: number[] = [];
    const off = bus.on('money:changed', m => { if (m.reason === 'card: Steady Hands') cash.push(m.delta); });
    const timeline = fixtures.map(f => {
      if (f.slot! > getState().week) advanceWeeks(f.slot! - getState().week);
      const before = weekSnapshot(getState());
      if (watch) watchAndReplay();
      else advanceWeeks(1);
      const after = getState();
      expect(saveIfChanged(after)).toBe(true);
      const saved = loadSlot(slot);
      if (saved.status !== 'ok') throw Error(JSON.stringify(saved));
      expect(saved.state.cardWeek!.sponsorDeal).toEqual(after.cardWeek!.sponsorDeal);
      expect(saved.state.cardWeek!.sponsorResult).toEqual(after.cardWeek!.sponsorResult);
      expect(saved.state.finance).toEqual(after.finance);
      const news = weekSummary(before, weekSnapshot(after)).sponsor;
      loadState(saved.state);
      return { news, deal: after.cardWeek!.sponsorDeal, result: after.cardWeek!.sponsorResult, finance: after.finance, money: after.money };
    });
    off();
    expect(timeline[0]!.news).toContain('1 of 3 starts together');
    expect(timeline[1]!.news).toContain('2 of 3 starts together');
    expect(timeline[2]!.news).toContain('paid $12,000');
    expect(cash).toEqual([12_000]);
    return timeline;
  };
  expect(run(2, true)).toEqual(run(3, false));
}, 30_000);


it('signs after a played League match once the week has moved on, and saves, imports and rejects a skipped fixture', async () => {
  const initial = await career();
  loadState(initial);
  registerFixturesSystem();
  registerPlayerMatchSystem();
  registerCardWeekSystem();
  const own = ownLeague(initial)!.fixtures.filter(f => ownsFixture(initial, f)).sort((a, b) => a.slot! - b.slot!);
  const playNext = () => {
    let started: Parameters<typeof bus.emit<'match:started'>>[1] | undefined;
    for (let guard = 0; guard < 12 && !started; guard++) {
      const off = bus.on('match:started', match => { started = match; });
      try { advanceWeek(); } finally { off(); }
    }
    if (!started) throw Error('Expected a match');
    const week = getState().week;
    bus.emit('match:finished', { fixture: started.fixture, result: runMatch(started.home, started.away, started.live) });
    return week;
  };
  // Play through to the first League match and finish it.
  let playedWeek = 0;
  for (let guard = 0; guard < 6; guard++) {
    playedWeek = playNext();
    if (playedWeek === own[0]!.slot) break;
  }
  const after = getState();
  expect(playedWeek).toBe(own[0]!.slot);
  expect(ownLeague(after)!.fixtures.find(f => f.id === own[0]!.id)!.status).toBe('completed');
  // The played match's pick is offered only after the week has moved on.
  expect(after.week).toBe(playedWeek + 1);
  expect(pickBlocked(after)).toBeNull();
  expect(after.cardWeek!.offers.some(o => o.kind === 'match')).toBe(true);

  const signed = sign(after, 'cleanSheet');
  const window = signed.cardWeek!.sponsorDeal!.window!;
  expect(window.acceptedWeek).toBe(playedWeek + 1);
  expect(window.fixtureIds).toEqual(own.slice(1, 4).map(f => f.id));
  expect(validDeckForWrite(signed)).toBe(true);
  expect(saveIfChanged(signed)).toBe(true);
  expect(importSave(JSON.stringify(signed)).ok).toBe(true);

  // An edited save that skips a quoted fixture is still rejected.
  const deal = signed.cardWeek!.sponsorDeal!;
  const ids = window.fixtureIds;
  for (const fixtureIds of [[ids[0]!, ids[2]!, own[4]!.id], [ids[1]!, ids[2]!, own[4]!.id], [own[0]!.id, ids[0]!, ids[1]!]]) {
    const edited = { ...signed, cardWeek: { ...signed.cardWeek!, sponsorDeal: { ...deal, window: { ...window, fixtureIds } } } };
    expect(validDeckForWrite(edited as GameState)).toBe(false);
    expect(importSave(JSON.stringify(edited)).ok).toBe(false);
  }

  loadState(reload(signed));
  for (const f of own.slice(1, 4)) {
    if (!getState().cardWeek!.sponsorDeal) break;
    advanceWeeks(f.slot! + 1 - getState().week);
    const now = getState();
    expect(ownLeague(now)!.fixtures.find(x => x.id === f.id)!.status).toBe('completed');
    expect(validDeckForWrite(now)).toBe(true);
    expect(importSave(JSON.stringify(now)).ok).toBe(true);
  }
}, 30_000);
