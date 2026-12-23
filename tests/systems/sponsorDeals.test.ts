// The played final uses the 100m match witness.
import '../helpers/onField100';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { selectPack } from '../../src/content';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, loadCareer, loadSlot, migrateState, saveIfChanged, setActiveSlot } from '../../src/core/save';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { slotKey } from '../../src/core/storageKeys';
import { advanceWeek, advanceWeeks, clearHeldWeek, clearSeasonHooks, clearTickHooks, weekHeld } from '../../src/core/time';
import { type CompetitionFixture, type CompetitionResult } from '../../src/data/competition';
import { WEEKLY_FATIGUE } from '../../src/data/cards';
import { FINANCE_TIERS } from '../../src/data/financeRules';
import { cardHandView, plantCard, playChosenCard, playPickCard, takeCard } from '../../src/systems/cardWeek';
import { runMatch } from '../../src/match/league/match';
import { createCardPolicy } from '../../src/qa/personas/cardWeek';
import { PERSONAS } from '../../src/qa/personas';
import { classifyReason, financeNet } from '../../src/systems/economy';
import { registerFixturesSystem } from '../../src/systems/fixtures';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { leagueSeasonView } from '../../src/systems/leagueSeasonView';
import { resolveLineup } from '../../src/systems/lineup';
import { registerPlayerMatchSystem } from '../../src/systems/matchday';
import { chooseOpenCupEntry, previewOpenCupEntry, requestOpenCupWithdrawal } from '../../src/systems/openCupEntry';
import { settleSponsorFixture, sponsorDealRefusal, sponsorProgressLine } from '../../src/systems/sponsorDeals';
import { weekSummary, weekSnapshot } from '../../src/ui/weekSummary';
import { stubLocalStorage } from '../commercial/memStorage';
import { asCurrent } from '../helpers/clubLoop';

const BASE = FINANCE_TIERS.local.matchBase;

function success<T>(result: T | string): T {
  if (typeof result === 'string') throw new Error(result);
  return result;
}

async function career(cardWeek = true, seed = 875): Promise<GameState> {
  selectPack('au');
  const bytes = stubLocalStorage();
  vi.stubGlobal('localStorage', bytes);
  __setStorage(bytes);
  __unlockSaves();
  setActiveSlot(1);
  const prepared = await prepareLeagueCareer({ clubName: 'Sponsor FC', seed, cardWeek });
  const preview = previewLeagueEntry(prepared, prepared.competitions!.world!.profile.startingDivisionId);
  if (!preview.ok) throw new Error(preview.message);
  const started = acceptLeagueEntry(prepared, preview.preview);
  if (!started.ok) throw new Error(started.message);
  return started.state;
}

function enterCup(state: GameState): GameState {
  install(state);
  advanceWeeks(state.competitions!.openCupEntry!.current.deadline - 1 - state.week);
  const registration = getState();
  const offered = previewOpenCupEntry(registration);
  if (!offered.ok) throw new Error(offered.message);
  const entered = chooseOpenCupEntry(registration, { ...offered.preview, choice: 'enter' });
  if (!entered.ok) throw new Error(entered.message);
  loadState(entered.state);
  return entered.state;
}

function install(state: GameState): void {
  loadState(state);
  registerFixturesSystem();
  registerPlayerMatchSystem();
}

function beforeCupTie(state: GameState): GameState {
  enterCup(state);
  for (let n = 0; n < 13 && sponsorDealRefusal(getState(), 'cupNight'); n++) advanceWeeks(1);
  expect(sponsorDealRefusal(getState(), 'cupNight')).toBeNull();
  return getState();
}

function ownLeagueFixture() {
  const view = leagueSeasonView(getState())!;
  return view.fixtures.find(f => f.instance.id === view.instance.id && f.stageKind === 'league' && f.status === 'scheduled'
    && [f.fixture.homeId, f.fixture.awayId].includes(getState().clubId))!;
}

