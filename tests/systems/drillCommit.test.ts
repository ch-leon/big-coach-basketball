import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../src/core/save';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { liveMatchKey, slotKey } from '../../src/core/storageKeys';
import { advanceWeek, clearHeldWeek, clearTickHooks, registerTickHook, weekHeld } from '../../src/core/time';
import { captureDrillPreview, confirmDrill } from '../../src/systems/drillCommit';
import { drillCandidates, drillClub, type DrillPreview } from '../../src/systems/drills';
import { parkedLeagueFixture } from '../../src/systems/parkedLeagueFixture';
import { parkedMatch } from '../helpers/parkedMatch';

const fixture = (path: string) => readFileSync(new URL(`../fixtures/saves/league-career/${path}`, import.meta.url), 'utf8');

/** A saved week-6 League career with a Paddock, 20 Protein and 4 Electrolytes in the bank. */
function setup() {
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
  const result = installImportedSave(fixture('week-6.json'), 1);
  if (!result.ok) throw Error(result.message);
  const s = result.state;
  const installed: GameState = {
    ...s,
    facilities: s.facilities.some(f => f.defId === 'trainingPaddock') ? s.facilities
      : [...s.facilities, { id: 'drill-paddock', defId: 'trainingPaddock', level: 1, x: 0, y: 0 }],
    clubLoop: { ...s.clubLoop, electrolytes: 20, smarts: 4 },
  };
  expect(installImportedSave(JSON.stringify(installed), 1).ok).toBe(true);
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('expected the career');
  loadState(loaded.state);
  const ids = drillCandidates(drillClub(getState()), 'chaseTheUte').filter(c => c.block === null).slice(0, 3).map(c => c.player.id);
  expect(ids).toHaveLength(3);
  return { bytes, store, ids };
}

function capture(ids: string[]): DrillPreview {
  const r = captureDrillPreview('chaseTheUte', ids);
  if (!r.ok) throw Error(r.message);
  return r.preview;
}

