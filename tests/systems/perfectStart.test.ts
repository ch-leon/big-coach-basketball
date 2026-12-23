import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, importSave, loadSlot, saveIfChanged, setActiveSlot } from '../../src/core/save';
import { getState, loadState, type GameState } from '../../src/core/state';
import { advanceWeek, advanceWeeks, clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../../src/core/time';
import { runMatch } from '../../src/match/league/match';
import { plantCard, playPickCard } from '../../src/systems/cardWeek';
import { registerFixturesSystem } from '../../src/systems/fixtures';
import { closeLeagueSeason } from '../../src/systems/leagueCareer';
import { prepareLeagueCareer, type LeagueCareerOptions } from '../../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { registerPlayerMatchSystem } from '../../src/systems/matchday';
import { openingRecord } from '../../src/systems/perfectStart';
import { settleSponsorFixture } from '../../src/systems/sponsorDeals';
import { ownLeague, ownsFixture } from '../../src/systems/sponsorFixture';
import { boardWantsBlock } from '../../src/ui/boardGoals';
import { academySeasonFixture } from '../helpers/academyCareer';
import { stubLocalStorage } from '../commercial/memStorage';
import { stubDocument, type StubNode } from '../ui/stubDom';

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
  const base = await prepareLeagueCareer({ clubName: 'Start', seed: 875, roguelite: true, ...options });
  if (base.roguelite) {
    const opening = base.roguelite.opening;
    base.roguelite.opening = { ...opening, confirmed: true, remaining: opening.pack.map(c => c.cardId) };
  }
  const preview = previewLeagueEntry(base, 'au-local');
  if (!preview.ok) throw Error(preview.message);
  const start = acceptLeagueEntry(base, preview.preview);
  if (!start.ok) throw Error(start.message);
  return start.state;
}

function games(state: GameState) {
  const league = ownLeague(state)!;
  const stage = league.definition.stages.find(s => s.kind === 'league')!;
  return league.fixtures.filter(f => f.stageId === stage.id && ownsFixture(state, f)).sort((a, b) => a.round - b.round);
}

function finish(state: GameState, game: number, outcome: 'win' | 'loss' | 'draw', forfeit = false): GameState {
  const f = games(state)[game]!;
  const other = f.homeId === state.clubId ? f.awayId : f.homeId;
  const winner = outcome === 'win' ? state.clubId : other;
  f.status = 'completed';
  f.result = outcome === 'draw' ? { homeScore: 6, awayScore: 6, decider: 'draw' } : {
    winnerId: winner, decider: forfeit ? 'forfeit' : 'score',
    homeScore: f.homeId === winner ? 12 : 0, awayScore: f.awayId === winner ? 12 : 0,
  };
  return settleSponsorFixture({ ...state, week: f.slot! }, ownLeague(state)!, f);
}

it('shows 5–0 on the club, then freezes it through game six with no new rewards or changes', async () => {
  stubDocument();
  let state = await career();
  const opening = games(state).slice(0, 5).map(f => f.id);
  const before = JSON.stringify(state.cardWeek);
  expect(openingRecord(state)).toEqual({ wins: 0, losses: 0, draws: 0, played: 0, fixtureIds: [] });
  loadState(state);
  // The record shows in "The board wants" (SEASON ▸ Ladder and CLUB ▸ Staff & Board), not on the grounds (#1378).
  const chip = () => (boardWantsBlock(getState(), 'ladder') as unknown as StubNode | null)?.querySelector('[data-opening-record]') ?? null;
  expect(chip()!.words()).toContain('Win your first 5 League games');
  const cash = state.money;
  for (let i = 0; i < 5; i++) state = finish(state, i, 'win', i === 0);
  const league = ownLeague(state)!;
  league.fixtures.reverse();
  league.fixtures.push({ ...games(state)[0]! });
  const perfect = { played: 5, wins: 5, losses: 0, draws: 0, fixtureIds: opening };
  expect(openingRecord(state)).toEqual(perfect);
  loadState(state);
  expect(chip()!.words()).toContain('Perfect start · 5–0');
  league.fixtures.pop();
  state = finish(state, 5, 'loss');
  expect(openingRecord(state)).toEqual(perfect);
  expect(state.money).toBe(cash);
  expect(JSON.stringify(state.cardWeek)).toBe(before);
  expect(state.sacked).toBeFalsy();
  const ordinary = await career({ roguelite: false, cardWeek: true });
  setActiveSlot(2);
  loadState(ordinary);
  expect(chip()).toBeNull();
  setActiveSlot(1);
  loadState(state);
  expect(chip()!.words()).toContain('Perfect start');
});