function kickoff() {
  let match: Parameters<typeof bus.emit<'match:started'>>[1] | undefined;
  const off = bus.on('match:started', started => { match = started; });
  advanceWeek();
  off();
  expect(weekHeld()).toBe(true);
  if (!match) throw new Error('Expected a watched match');
  return match;
}

function finish(match: ReturnType<typeof kickoff>) {
  const result = runMatch(match.home, match.away, match.live);
  bus.emit('match:finished', { fixture: match.fixture, result });
  expect(weekHeld()).toBe(false);
  return result;
}

function play(state: GameState, cardId: string): GameState {
  return success(playPickCard(success(plantCard(state, cardId)), 0)).state;
}

function completed(fixture: CompetitionFixture, winnerId?: string, decider: CompetitionResult['decider'] = 'score'): CompetitionFixture {
  return { ...fixture, status: 'completed', result: { homeScore: 0, awayScore: 0, ...(winnerId ? { winnerId } : {}), decider } };
}

afterEach(() => {
  clearHeldWeek();
  clearTickHooks();
  clearSeasonHooks();
  bus.clear();
  vi.unstubAllGlobals();
  __setStorage(null);
});

describe('sponsor deals', () => {
  it.each([
    { id: 'winningRun', pay: BASE * 2.5, met: [true, false, true, true], missed: [false, false, false] },
    { id: 'cupNight', pay: BASE * 1.5, met: [true], missed: [false] },
    { id: 'youngGuns', pay: BASE * 2, met: [true, true, true, true], missed: [true, false] },
  ])('pays the quoted amount exactly when $id succeeds and nothing when it fails', async ({ id, pay, met, missed }) => {
    let state = await career();
    if (id === 'cupNight') state = beforeCupTie(state);
    const view = leagueSeasonView(state)!;
    const fixtures = view.fixtures.filter(f => (id === 'cupNight' ? f.instance.definition.name === 'Open Cup' : f.instance.id === view.instance.id)
      && f.status === 'scheduled' && [f.fixture.homeId, f.fixture.awayId].includes(state.clubId));
    const deal = play(state, id);
    expect(deal.cardWeek!.sponsorDeal?.payout).toBe(pay);
    const run = (steps: boolean[]) => steps.reduce((next, matched, index) => {
      const { instance, fixture } = fixtures[index]!;
      const rival = fixture.homeId === state.clubId ? fixture.awayId : fixture.homeId;
      return settleSponsorFixture({ ...next, week: fixture.slot! }, instance,
        completed(fixture, matched ? state.clubId : rival), matched ? 2 : 1);
    }, deal);
    const won = run(met);
    const lost = run(missed);
    expect(won.money - state.money).toBe(pay);
    expect(lost.money).toBe(state.money);
    expect(lost.boardPatience).toBe(state.boardPatience);
    expect(won.cardWeek!.sponsorDeal).toBeUndefined();
    expect(lost.cardWeek!.sponsorDeal).toBeUndefined();
    expect(won.cardWeek!.sponsorResult?.payout).toBe(pay);
    expect(lost.cardWeek!.sponsorResult?.payout).toBe(0);
    expect(won.finance[0]!.sponsor - state.finance[0]!.sponsor).toBe(pay);
    expect(financeNet(won.finance[0]!) - financeNet(state.finance[0]!)).toBe(pay);
  }, 30_000);

  it('refuses a second deal in Pick and Hand and leaves the saved hand and keeps intact', async () => {
    const state = play(await career(), 'winningRun');
    const held = success(takeCard(success(plantCard(state, 'youngGuns')), 0));
    const offered = success(plantCard(held, 'youngGuns'));
    loadState(offered);
    expect(saveIfChanged(offered)).toBe(true);
    const saved = loadSlot(1);
    const grant = offered.cardWeek!.offers[0]!.grant!;
    expect(playChosenCard('pick', 0, undefined, grant)).toMatchObject({ ok: false, reason: expect.stringContaining('Winning run: 0 of 3 wins, 5 matches left') });
    expect(playChosenCard('hand', 0)).toMatchObject({ ok: false, reason: expect.stringContaining('Winning run: 0 of 3 wins, 5 matches left') });
    expect(getState()).toBe(offered);
    expect(loadSlot(1)).toEqual(saved);
    expect(cardHandView(offered)[0]).toMatchObject({ level: 1, type: 'Sponsor', family: 'Club', price: 0 });
    const copies = success(takeCard(offered, 0));
    expect(copies.cardWeek!.hand.map(h => [h.cardId, h.level])).toEqual([['youngGuns', 1], ['youngGuns', 1]]);
  });

  it('counts own scheduled League games and finals, and excludes trials, rivals, and pending finals', async () => {
    const state = await career();
    const view = leagueSeasonView(state)!;
    const own = view.fixtures.filter(f => f.instance.id === view.instance.id && f.stageKind === 'league'
      && [f.fixture.homeId, f.fixture.awayId].includes(state.clubId));
    const future = own.slice(-3);
    const late = { ...state, week: future[0]!.slot! };
    expect(sponsorDealRefusal(late, 'winningRun')).toMatch(/5 League matches/);
    expect(sponsorDealRefusal(late, 'youngGuns')).toMatch(/4 League matches/);
    const stage = view.instance.definition.stages.find(s => s.kind === 'knockout')!;
    const final: CompetitionFixture = { ...future[2]!.fixture, stageId: stage.id, id: 'known-final', slot: stage.slotIds![0]! };
    const withFinal = (status: CompetitionFixture['status']): GameState => ({ ...late, competitions: { ...late.competitions!,
      instances: late.competitions!.instances.map(i => i === view.instance ? { ...i, fixtures: [...i.fixtures, { ...final, status }] } : i) } });
    expect(sponsorDealRefusal(withFinal('pending'), 'youngGuns')).toMatch(/4 League matches/);
    expect(sponsorDealRefusal(withFinal('scheduled'), 'youngGuns')).toBeNull();
    expect(sponsorDealRefusal(state, 'cupNight')).toMatch(/Open Cup/);
  });

  it('ignores a Cup walkover and a rival fixture', async () => {
    const state = beforeCupTie(await career());
    const deal = play(state, 'cupNight');
    const next = leagueSeasonView(state)!.fixtures.find(f => f.instance.definition.name === 'Open Cup'
      && [f.fixture.homeId, f.fixture.awayId].includes(state.clubId))!;
    expect(settleSponsorFixture(deal, next.instance, completed(next.fixture, state.clubId, 'forfeit'))).toBe(deal);
    const rival = next.instance.fixtures.find(f => ![f.homeId, f.awayId].includes(state.clubId))!;
    expect(settleSponsorFixture(deal, next.instance, completed(rival, rival.homeId))).toBe(deal);
  }, 30_000);

  it('uses up a League forfeit without treating it as a sponsor win', async () => {
    const state = play(await career(), 'winningRun');
    const view = leagueSeasonView(state)!;
    const { instance, fixture } = view.fixtures.find(f => f.instance.id === view.instance.id && f.stageKind === 'league'
      && [f.fixture.homeId, f.fixture.awayId].includes(state.clubId))!;
    const after = settleSponsorFixture({ ...state, week: fixture.slot! }, instance, completed(fixture, state.clubId, 'forfeit'));
    expect(after.cardWeek!.sponsorDeal).toMatchObject({ matchesLeft: 4, wins: 0 });
    expect(after.money).toBe(state.money);
  });

  it('keeps Cup night unpaid after an opponent forfeits a real scheduled tie', async () => {
    const state = beforeCupTie(await career());
    loadState(play(state, 'cupNight'));
    const cup = leagueSeasonView(state)!.fixtures.find(f => f.instance.id === state.competitions!.openCupEntry!.current.instanceId
      && f.status === 'scheduled' && [f.fixture.homeId, f.fixture.awayId].includes(state.clubId))!;
    advanceWeeks(cup.slot! - state.week);
    const before = getState();
    const rival = cup.fixture.homeId === state.clubId ? cup.fixture.awayId : cup.fixture.homeId;
    setState({ league: { ...before.league, clubs: before.league.clubs.map(c => c.id === rival
      ? { ...c, squad: c.squad!.map(p => ({ ...p, suspendedWeeks: 3 })) } : c) } });
    advanceWeeks(1);
    const settled = getState();
    const result = settled.competitions!.instances.find(i => i.id === cup.instance.id)?.fixtures.find(f => f.id === cup.fixture.id)?.result;
    expect(result).toMatchObject({ decider: 'forfeit', winnerId: state.clubId });
    expect(settled.cardWeek!.sponsorDeal).toEqual(before.cardWeek!.sponsorDeal);
    expect(settled.cardWeek!.sponsorResult).toBeUndefined();
    expect(settled.finance[0]!.sponsor).toBe(before.finance[0]!.sponsor);
  }, 30_000);

  it('holds Cup night until the entered club has a scheduled tie and ends it unpaid on withdrawal', async () => {
    const entered = enterCup(await career());
    expect(sponsorDealRefusal(entered, 'cupNight')).toMatch(/tie to be scheduled/);
    const deadline = entered.competitions!.openCupEntry!.current.deadline;
    advanceWeeks(deadline - entered.week);
    expect(getState().competitions!.openCupEntry!.current.resolution).toBe('entered');
    expect(sponsorDealRefusal(getState(), 'cupNight')).toMatch(/tie to be scheduled/);
    expect(leagueSeasonView(getState())!.fixtures.some(f => f.stageKind === 'knockout'
      && f.instance.definition.name === 'Open Cup' && [f.fixture.homeId, f.fixture.awayId].includes(getState().clubId))).toBe(false);
    for (let n = 0; n < 6 && sponsorDealRefusal(getState(), 'cupNight'); n++) advanceWeeks(1);
    const deal = play(getState(), 'cupNight');
    const preview = previewOpenCupEntry(deal);
    if (!preview.ok) throw new Error(preview.message);
    const withdrawn = requestOpenCupWithdrawal(deal, preview.preview);
    if (!withdrawn.ok) throw new Error(withdrawn.message);
    expect(withdrawn.state.money).toBe(deal.money);
    expect(withdrawn.state.cardWeek!.sponsorDeal).toBeUndefined();
    expect(withdrawn.state.cardWeek!.sponsorResult).toMatchObject({ cardId: 'cupNight', payout: 0 });
    expect(sponsorDealRefusal(withdrawn.state, 'cupNight')).toMatch(/Open Cup/);
  });

  it.each(['watched', 'fast-forward'] as const)('books Young guns once on a committed %s fixture and persists the payout', async mode => {
    install(play(await career(), 'youngGuns'));
    advanceWeeks(ownLeagueFixture().slot! - getState().week);
    const state = getState();
    const young = state.lineup.starters.slice(0, 2);
    const deal = { ...state.cardWeek!.sponsorDeal!, matchesLeft: 1 };
    setState({ cardWeek: { ...state.cardWeek!, sponsorDeal: deal },
      squad: state.squad.map(p => ({ ...p, age: young.includes(p.id) ? 21 : 25 })) });
    const movements: { delta: number; booked?: boolean; stamp?: { season: number; week: number } }[] = [];
    bus.on('money:changed', m => { if (m.reason === 'card: Young guns') movements.push(m); });
    const playing = getState();
    if (mode === 'watched') {
      const match = kickoff();
      const result = finish(match);
      bus.emit('match:finished', { fixture: match.fixture, result });
    } else advanceWeeks(1);
    const settled = getState();
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({ delta: BASE * 2, booked: true, stamp: { season: playing.season, week: playing.week } });
    expect(settled.cardWeek!.sponsorResult).toMatchObject({ cardId: 'youngGuns', payout: BASE * 2 });
    expect(saveIfChanged(settled)).toBe(true);
    const loaded = loadSlot(1);
    if (loaded.status !== 'ok') throw Error(JSON.stringify(loaded));
    expect(loaded.state.cardWeek!.sponsorResult).toEqual(settled.cardWeek!.sponsorResult);
    expect(loaded.state.finance).toEqual(settled.finance);
  });

  it('uses the frozen nine on replay, excluding a late unavailable starter and young interchange', async () => {
    install(play(await career(), 'youngGuns'));
    advanceWeeks(ownLeagueFixture().slot! - getState().week);
    // A 10-player start has one bench man, who would step into the nine for the suspended starter; give the club two spare men on the bench.
    const base = getState();
    const spare = base.squad.slice(0, 2).map(({ catalogueId: _catalogueId, ...p }, n) => ({ ...p, id: `depth-${n}`, name: `Depth ${n}` }));
    const state = { ...base, squad: [...base.squad, ...spare], lineup: { ...base.lineup, bench: [...base.lineup.bench, ...spare.map(p => p.id)] } };
    const [starter, late] = state.lineup.starters;
    const available = state.squad.map(p => p.id === late ? { ...p, suspendedWeeks: 1 } : p);
    const lineup = { ...state.lineup, rotation: 'heavy' as const };
    const selection = resolveLineup(lineup, available);
    const interchange = selection.bench[0]!.id;
    const weeklyFatigue = Object.fromEntries(selection.starters.flatMap(p => p ? [[p.id, WEEKLY_FATIGUE.MAX]] : []));
    const picked = { ...state, lineup, cardWeek: { ...state.cardWeek!, weeklyFatigue },
      squad: available.map(p => ({ ...p, age: [starter, late, interchange].includes(p.id) ? 21 : 25 })) };
    loadState(picked);
    const first = kickoff();
    const sheet = first.home.clubId === state.clubId ? first.home : first.away;
    expect(sheet.roster?.some(p => p.id === late)).toBe(false);
    expect(sheet.bench?.some(p => p.id === interchange)).toBe(true);
    clearHeldWeek();
    loadState(picked);
    const replay = kickoff();
    expect([replay.home, replay.away]).toEqual([first.home, first.away]);
    const result = finish(replay);
    expect(result).toEqual(runMatch(first.home, first.away, first.live));
    expect(result.benchPlayed).toContain(interchange);
    expect(getState().cardWeek!.sponsorResult).toMatchObject({ cardId: 'youngGuns', payout: 0 });
  }, 30_000);

  it.each(['paid', 'unpaid'] as const)('keeps the last final’s %s deal outcome through season close and reload', async outcome => {
    const start = await career(true, 573);
    install({ ...start, squad: start.squad.map(p => ({ ...p, injuryRisk: 1, age: 21, stats: {
      speed: 92, handling: 92, kicking: 92, strength: 92, stamina: 92, footyIQ: 92,
    } })) });
    const last = start.competitions!.calendar!.slots.length;
    // Settle each preceding result through the real match hooks. The final is
    // the match under test and still runs on the full engine below.
    for (let interval = 1; interval < last; interval++) {
      let match: Parameters<typeof bus.emit<'match:started'>>[1] | undefined;
      const off = bus.on('match:started', value => { match = value; });
      try { advanceWeek(); } finally { off(); }
      if (!match) continue;
      const home = match.fixture.homeId === start.clubId;
      bus.emit('match:finished', { fixture: match.fixture, result: {
        homeScore: home ? 24 : 0, awayScore: home ? 0 : 24, events: [], injuries: [],
        stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] },
        weather: 'clear', momentumTimeline: [],
      } });
    }
    const state = getState();
    const final = leagueSeasonView(state)?.next;
    expect(final?.stageKind).toBe('knockout');
    expect(final?.slot).toBe(last);
    const cardId = outcome === 'paid' ? 'youngGuns' : 'winningRun';
    const payout = outcome === 'paid' ? BASE * 2 : BASE * 2.5;
    setState({ cardWeek: { ...state.cardWeek!, sponsorDeal: { cardId, payout, season: state.season,
      matchesLeft: outcome === 'paid' ? 1 : 3, wins: 0 } } });
    const before = getState();
    const result = finish(kickoff());
    expect(result).toBeTruthy();
    const closed = getState();
    expect(closed.competitions!.leagueCareer!.phase).toBe('next-season-choice');
    expect(closed.cardWeek!.sponsorDeal).toBeUndefined();
    expect(closed.cardWeek!.sponsorResult).toEqual({ cardId, season: before.season, week: last,
      payout: outcome === 'paid' ? payout : 0 });
    expect(closed.finance[0]!.sponsor - before.finance[0]!.sponsor).toBe(outcome === 'paid' ? payout : 0);
    expect(financeNet(closed.finance[0]!) - financeNet(before.finance[0]!)).toBe(closed.money - before.money);
    const loaded = loadSlot(1);
    if (loaded.status !== 'ok') throw Error(JSON.stringify(loaded));
    expect(loaded.state.competitions!.leagueCareer!.phase).toBe('next-season-choice');
    expect(loaded.state.cardWeek!.sponsorDeal).toBeUndefined();
    expect(loaded.state.cardWeek!.sponsorResult).toEqual(closed.cardWeek!.sponsorResult);
    expect(loaded.state.finance).toEqual(closed.finance);
  }, 30_000);

  it('classifies only sponsor card payouts under Sponsor and reports counted progress', async () => {
    expect(classifyReason('card: Winning run')).toBe('sponsor');
    expect(classifyReason('card: Cash injection')).toBe('events');
    expect(classifyReason('event: Winning run')).toBe('events');
    const state = play(await career(), 'winningRun');
    const view = leagueSeasonView(state)!;
    const { instance, fixture } = view.fixtures.find(f => f.instance.id === view.instance.id && f.stageKind === 'league'
      && [f.fixture.homeId, f.fixture.awayId].includes(state.clubId))!;
    const prior = { ...state, week: fixture.slot! };
    const after = settleSponsorFixture(prior, instance, completed(fixture, state.clubId));
    expect(sponsorProgressLine(after)).toBe('Winning run: 1 of 3 wins, 4 matches left');
    expect(weekSummary(weekSnapshot(prior), weekSnapshot({ ...after, week: prior.week + 1 })).sponsor)
      .toBe('Winning run: 1 of 3 wins, 4 matches left');
  });

  it('migrates a v47 Booster save and reloads a v48 running deal with its quoted payout', async () => {
    await career();
    const raw = gunzipSync(readFileSync(new URL('../fixtures/saves/v47-card-week-booster.json.gz', import.meta.url))).toString();
    const previous = JSON.parse(raw) as GameState;
    expect(previous.cardWeek!.hand[0]!.offered.kind).toBe('booster');
    localStorage.setItem(slotKey(1), raw);
    const old = loadCareer(1);
    if (old.status !== 'ok') throw Error(JSON.stringify(old));
    expect(old.state).toEqual(asCurrent(previous));

    const running = play(old.state, 'winningRun');
    loadState(running);
    expect(saveIfChanged(running)).toBe(true);
    const reload = loadSlot(1);
    if (reload.status !== 'ok') throw Error(JSON.stringify(reload));
    expect(reload.state.cardWeek).toEqual(running.cardWeek);
    expect(reload.state.money).toBe(previous.money);
    expect(reload.state.cardWeek!.sponsorDeal?.payout).toBe(BASE * 2.5);
    expect(migrateState({ ...running, version: previous.version }).ok).toBe(false);
    const invalid = { ...running, cardWeek: { ...running.cardWeek!, sponsorDeal: { ...running.cardWeek!.sponsorDeal!, wins: 3 } } };
    expect(migrateState(invalid).ok).toBe(false);
  });

  it('personas play a held sponsor card when no other deal is running', async () => {
    const state = await career();
    const held = success(takeCard(success(plantCard(state, 'winningRun')), 0));
    loadState(held);
    const policy = createCardPolicy(PERSONAS[0]!, 875);
    policy.settleOffers();
    expect(getState().cardWeek!.sponsorDeal?.cardId).toBe('winningRun');
    expect(policy.snapshot().cardsPlayed.sponsor).toBe(1);
  });
});
