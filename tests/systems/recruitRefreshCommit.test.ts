// Send the scouts (#993) on a saved career: one verified save through the active
// slot, the drill holds, and nothing the match engine reads.
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../src/core/save';
import { getState, loadState, newCardWeek, setState, type GameState } from '../../src/core/state';
import { liveMatchKey, slotKey } from '../../src/core/storageKeys';
import { advanceWeek, clearHeldWeek, clearSeasonHooks, clearTickHooks, registerTickHook, weekHeld } from '../../src/core/time';
import { advanceWeekAsTapped, registerAllSystems } from '../../src/qa/soak';
import { parkedLeagueFixture } from '../../src/systems/parkedLeagueFixture';
import { discoveredFreeAgents } from '../../src/systems/playerCareer';
import type { RefreshPreview } from '../../src/systems/recruitRefresh';
import { captureRefreshPreview, confirmRefresh } from '../../src/systems/recruitRefreshCommit';

const fixture = (path: string) => readFileSync(new URL(`../fixtures/saves/league-career/${path}`, import.meta.url), 'utf8');

/** A saved week-6 League career with a Scout Office at `level` and `smarts` in the bank. */
function setup(level: 0 | 1 | 2 | 3 = 1, smarts = 40, extra: Partial<GameState> = {}) {
  const bytes = new Map<string, string>();
  const store = {
    getItem: (k: string) => bytes.get(k) ?? null,
    setItem: vi.fn((k: string, v: string) => { bytes.set(k, v); }),
    removeItem: (k: string) => { bytes.delete(k); },
  };
  // The live-match record reads the browser's storage; both see the same bytes.
  vi.stubGlobal('localStorage', store);
  __setStorage(store);
  __unlockSaves();
  setActiveSlot(1);
  const result = installImportedSave(fixture('v32-au-week-6.json'), 1);
  if (!result.ok) throw Error(result.message);
  const s = result.state;
  const others = s.facilities.filter(f => f.defId !== 'scoutOffice');
  const installed: GameState = {
    ...s,
    facilities: level ? [...others, { id: 'scouts-office', defId: 'scoutOffice', level, x: 0, y: 0 }] : others,
    clubLoop: { ...s.clubLoop, smarts },
    ...extra,
  };
  const reinstalled = installImportedSave(JSON.stringify(installed), 1);
  if (!reinstalled.ok) throw Error(reinstalled.message);
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('expected the career');
  loadState(loaded.state);
  return { bytes, store };
}

function capture(): RefreshPreview {
  const r = captureRefreshPreview();
  if (!r.ok) throw Error(r.message);
  return r.preview;
}

/** Every id the career holds: squads, the pool and the retired. */
const careerIds = (s: GameState): Set<string> => new Set([...s.squad, ...s.freeAgents, ...s.league.clubs.flatMap(c => c.squad ?? []),
  ...s.playerPopulation.retired].map(p => p.id));

