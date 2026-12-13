import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { preparePack } from '../../src/content';
import { bus } from '../../src/core/events';
import { createNewGame, getState, loadState, setState, SAVE_VERSION } from '../../src/core/state';
import {
  migrateState, MIGRATIONS, LAST_PRE_FINANCE_VERSION, __setStorage, __unlockSaves, installImportedSave,
  loadCareer, loadSlot, exportOriginalSave, exportRecoverySaves, setActiveSlot,
} from '../../src/core/save';
import { setCareerNamespace } from '../../src/core/storage/local';
import { DEV_TEST_PREFIX, slotKey } from '../../src/core/storageKeys';
import {
  advanceWeek, advanceWeeks, clearHeldWeek, clearSeasonHooks, clearTickHooks, failedIntervalProblem,
  registerTickHook, resumeWeek, weekHeld,
} from '../../src/core/time';
import { advanceWeekAsTapped, checkState, registerAllSystems } from '../../src/qa/soak';
import { setupStructuralDivisionCareer } from '../../src/systems/divisionCareer';
import { structuralAdvanceProblem } from '../../src/systems/competitionCalendar';
import { previewLeagueEntry } from '../../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../../src/systems/leagueEntryCommit';
import { leagueCareerStateProblem } from '../../src/systems/leagueEntryValidation';
import { AU_CAREER_PROFILE } from '../../src/content/career/au';
import { competitions, progress } from '../data/leagueCareerFixtures';
import { asCurrent, withoutClubLoop } from '../helpers/clubLoop';
import { leagueCases } from '../qa/saveCases';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
afterEach(() => {
  __setStorage(null); setCareerNamespace(null);
  bus.clear(); clearHeldWeek(); clearTickHooks(); clearSeasonHooks();
  vi.unstubAllGlobals();
});