afterEach(() => {
  clearHeldWeek();
  clearTickHooks();
  bus.clear();
  __setStorage(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('trains three players by exactly the previewed amounts, debits once, and survives reload', () => {
  const { ids } = setup();
  const before = getState();
  const preview = capture(ids);
  const result = confirmDrill(preview);
  expect(result).toMatchObject({ ok: true, preview });
  const after = getState();
  expect(after.clubLoop).toMatchObject({ electrolytes: 12, smarts: 4 });
  for (const p of preview.players) {
    const was = before.squad.find(x => x.id === p.playerId)!;
    const now = after.squad.find(x => x.id === p.playerId)!;
    expect(p.before).toBe(was.stats.speed);
    expect(now.stats.speed).toBe(p.after);
    expect(p.gain).toBeGreaterThan(0);
    expect(now.stats.speed).toBeLessThanOrEqual(now.ceilings.speed!);
    expect({ xp: now.xp, level: now.level, unspentPoints: now.unspentPoints }).toEqual({ xp: was.xp, level: was.level, unspentPoints: was.unspentPoints });
  }
  expect(after.rngSeed).toBe(before.rngSeed);
  const reloaded = loadSlot(1);
  if (reloaded.status !== 'ok') throw Error('expected the saved career');
  expect(reloaded.state.clubLoop).toEqual(after.clubLoop);
  expect(reloaded.state.squad).toEqual(after.squad);
});

it('a second confirm of the same preview hands back the new preview and spends nothing more', () => {
  const { bytes, ids } = setup();
  const preview = capture(ids);
  expect(confirmDrill(preview).ok).toBe(true);
  const saved = bytes.get(slotKey(1));
  const live = getState();
  const again = confirmDrill(preview);
  expect(again).toMatchObject({ ok: false, reason: 'changed', preview: { balanceAfter: { electrolytes: 4 } } });
  expect(getState()).toBe(live);
  expect(bytes.get(slotKey(1))).toBe(saved);
  // The handed-back preview confirms, then the bank is too low for a third.
  if (again.ok || again.reason !== 'changed') throw Error('expected a new preview');
  expect(confirmDrill(again.preview).ok).toBe(true);
  expect(getState().clubLoop.electrolytes).toBe(4);
  expect(confirmDrill(again.preview)).toMatchObject({ ok: false, reason: 'funds' });
});

it.each(['balance', 'squad', 'building', 'gain'] as const)('returns the new preview when the %s changed since the preview', change => {
  const { bytes, ids } = setup();
  const preview = capture(ids);
  const s = getState();
  if (change === 'balance') setState({ clubLoop: { ...s.clubLoop, electrolytes: 30 } });
  if (change === 'squad') setState({ squad: s.squad.filter(p => p.id !== ids[2]) });
  if (change === 'building') setState({ facilities: s.facilities.filter(f => f.defId !== 'trainingPaddock') });
  if (change === 'gain') setState({ squad: s.squad.map(p => p.id === ids[0] ? { ...p, stats: { ...p.stats, speed: p.stats.speed + 0.01 } } : p) });
  const saved = bytes.get(slotKey(1));
  const live = getState();
  const result = confirmDrill(preview);
  if (change === 'squad') expect(result).toMatchObject({ ok: false, reason: 'selection' });
  else if (change === 'building') expect(result).toMatchObject({ ok: false, reason: 'locked' });
  else expect(result).toMatchObject({ ok: false, reason: 'changed' });
  expect(getState()).toBe(live);
  expect(bytes.get(slotKey(1))).toBe(saved);
});

it('refuses a preview it did not capture, even when it matches', () => {
  const { ids } = setup();
  const copy = JSON.parse(JSON.stringify(capture(ids))) as DrillPreview;
  expect(confirmDrill(copy)).toMatchObject({ ok: false, reason: 'changed' });
  expect(getState().clubLoop.electrolytes).toBe(20);
});

it.each(['quota', 'readback', 'source change'] as const)('a failed save (%s) spends nothing and changes nothing', fault => {
  const { bytes, store, ids } = setup();
  const original = bytes.get(slotKey(1))!;
  const preview = capture(ids);
  const live = getState();
  store.setItem.mockImplementation((k, v) => {
    if (k === slotKey(1) && v !== original) {
      if (fault === 'quota') throw Error('quota');
      if (fault === 'source change') setState({ clubName: 'Changed while saving' });
      bytes.set(k, fault === 'readback' ? 'damaged bytes' : v);
    } else bytes.set(k, v);
  });
  expect(confirmDrill(preview)).toMatchObject({ ok: false, reason: 'storage' });
  expect(bytes.get(slotKey(1))).toBe(original);
  expect(getState().clubLoop.electrolytes).toBe(20);
  expect(getState().squad.map(p => p.stats)).toEqual(live.squad.map(p => p.stats));
});

it('refuses confirm while a slot is settling', () => {
  const { ids } = setup();
  const preview = capture(ids);
  const attempted = vi.fn();
  registerTickHook('drill-in-interval', 0, ctx => {
    attempted(weekHeld(), confirmDrill(preview));
    ctx.hold!();
  });
  advanceWeek();
  expect(attempted).toHaveBeenCalledWith(false, expect.objectContaining({ ok: false, reason: 'held' }));
  clearHeldWeek();
  expect(getState().clubLoop.electrolytes).toBe(20);
});

it('refuses confirm while a parked match owns the career', () => {
  const { bytes, ids } = setup();
  const preview = capture(ids);
  bytes.set(liveMatchKey(1), parkedMatch());
  expect(parkedLeagueFixture(getState())).toBe(true);
  const saved = bytes.get(slotKey(1));
  expect(confirmDrill(preview)).toMatchObject({ ok: false, reason: 'held' });
  expect(bytes.get(slotKey(1))).toBe(saved);
  expect(getState().clubLoop.electrolytes).toBe(20);
});
