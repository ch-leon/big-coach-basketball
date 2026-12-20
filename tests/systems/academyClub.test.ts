import { replayBeforeRunningLines } from '../helpers/runningLines';
import { afterEach, expect, it, vi } from 'vitest';
import { preparePack, selectPack } from '../../src/content';
import { bus } from '../../src/core/events';
import { academyClubUnlocked, academyGoalPinned, pinAcademyGoal } from '../../src/core/rogueliteProfile';
import { __setStorage, __unlockSaves, loadCareer, migrateState, saveIfChanged, setActiveSlot, writeSlot } from '../../src/core/save';
import { getState, loadState, SAVE_VERSION, type GameState } from '../../src/core/state';
import { MICK_DERBY_SAVE_VERSION, ROGUELITE_OPENING_SAVE_VERSION } from '../../src/core/saveVersions';
import { ACADEMY_CLUB_KEY, slotKey } from '../../src/core/storageKeys';
import { advanceWeek, advanceWeeks, clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../../src/core/time';
import { runMatch } from '../../src/match/league/match';
import { academyProgress, recordAcademyStart } from '../../src/systems/academyClub';
import { commitment, publishedCap } from '../../src/systems/cap';
import { fixtureBridge, competitionLadder } from '../../src/systems/competitionCalendar';
import { currentDivision, divisionFinalsSeeds } from '../../src/systems/divisionCareer';
import { registerFixturesSystem } from '../../src/systems/fixtures';
import { closeLeagueSeason } from '../../src/systems/leagueCareer';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { prepareLeagueCareer, startLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { LINEUP_SLOTS } from '../../src/systems/lineup';
import { registerPlayerMatchSystem } from '../../src/systems/matchday';
import { academySeasonFixture } from '../helpers/academyCareer';
import { migratedClubLoop, withoutClubLoop, withStage1ClubLoop } from '../helpers/clubLoop';

const options = { clubName: 'Local', roguelite: true, seed: 574 };
function profile() {
  const bytes = new Map<string, string>();
  const storage = {
    getItem: (key: string) => bytes.get(key) ?? null,
    setItem: (key: string, value: string) => { bytes.set(key, value); },
    removeItem: (key: string) => { bytes.delete(key); },
  };
  vi.stubGlobal('localStorage', storage);
  __setStorage(storage);
  __unlockSaves();
  setActiveSlot(1);
  return { bytes, storage };
}

function enter(state: GameState): GameState {
  const id = state.competitions!.world!.profile.startingDivisionId;
  const preview = previewLeagueEntry(state, id);
  if (!preview.ok) throw new Error(preview.message);
  const entered = acceptLeagueEntry(state, { leagueId: id, previewKey: preview.preview.previewKey });
  if (!entered.ok) throw new Error(entered.message);
  return entered.state;
}

async function active(country = 'AU', legacy = false): Promise<GameState> {
  const state = await prepareLeagueCareer({ ...options, ...(legacy ? { deckVersionForQA: 0 } : {}), pack: country === 'GB' ? 'uk' as const : 'au' as const });
  selectPack(country === 'GB' ? 'uk' : 'au');
  const opening = state.roguelite!.opening;
  state.roguelite!.opening = { ...opening, confirmed: true, remaining: opening.pack.map(card => card.cardId) };
  return enter(state);
}

afterEach(() => {
  bus.clear();
  clearTickHooks();
  clearSeasonHooks();
  clearHeldWeek();
  __setStorage(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  selectPack('au');
});

it.each(['AU', 'GB'])('uses the same cards and cap in %s but gives Academy the promised squad and coach', async country => {
  profile();
  const request = { ...options, pack: country === 'GB' ? 'uk' as const : 'au' as const };
  const local = await prepareLeagueCareer(request);
  const academy = await prepareLeagueCareer({ ...request, startingClub: 'academy' });
  expect(academy.roguelite!.opening).toEqual(local.roguelite!.opening);
  expect(local.squad).toHaveLength(10); // Local Club starts with 10 (4 Dec 2026; was 20). The Academy preset keeps 17.
  expect(academy.squad).toHaveLength(17);
  expect(academy.lineup.bench).toHaveLength(4);
  const juniors = academy.squad.filter(player => player.age <= 21);
  expect(juniors.map(player => [player.position, player.age])).toEqual([['centre', 20], ['halfback', 19]]);
  for (const junior of juniors) expect(academy.lineup.starters[LINEUP_SLOTS.indexOf(junior.position)]).toBe(junior.id);
  expect(academy.staff).toMatchObject([{ role: 'assistantCoach', hiredSeason: 1 }]);
  expect(academy.money).toBe(local.money);
  expect(academy.capAccount).toEqual(local.capAccount);
  expect(commitment(academy.squad, 1)).toBeLessThanOrEqual(publishedCap(academy.capAccount));
  const locked = await startLeagueCareer({ ...request, startingClub: 'academy' });
  expect(locked.ok).toBe(false);
});

it.each([
  { country: 'AU', finals: true, second: 6, met: true },
  { country: 'GB', finals: true, second: 5, met: false },
  { country: 'AU', finals: false, second: 6, met: false },
])('freezes genuine Local season evidence in $country, finals $finals, second junior $second', async ({ country, finals, second, met }) => {
  const state = academySeasonFixture(await active(country), finals, second);
  expect(academyProgress(state)).toMatchObject({ finalsQualified: finals, juniors: [
    { starts: 6 }, { starts: second },
  ] });
  const closed = closeLeagueSeason(state);
  expect(closed.history[0]?.review?.academy).toMatchObject({ finalsQualified: finals, met, startsRequired: 6 });
  expect(migrateState(structuredClone(closed))).toMatchObject({ ok: true });
  expect(closeLeagueSeason(closed)).toBe(closed);
  if (met) {
    const next = enter(closed);
    expect(next.season).toBe(2);
    expect(next.roguelite!.academyStarts).toEqual([]);
    expect(next.history[0]?.review?.academy?.met).toBe(true);
  }
});

it('awards a successfully saved close once and admits Academy into another slot after a retry', async () => {
  const { storage, bytes } = profile();
  const state = academySeasonFixture(await active());
  loadState(state);
  expect(saveIfChanged(state, true)).toBe(true);
  expect(pinAcademyGoal(true)).toBe(true);
  expect(academyGoalPinned()).toBe(true);
  const closed = closeLeagueSeason(state);
  const put = storage.setItem.bind(storage);
  const write = vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
    if (key === slotKey(1)) throw new Error('Career storage unavailable.');
    put(key, value);
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(saveIfChanged(closed, true)).toBe(false);
  expect(academyClubUnlocked()).toBe(false);
  write.mockImplementation((key, value) => {
    if (key === ACADEMY_CLUB_KEY) throw new Error('Profile storage unavailable.');
    put(key, value);
  });
  expect(saveIfChanged(closed, true)).toBe(true);
  expect(academyClubUnlocked()).toBe(false);
  expect(bytes.get(slotKey(1))).toContain('"met":true');
  write.mockImplementation(put);
  const loaded = loadCareer();
  expect(loaded.status).toBe('ok');
  expect(academyClubUnlocked()).toBe(true);
  expect(academyGoalPinned()).toBe(false);
  const grants = () => write.mock.calls.filter(([key]) => key === ACADEMY_CLUB_KEY).length;
  const attempts = grants();
  expect(loadCareer().status).toBe('ok');
  expect(grants()).toBe(attempts);
  setActiveSlot(2);
  expect(await startLeagueCareer({ ...options, startingClub: 'academy' })).toMatchObject({ ok: true, state: { roguelite: { startingClub: 'academy' } } });
});

it('migrates a pre-Academy save without inventing starts for league games already played', async () => {
  // A v51 or v54 career predates the versioned catalogue.
  const state = await active('AU', true);
  const { opening } = state.roguelite!;
  const legacy = { version: MICK_DERBY_SAVE_VERSION, roguelite: { opening } };
  expect(migrateState({ ...withStage1ClubLoop(state), ...legacy })).toMatchObject({ ok: true, state: { version: SAVE_VERSION, roguelite: {
    startingClub: 'local', academyStartsFromSeason: 1, academyStarts: [], opening,
  } } });
  const late = academySeasonFixture(state, true, 6, true);
  const migratedLate = migrateState({ ...withStage1ClubLoop(late), ...legacy });
  if (!migratedLate.ok) throw new Error(migratedLate.message);
  expect(migratedLate).toMatchObject({ ok: true, state: { roguelite: {
    startingClub: 'local', academyStartsFromSeason: 2, academyStarts: [], opening,
  } } });
  // An opening-era v51 save gains the club loop on the way through 53 and 54.
  const v51 = { ...withoutClubLoop(state), ...legacy, version: ROGUELITE_OPENING_SAVE_VERSION };
  expect(migrateState(v51)).toMatchObject({ ok: true, state: { version: SAVE_VERSION, clubLoop: migratedClubLoop(state),
    roguelite: { startingClub: 'local', academyStartsFromSeason: 1, academyStarts: [], opening } } });
  expect(migrateState({ ...v51, version: 50 }).ok).toBe(false);
});

it('counts accepted kickoff starters through fast-forward and watched match commits', async () => {

  replayBeforeRunningLines();
  profile();
  const state = await active();
  const players = state.lineup.starters.slice(0, 3).map(id => state.squad.find(player => player.id === id)!);
  players.forEach((player, i) => { player.age = 20 + i; });
  const bench = state.squad.find(player => player.id === state.lineup.bench[0])!;
  bench.age = 19;
  loadState(state);
  expect(writeSlot(1, state)).toBe(true);
  registerFixturesSystem();
  registerPlayerMatchSystem();
  const firstWeek = currentDivision(state)!.instance.definition.stages[0]!.slotIds![0]!;
  advanceWeeks(firstWeek - 1);
  expect(getState().roguelite?.academyStarts).toEqual([]);
  advanceWeeks(1);
  const first = getState().roguelite!.academyStarts![0]!;
  expect(first.juniors.map(p => p.id)).toEqual(expect.arrayContaining(players.slice(0, 2).map(p => p.id)));
  expect(first.juniors.map(p => p.id)).not.toContain(players[2]!.id);
  expect(first.juniors.map(p => p.id)).not.toContain(bench.id);

  let delivery: Parameters<typeof bus.emit<'match:finished'>>[1] | undefined;
  bus.on('match:started', ({ fixture, home, away, live }) => {
    delivery = { fixture, result: runMatch(home, away, { seed: live.seed, weather: live.weather, injuryRate: live.injuryRate! }) };
  });
  advanceWeek();
  expect(getState().roguelite!.academyStarts).toHaveLength(1);
  expect(delivery).toBeDefined();
  bus.emit('match:finished', delivery!);
  expect(getState().roguelite!.academyStarts).toHaveLength(2);
  bus.emit('match:finished', delivery!);
  expect(getState().roguelite!.academyStarts).toHaveLength(2);
}, 30_000);

it('uses the real tiebreak, skips forfeits and rejects a repeated fixture receipt', async () => {
  await preparePack('au');
  const state = await active();
  const instance = currentDivision(state)!.instance;
  for (const match of instance.fixtures) {
    match.status = 'completed';
    match.result = { homeScore: 0, awayScore: 0, decider: 'draw' };
  }
  expect(divisionFinalsSeeds(instance)).toEqual(competitionLadder(instance).slice(0, 4).map(row => row.clubId));
  const fixture = instance.fixtures.find(match => match.homeId === state.clubId)!;
  fixture.result = { homeScore: 0, awayScore: 24, winnerId: fixture.awayId, decider: 'forfeit' };
  const bridge = fixtureBridge({ instance, fixture });
  const juniors = state.squad.filter(player => player.age <= 21).map(player => player.id);
  expect(recordAcademyStart(state, state, bridge, juniors)).toBe(state);
  fixture.result.decider = 'score';
  const recorded = recordAcademyStart(state, state, bridge, juniors);
  expect(recorded.roguelite!.academyStarts).toHaveLength(1);
  expect(recordAcademyStart(recorded, recorded, bridge, juniors)).toBe(recorded);
  expect(academyProgress({ ...recorded, squad: [] })).toMatchObject({ juniors: expect.arrayContaining([{ id: juniors[0], name: expect.any(String), starts: 1 }]) });
});