describe('released v32 League rollovers', () => {
  it.each(leagueCases)('$rollover reloads and reaches the next-season choice', async ({ pack, rollover }) => {
    await preparePack(pack);
    const original = readFileSync(new URL(`../fixtures/saves/league-career/${rollover}`, import.meta.url), 'utf8');
    const bytes = new Map([[slotKey(1), original]]);
    const storage = {
      getItem: (key: string) => bytes.get(key) ?? null,
      setItem: (key: string, value: string) => { bytes.set(key, value); },
      removeItem: (key: string) => { bytes.delete(key); },
    };
    vi.stubGlobal('localStorage', storage);
    __setStorage(storage);
    __unlockSaves();
    setActiveSlot(1);
    expect(JSON.parse(original)).toMatchObject({ version: 32, pack, season: 1, week: 19 });
    const loaded = loadCareer(1);
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(loaded.repairs).toEqual([]);
    expect(loaded.state.version).toBe(SAVE_VERSION);
    expect(bytes.get(slotKey(1))).toBe(original);
    loadState(loaded.state);
    registerAllSystems();

    const { calendar, leagueCareer } = loaded.state.competitions!;
    const leagueId = leagueCareer!.accepted!.leagueId;
    expect(leagueCareer!.phase).toBe('active');
    expect(calendar!.elapsedIntervals).toBe(18);
    const lastInterval = calendar!.slots.length;
    expect(lastInterval).toBeGreaterThan(18);
    const blocks: string[] = [];
    bus.on('week:blocked', ({ reason }) => { blocks.push(reason); });
    for (let interval = 19; interval <= lastInterval; interval++) {
      advanceWeekAsTapped();
      expect(blocks).toEqual([]);
      expect(failedIntervalProblem()).toBeNull();
      expect(weekHeld()).toBe(false);
      expect(getState().competitions!.calendar!.elapsedIntervals).toBe(interval);
      expect(checkState(getState())).toEqual([]);
    }

    const closed = getState();
    expect(closed.season).toBe(1);
    expect(closed.history.map(({ season }) => season)).toEqual([1]);
    expect(closed.competitions!.leagueCareer).toMatchObject({ phase: 'next-season-choice', accepted: { leagueId } });
    expect(leagueCareerStateProblem(closed)).toBeNull();
    // The final interval must have saved the choice without help from the test.
    expect(exportRecoverySaves(1)).toContain(original);
    const reloaded = loadCareer(1);
    if (reloaded.status !== 'ok') throw new Error(JSON.stringify(reloaded));
    expect(reloaded.repairs).toEqual([]);
    expect(reloaded.state).toEqual(closed);
    loadState(reloaded.state);
    advanceWeek();
    expect(getState()).toBe(reloaded.state);

    const entry = previewLeagueEntry(getState(), leagueId);
    if (!entry.ok) throw new Error(entry.message);
    expect(confirmLeagueEntry(entry.preview)).toMatchObject({ ok: true });
    expect(getState()).toMatchObject({ pack, season: 2, week: 1, competitions: {
      leagueCareer: { phase: 'active', accepted: { leagueId } },
    } });
    expect(loadSlot(1)).toMatchObject({ status: 'ok', repairs: [], state: getState() });
  }, 120_000);
});
describe('v50 League title prize save boundary', () => {
  it('does not infer title prize fields or mutate a v49 original', () => {
    const old = { ...withoutClubLoop(clone(createNewGame('v49 club', 50))), version: 49 };
    const original = JSON.stringify(old);
    expect(MIGRATIONS.find(m => m.from === 49)?.to).toBe(50);
    expect(migrateState(old)).toMatchObject({ok: true, repairs: [], state: asCurrent(old)});
    expect(JSON.stringify(old)).toBe(original);
  });

  it.each([['initial-choice', 1, undefined], ['active', 1, undefined], ['active', 4, 4], ['next-season-choice', 4, 5]])('sets a v49 cutoff for %s without touching prior state', (phase, season, start) => {
    const legacy = { ...clone(createNewGame('v49 club', 50)), version: 49, season,
      competitions: { leagueCareer: { phase } } };
    expect(MIGRATIONS.find(m => m.from === 49)?.run(legacy)).toEqual({ ...legacy,
      competitions: { leagueCareer: { phase, ...(start === undefined ? {} : {titlePrizeStartSeason: start}) } } });
  });

  it('refuses the prize cutoff falsely stamped v49', () => {
    const bad = { ...clone(createNewGame('v49 club', 50)), version: 49, competitions: { leagueCareer: { titlePrizeStartSeason: 1 } } };
    expect(migrateState(bad)).toMatchObject({ok: false, reason: 'corrupt', message: expect.stringMatching(/League title prize from a later format/)});
  });

  it('refuses a title prize falsely stamped v49 before migration', () => {
    const bad = { ...clone(createNewGame('v49 club', 50)), version: 49,
      history: [{ season: 1, league: { titlePrize: { version: 1, amount: 40_000, reason: 'first-title' } } }] };
    const original = JSON.stringify(bad);
    expect(migrateState(bad)).toMatchObject({ok: false, reason: 'corrupt', message: expect.stringMatching(/League title prize from a later format/)});
    expect(JSON.stringify(bad)).toBe(original);
  });
});