afterEach(() => {
  clearHeldWeek();
  clearTickHooks();
  clearSeasonHooks();
  bus.clear();
  __setStorage(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([[1, 4], [2, 6], [3, 8]] as const)('a level-%i Scout Office takes 40 Electrolytes, lists %i new players and survives reload', (level, faces) => {
  setup(level, 40);
  const before = getState();
  const known = careerIds(before);
  const result = confirmRefresh(capture());
  expect(result.ok).toBe(true);
  const after = getState();
  expect(after.clubLoop.smarts).toBe(0);
  expect(after.clubLoop.recruitRefresh).toEqual({ season: before.season, used: 1 });
  const fresh = after.playerPopulation.shortlistIds.slice(0, faces);
  expect(fresh.every(id => !known.has(id))).toBe(true);
  expect(after.freeAgents.filter(p => !known.has(p.id)).map(p => p.id)).toEqual(fresh);
  expect(fresh.every(id => discoveredFreeAgents(after).some(p => p.id === id))).toBe(true);
  expect(after.rngSeed).toBe(before.rngSeed);
  const reloaded = loadSlot(1);
  if (reloaded.status !== 'ok') throw Error('expected the saved career');
  expect(reloaded.state.clubLoop).toEqual(after.clubLoop);
  expect(reloaded.state.freeAgents).toEqual(after.freeAgents);
  expect(reloaded.state.playerPopulation).toEqual(after.playerPopulation);
});

it('the second refresh in a season costs 80 and the third 120', () => {
  setup(1, 240);
  expect(confirmRefresh(capture()).ok).toBe(true);
  expect(getState().clubLoop.smarts).toBe(200);
  expect(capture()).toMatchObject({ price: 80 });
  expect(confirmRefresh(capture()).ok).toBe(true);
  expect(getState().clubLoop.smarts).toBe(120);
  expect(confirmRefresh(capture()).ok).toBe(true);
  expect(getState().clubLoop).toMatchObject({ smarts: 0, recruitRefresh: { used: 3 } });
});

it('the same career refreshed twice from the same save gets the same players', () => {
  const { bytes } = setup(2, 200);
  const saved = bytes.get(slotKey(1))!;
  expect(confirmRefresh(capture()).ok).toBe(true);
  const first = getState();
  expect(installImportedSave(saved, 1).ok).toBe(true);
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('expected the career');
  loadState(loaded.state);
  expect(confirmRefresh(capture()).ok).toBe(true);
  expect(getState().freeAgents).toEqual(first.freeAgents);
  expect(getState().playerPopulation).toEqual(first.playerPopulation);
});

it('leaves the shared dice and the next match exactly as they were', () => {
  const play = (refresh: boolean) => {
    setup(3, 40);
    if (refresh) expect(confirmRefresh(capture()).ok).toBe(true);
    const seed = getState().rngSeed;
    registerAllSystems();
    const kickOff: Events['match:started'][] = [];
    const finished: Events['match:finished'][] = [];
    const offs = [bus.on('match:started', m => { kickOff.push(m); }), bus.on('match:finished', m => { finished.push(m); })];
    advanceWeekAsTapped();
    offs.forEach(off => off());
    const s = getState();
    return { seed, kickOff: kickOff.map(m => ({ fixture: m.fixture, seed: m.live.seed, home: m.home, away: m.away })),
      result: finished.map(m => m.result), league: s.league, squad: s.squad, rngSeed: s.rngSeed };
  };
  const without = play(false);
  clearHeldWeek(); clearTickHooks(); clearSeasonHooks(); bus.clear();
  const withRefresh = play(true);
  expect(without.result).toHaveLength(1);
  expect(withRefresh.seed).toBe(without.seed);
  expect(withRefresh.kickOff).toEqual(without.kickOff);
  expect(withRefresh.result).toEqual(without.result);
  expect(withRefresh.league).toEqual(without.league);
  expect(withRefresh.squad).toEqual(without.squad);
  expect(withRefresh.rngSeed).toBe(without.rngSeed);
}, 30_000);

it('a second confirm of the same preview hands back the dearer preview and spends nothing more', () => {
  const { bytes } = setup(1, 200);
  const preview = capture();
  expect(confirmRefresh(preview).ok).toBe(true);
  const saved = bytes.get(slotKey(1));
  const live = getState();
  const again = confirmRefresh(preview);
  expect(again).toMatchObject({ ok: false, reason: 'changed', preview: { used: 1, price: 80, smartsAfter: 80 } });
  expect(getState()).toBe(live);
  expect(bytes.get(slotKey(1))).toBe(saved);
});

it.each(['smarts', 'building', 'pool'] as const)('returns the new preview when the %s changed since the preview', change => {
  const { bytes } = setup(1, 100);
  const preview = capture();
  const s = getState();
  if (change === 'smarts') setState({ clubLoop: { ...s.clubLoop, smarts: 120 } });
  if (change === 'building') setState({ facilities: s.facilities.map(f => f.defId === 'scoutOffice' ? { ...f, level: 2 } : f) });
  if (change === 'pool') setState({ freeAgents: s.freeAgents.slice(1) });
  const saved = bytes.get(slotKey(1));
  const live = getState();
  expect(confirmRefresh(preview)).toMatchObject({ ok: false, reason: 'changed' });
  expect(getState()).toBe(live);
  expect(bytes.get(slotKey(1))).toBe(saved);
});

it('refuses a preview it did not capture, even when it matches', () => {
  setup(1, 40);
  const copy = JSON.parse(JSON.stringify(capture())) as RefreshPreview;
  expect(confirmRefresh(copy)).toMatchObject({ ok: false, reason: 'changed' });
  expect(getState().clubLoop.smarts).toBe(40);
});

it.each([
  ['no Scout Office', 0, 40, 'locked'],
  ['too little Electrolytes', 1, 39, 'funds'],
] as const)('refuses with %s, spending nothing and saving nothing', (_label, level, smarts, reason) => {
  const { bytes } = setup(level, smarts);
  const saved = bytes.get(slotKey(1));
  const live = getState();
  expect(captureRefreshPreview()).toMatchObject({ ok: false, reason });
  expect(getState()).toBe(live);
  expect(bytes.get(slotKey(1))).toBe(saved);
});

it('refuses on confirm when the Electrolytes went since the preview', () => {
  const { bytes } = setup(1, 40);
  const preview = capture();
  setState({ clubLoop: { ...getState().clubLoop, smarts: 39 } });
  const saved = bytes.get(slotKey(1));
  expect(confirmRefresh(preview)).toMatchObject({ ok: false, reason: 'funds' });
  expect(getState().clubLoop.smarts).toBe(39);
  expect(bytes.get(slotKey(1))).toBe(saved);
});

it('a Card Week career cannot refresh', () => {
  setup(3, 400);
  setState({ cardWeek: newCardWeek(5) });
  expect(captureRefreshPreview()).toMatchObject({ ok: false, reason: 'off' });
  expect(getState().clubLoop.smarts).toBe(400);
});

it.each(['quota', 'readback', 'source change'] as const)('a failed save (%s) spends nothing and changes nothing', fault => {
  const { bytes, store } = setup(1, 40);
  const original = bytes.get(slotKey(1))!;
  const preview = capture();
  const live = getState();
  store.setItem.mockImplementation((k, v) => {
    if (k === slotKey(1) && v !== original) {
      if (fault === 'quota') throw Error('quota');
      if (fault === 'source change') setState({ clubName: 'Changed while saving' });
      bytes.set(k, fault === 'readback' ? 'damaged bytes' : v);
    } else bytes.set(k, v);
  });
  expect(confirmRefresh(preview)).toMatchObject({ ok: false, reason: 'storage' });
  expect(bytes.get(slotKey(1))).toBe(original);
  expect(getState().clubLoop).toEqual(live.clubLoop);
  expect(getState().freeAgents).toEqual(live.freeAgents);
  expect(getState().playerPopulation).toEqual(live.playerPopulation);
});

it('refuses confirm while a slot is settling', () => {
  setup(1, 40);
  const preview = capture();
  const attempted = vi.fn();
  registerTickHook('scouts-in-interval', 0, ctx => {
    attempted(weekHeld(), confirmRefresh(preview));
    ctx.hold!();
  });
  advanceWeek();
  expect(attempted).toHaveBeenCalledWith(false, expect.objectContaining({ ok: false, reason: 'held' }));
  clearHeldWeek();
  expect(getState().clubLoop.smarts).toBe(40);
});

it('refuses confirm while a parked match owns the career', () => {
  const { bytes } = setup(1, 40);
  const preview = capture();
  bytes.set(liveMatchKey(1), fixture('live-matches/v32-au-week-6.json'));
  expect(parkedLeagueFixture(getState())).toBe(true);
  const saved = bytes.get(slotKey(1));
  expect(confirmRefresh(preview)).toMatchObject({ ok: false, reason: 'held', message: expect.stringContaining('scouts') });
  expect(bytes.get(slotKey(1))).toBe(saved);
  expect(getState().clubLoop.smarts).toBe(40);
});