it('keeps going at 0–1 and allows a later Winning run deal to pay independently', async () => {
  let state = finish(await career({ startingClub: 'academy' }), 0, 'loss', true);
  expect(openingRecord(state)).toMatchObject({ played: 1, losses: 1 });
  expect(state.cardWeek!.sponsorDeal).toBeUndefined();
  const offer = plantCard(state, 'winningRun');
  if (typeof offer === 'string') throw Error(offer);
  const signed = playPickCard(offer, 0);
  if (typeof signed === 'string') throw Error(signed);
  const cash = signed.state.money;
  state = finish(finish(signed.state, 1, 'win'), 2, 'win');
  expect(state.cardWeek!.sponsorDeal).toMatchObject({ matchesLeft: 3, wins: 2 });
  state = finish(state, 3, 'win');
  expect(state.cardWeek!.sponsorResult).toMatchObject({ cardId: 'winningRun', payout: 20_000 });
  expect(state.money - cash).toBe(20_000);
  state = finish(state, 4, 'win');
  expect(openingRecord(state)).toMatchObject({ played: 5, wins: 4, losses: 1, draws: 0 });
  expect(state.sacked).toBeFalsy();
});

it('excludes byes, trials, Cup, finals and repeated results, and omits missing opening history', async () => {
  let state = await career();
  const league = ownLeague(state)!;
  const [bye, first, second] = games(state);
  bye!.status = 'cancelled';
  state = finish(finish(state, 1, 'draw'), 2, 'win');
  const trial = state.competitions!.instances.find(i => i.definition.format.kind === 'exhibition')!;
  const cup = { ...trial, id: 'cup', fixtures: [{ ...second!, id: 'cup-tie', competitionId: 'cup', slot: first!.slot! }] };
  state.competitions!.instances.push(cup);
  league.fixtures.push({ ...second!, id: 'final', stageId: 'finals' });
  const record = { played: 2, wins: 1, losses: 0, draws: 1, fixtureIds: [first!.id, second!.id] };
  expect(openingRecord(state)).toEqual(record);
  expect(openingRecord(finish(state, 2, 'win'))).toEqual(record);
  delete first!.result;
  expect(openingRecord(state)).toBeUndefined();
  league.fixtures = league.fixtures.filter(f => f.id !== first!.id);
  expect(openingRecord(state)).toBeUndefined();
});

it('leaves legacy, management, Card Week, Silver City, pinned games and later seasons alone', async () => {
  const state = await career();
  const legacy = await career({ deckVersionForQA: 0 });
  expect(legacy.roguelite?.deckVersion).toBeUndefined();
  const closed = closeLeagueSeason(academySeasonFixture(state));
  const preview = previewLeagueEntry(closed, 'au-local');
  if (!preview.ok) throw Error(preview.message);
  const next = acceptLeagueEntry(closed, preview.preview);
  if (!next.ok) throw Error(next.message);
  expect(next.state.season).toBe(2);
  for (const other of [
    await career({ roguelite: false }), await career({ roguelite: false, cardWeek: true }),
    await career({ pinnedPlaytest: true }), await career({ mickPreset: 'thin' }), await career({ mickPreset: 'ready' }),
    next.state, legacy,
  ]) {
    const before = JSON.stringify(other);
    expect(openingRecord(other)).toBeUndefined();
    const save = importSave(before);
    if (!save.ok) throw Error(save.message);
    expect(openingRecord(save.state)).toBeUndefined();
    expect(JSON.stringify(other)).toBe(before);
  }
});

function watch() {
  let match: Parameters<typeof bus.emit<'match:started'>>[1] | undefined;
  const off = bus.on('match:started', start => { match = start; });
  try { advanceWeek(); } finally { off(); }
  if (!match) throw Error('Expected a watched fixture');
  const result = runMatch(match.home, match.away, match.live);
  bus.emit('match:finished', { fixture: match.fixture, result });
  bus.emit('match:finished', { fixture: match.fixture, result });
}

it('agrees through six genuine fixtures on watch, skip and save reload, including the mid-window record', async () => {
  const initial = await career();
  const fixtures = games(initial).slice(0, 6);
  loadState(initial);
  registerFixturesSystem();
  registerPlayerMatchSystem();
  advanceWeeks(fixtures[0]!.slot! - initial.week);
  const pregame = getState();
  const run = (slot: number, watched: boolean) => {
    setActiveSlot(slot);
    loadState(structuredClone(pregame));
    return fixtures.map((f, i) => {
      if (f.slot! > getState().week) advanceWeeks(f.slot! - getState().week);
      if (watched) watch();
      else advanceWeeks(1);
      const state = getState();
      const record = openingRecord(state);
      expect(record?.fixtureIds).toEqual(fixtures.slice(0, Math.min(5, i + 1)).map(item => item.id));
      expect(saveIfChanged(state)).toBe(true);
      const saved = loadSlot(slot);
      if (saved.status !== 'ok') throw Error(JSON.stringify(saved));
      expect(openingRecord(saved.state)).toEqual(record);
      loadState(saved.state);
      return { record, money: state.money, rng: state.cardWeek!.rng, offers: state.cardWeek!.offers };
    });
  };
  const watched = run(1, true);
  expect(watched[5]!.record).toEqual(watched[4]!.record);
  expect(run(2, false)).toEqual(watched);
}, 60_000);