describe('v31 additive progression save boundary', () => {
  it('introduces progression at v31 without moving the pre-finance cutoff', () => {
    expect(MIGRATIONS.find(m => m.from === 30)?.to).toBe(31);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(31); expect(LAST_PRE_FINANCE_VERSION).toBe(27);
  });
  it('migrates normal v30 bytes without constructing or inferring progression', () => {
    createNewGame('Existing', 30); const {competitionRewards: _, clubLoop: _clubLoop, miniMissions: _track, ...legacy} = clone(getState()); const old = {...legacy, version: 30}; const original = JSON.stringify(old);
    const result = migrateState(old); expect(result).toMatchObject({ok: true, repairs: [], state: asCurrent(old)});
    expect(JSON.stringify(old)).toBe(original);
    if (!result.ok) throw new Error(result.message);
    expect(result.state.competitions).toBeUndefined();
    expect(migrateState(result.state)).toMatchObject({ok: true, state: result.state});
  });
  it('does not admit a marker under an old stamp or authorise normal structural imports', () => {
    createNewGame('Existing', 30); const state = clone(getState());
    const c = competitions(1, false); c.leagueCareer = progress();
    const bad = {...state, version: 30, competitions: c}; const bytes = new Map([[slotKey(1), JSON.stringify(bad)]]); const original = bytes.get(slotKey(1));
    __setStorage({getItem: k => bytes.get(k) ?? null, setItem: (k,v) => {bytes.set(k,v);}, removeItem: k => {bytes.delete(k);}}); __unlockSaves();
    expect(migrateState(bad).ok).toBe(false);
    expect(installImportedSave(JSON.stringify({...bad, version: 31}), 1).ok).toBe(false);
    expect(bytes.get(slotKey(1))).toBe(original);
    expect(loadSlot(1).status).toBe('corrupt'); expect(exportOriginalSave(1)).toBe(original);
  });
  it('preserves v30 dormant and old DEV worlds without adding a marker', () => {
    setCareerNamespace(DEV_TEST_PREFIX); createNewGame('Existing DEV', 573);
    const dev = setupStructuralDivisionCareer(AU_CAREER_PROFILE, 573);
    for (const dormant of [false, true]) {
      const {competitionRewards: _, clubLoop: _clubLoop, miniMissions: _track, ...legacy} = clone(dev); const old = {...legacy, version: 30};
      if (dormant) { delete old.competitions!.calendar; delete old.competitions!.world; }
      const original = JSON.stringify(old); const result = migrateState(old);
      expect(result).toMatchObject({ok: true, state: asCurrent(old), repairs: []});
      expect(result.ok && result.state.competitions).not.toHaveProperty('leagueCareer');
      expect(JSON.stringify(old)).toBe(original);
    }
  });
  it('refuses any marked load/import and advancement even in DEV for unsupported prototype markers', () => {
    setCareerNamespace(DEV_TEST_PREFIX); createNewGame('Inactive', 573);
    const state = setupStructuralDivisionCareer(AU_CAREER_PROFILE, 573);
    state.competitions!.leagueCareer = progress();
    setState(state); const before = JSON.stringify(getState());
    expect(structuralAdvanceProblem(state)).toMatch(/invalid|unsupported/i);
    advanceWeek(); advanceWeeks(3); expect(JSON.stringify(getState())).toBe(before);
    const bytes = new Map([[DEV_TEST_PREFIX + slotKey(1), before]]);
    __setStorage({getItem: k => bytes.get(k) ?? null, setItem: (k,v) => {bytes.set(k,v);}, removeItem: k => {bytes.delete(k);}}); __unlockSaves();
    expect(installImportedSave(before, 1).ok).toBe(false);
    expect(loadSlot(1).status).toBe('corrupt');
    expect(exportOriginalSave(1)).toBe(before);
  });

  it('also refuses malformed markers without a calendar and refuses held continuation', () => {
    createNewGame('Inactive', 7); setState({competitions: {schemaVersion: 1, instances: [], leagueCareer: progress()}});
    const before = JSON.stringify(getState()); advanceWeek(); advanceWeeks(2); expect(JSON.stringify(getState())).toBe(before);
    createNewGame('Held', 7); registerTickHook('hold', 1, ctx => ctx.hold!(), {trials: true}); advanceWeek();
    expect(weekHeld()).toBe(true); setState({competitions: {schemaVersion: 1, instances: [], leagueCareer: progress()}});
    const held = JSON.stringify(getState()); resumeWeek(); expect(JSON.stringify(getState())).toBe(held); expect(weekHeld()).toBe(true);
  });

});
