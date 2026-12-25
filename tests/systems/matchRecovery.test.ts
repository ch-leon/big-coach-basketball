import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLegacyGame } from '../helpers/legacyGame';
import { bus, type Events } from '../../src/core/events';
import { getState, setState } from '../../src/core/state';
import { __setStorage, __unlockSaves, exportSave, installImportedSave, load, save, setActiveSlot } from '../../src/core/save';
import { clearHeldWeek, clearSeasonHooks, clearTickHooks, advanceWeek, registerTickHook, weekHeld } from '../../src/core/time';
import { setCareerNamespace } from '../../src/core/storage/local';
import { DEV_TEST_PREFIX, liveMatchKey } from '../../src/core/storageKeys';
import { initLeague } from '../../src/systems/fixtures';
import { registerEconomySystem } from '../../src/systems/economy';
import { registerTrainingSystem } from '../../src/systems/training';
import { MATCH_RESTARTED_TEXT, registerPlayerMatchSystem, resumePlayerMatch } from '../../src/systems/matchday';
import { isLiveMatchRecord, liveMatchSameRules, peelLiveMatchExport, readLiveMatch, writeLiveMatch } from '../../src/systems/liveMatchRecord';
import { isMatchEngineIdentity, matchEngineIdentity } from '../../src/systems/matchEngineIdentity';
import { activePack } from '../../src/content';
import { HOOPS } from '../../src/match/hoops/knobs';
import { runMatch } from '../../src/match/club/match';
import { OFFICE_CALLS, type CallInput } from '../../src/match/club/plans';

let bytes: Map<string, string>;
let starts: Events['match:started'][];
let notes: string[];
function listen(): void {
  bus.clear();
  bus.on('match:started', event => starts.push(event));
  bus.on('ui:notify', ({ text }) => notes.push(text));
}
beforeEach(() => {
  bytes = new Map();
  const storage = { getItem: (k: string) => bytes.get(k) ?? null,
    setItem: (k: string, v: string) => { bytes.set(k, v); }, removeItem: (k: string) => { bytes.delete(k); } };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  __setStorage(storage);
  __unlockSaves();
  setCareerNamespace(null);
  setActiveSlot(1);
  clearHeldWeek(); clearTickHooks(); clearSeasonHooks();
  starts = []; notes = []; listen();
  createLegacyGame('Recovery', 524);
  initLeague(getState());
  registerTrainingSystem(); registerEconomySystem(); registerPlayerMatchSystem();
});
afterEach(() => {
  bus.clear(); clearHeldWeek(); clearTickHooks(); clearSeasonHooks();
  setCareerNamespace(null); __setStorage(null); __unlockSaves();
  Reflect.deleteProperty(globalThis, 'localStorage');
});

// A held match from another revision of the engine must restart.
const previousEngine = matchEngineIdentity().replace(/^hoops-live-\d+-/, 'hoops-live-22-');
const badIds = [undefined, 'bad identity', 'hoops-live-999-00000000000000', previousEngine] as const;
describe.each([null, DEV_TEST_PREFIX])('recovery namespace %s', namespace => {
  it.each(badIds)('restarts only this fixture on reload with identity %s, preserving once-only effects', engineId => {
    // The other namespace and another slot must remain byte-for-byte untouched.
    const other = namespace ? '' : DEV_TEST_PREFIX;
    bytes.set(other + liveMatchKey(1), 'other namespace');
    bytes.set((namespace ?? '') + liveMatchKey(2), 'other slot');
    setCareerNamespace(namespace);
    save(getState());
    expect(load()).not.toBeNull();
    const weekStart = JSON.stringify(getState());
    advanceWeek();
    const first = starts[0]!;
    const once = JSON.stringify(getState());
    const stale = { ...readLiveMatch()!, engineId, tick: 800,
      plans: [{ tick: 20, side: 'home', tactics: { offence: 'inside', defence: 'zone' } }] };
    const key = (namespace ?? '') + liveMatchKey(1);
    bytes.set(key, JSON.stringify(stale));
    // Simulate boot: state comes from the saved week start, never the held week.
    clearHeldWeek(); listen(); setState(JSON.parse(weekStart));
    advanceWeek();
    const again = starts[1]!;
    expect(JSON.stringify(getState())).toBe(once); // wages, training and RNG exactly once
    expect(again.fixture).toEqual(first.fixture);
    expect(again.home).toEqual(first.home); expect(again.away).toEqual(first.away);
    expect(again.live).toMatchObject({ seed: first.live.seed, plans: [] });
    expect(again.live.resumeAt).toBeUndefined();
    expect(notes.filter(n => n === MATCH_RESTARTED_TEXT)).toHaveLength(1);
    expect(readLiveMatch()).toMatchObject({ engineId: matchEngineIdentity(), tick: 0 });
    expect(resumePlayerMatch()).toBe(true);
    expect(JSON.stringify(getState())).toBe(once);
    expect(notes.filter(n => n === MATCH_RESTARTED_TEXT)).toHaveLength(1);
    const result = runMatch(again.home, again.away, { seed: again.live.seed });
    bus.emit('match:finished', { fixture: again.fixture, result });
    const finished = JSON.stringify(getState());
    bus.emit('match:finished', { fixture: again.fixture, result });
    expect(JSON.stringify(getState())).toBe(finished);
    expect(weekHeld()).toBe(false);
    expect(getState().week).toBe(JSON.parse(weekStart).week + 1);
    expect(readLiveMatch()).toBeNull();
    expect(bytes.get(other + liveMatchKey(1))).toBe('other namespace');
    expect(bytes.get((namespace ?? '') + liveMatchKey(2))).toBe('other slot');
  });
});

it('resumes with the plan changes made even if the stored record has gone', () => {
  advanceWeek();
  const plans = [{ tick: 30, side: 'home' as const, tactics: { offence: 'inside' as const, defence: 'zone' as const } }];
  expect(starts[0]!.live.onProgress?.(40, plans)).toBe(true);
  bytes.delete(liveMatchKey(1));
  expect(resumePlayerMatch()).toBe(true);
  const live = starts[starts.length - 1]!.live;
  expect(live.resumeAt).toBe(40);
  expect(live.plans).toEqual(plans);
});

it('keeps the calls made, in the record and without it, and drops them with an old engine', () => {
  advanceWeek();
  const { live, home, away } = starts[0]!;
  const mine = live.planSide, me = mine === 'home' ? home : away, them = mine === 'home' ? away : home;
  // No Coach's Office yet: both coaches get the least there is, and only the rival's calls for himself.
  expect([me.calls, them.calls]).toEqual([OFFICE_CALLS[0], { ...OFFICE_CALLS[0], auto: true }]);
  const calls: CallInput[] = [{ tick: 900, side: mine, call: 'timeout', plan: { defence: 'zone' } }, { tick: 2000, side: mine, call: 'pace' }];
  expect(live.onProgress?.(2100, [], 2, calls)).toBe(true);
  expect(readLiveMatch()!.calls).toEqual(calls);
  // A write that says nothing of them loses none.
  expect(live.onProgress?.(2200, [])).toBe(true);
  expect(readLiveMatch()!.calls).toEqual(calls);
  expect(isLiveMatchRecord({ ...readLiveMatch()!, calls: [{ tick: 5, side: 'home', call: 'dance' }] })).toBe(false);
  // The match with them is not the match without, and is the same each time.
  const opts = { seed: live.seed };
  expect(runMatch(home, away, { ...opts, calls })).toEqual(runMatch(home, away, { ...opts, calls }));
  expect(runMatch(home, away, { ...opts, calls }).events).not.toEqual(runMatch(home, away, opts).events);
  const stored = readLiveMatch()!;
  bytes.delete(liveMatchKey(1));
  expect(resumePlayerMatch()).toBe(true);
  expect(starts[starts.length - 1]!.live.calls).toEqual(calls);
  bytes.set(liveMatchKey(1), JSON.stringify({ ...stored, engineId: badIds[2] }));
  expect(resumePlayerMatch()).toBe(true);
  expect(starts[starts.length - 1]!.live.calls).toBeUndefined();
}, 60_000);

it('keeps how he was watching, which the held career does not save (#100)', () => {
  advanceWeek();
  const { live } = starts[0]!;
  expect(live.watch).toBeUndefined();
  expect(live.onProgress?.(40, [], 1, undefined, 'full')).toBe(true);
  // A write that says nothing of it loses nothing.
  expect(live.onProgress?.(60, [])).toBe(true);
  expect(readLiveMatch()!.watch).toBe('full');
  expect(isLiveMatchRecord({ ...readLiveMatch()!, watch: 'some of it' })).toBe(false);
  expect(resumePlayerMatch()).toBe(true);
  expect(starts[starts.length - 1]!.live.watch).toBe('full');
});

it('keeps that the word on making a call has shown (#101)', () => {
  advanceWeek();
  const { live } = starts[0]!;
  expect(live.onProgress?.(40, [])).toBe(true);
  expect(readLiveMatch()!.hinted).toBeUndefined();
  expect(live.onProgress?.(50, [], 1, undefined, 'highlights', true)).toBe(true);
  // A write that says nothing of it loses nothing.
  expect(live.onProgress?.(60, [])).toBe(true);
  expect(readLiveMatch()!.hinted).toBe(true);
  expect(isLiveMatchRecord({ ...readLiveMatch()!, hinted: 'yes' })).toBe(false);
  expect(resumePlayerMatch()).toBe(true);
  expect(starts[starts.length - 1]!.live.hinted).toBe(true);
});

it.each(badIds)('Save & exit drops incompatible inputs even at tick zero (%s), explains once and writes current metadata on progress', engineId => {
  advanceWeek();
  const before = JSON.stringify(getState());
  const record = { ...readLiveMatch()!, engineId, tick: 0, plans: [{ tick: 1, side: 'home', tactics: { offence: 'inside', defence: 'zone' } }] };
  bytes.set(liveMatchKey(1), JSON.stringify(record));
  expect(resumePlayerMatch()).toBe(true);
  const live = starts[starts.length - 1]!.live;
  expect(live.plans).toEqual([]); expect(live.resumeAt).toBeUndefined();
  live.onProgress?.(40, []);
  expect(liveMatchSameRules(readLiveMatch()!)).toBe(true);
  expect(resumePlayerMatch()).toBe(true);
  expect(notes.filter(n => n === MATCH_RESTARTED_TEXT)).toHaveLength(1);
  expect(JSON.stringify(getState())).toBe(before);
});

it.each([matchEngineIdentity(), ...badIds])('refuses a Classic export, whatever the parked match identity (%s)', engineId => {
  save(getState()); advanceWeek();
  starts[0]!.live.onProgress?.(40, []);
  const exported = JSON.parse(exportSave(getState()));
  expect(exported.hoopsLiveMatch.engineId).toBe(matchEngineIdentity());
  exported.hoopsLiveMatch.engineId = engineId;
  const before = bytes.get(liveMatchKey(1));
  const text = JSON.stringify(exported);
  expect(peelLiveMatchExport(text).bad).toBe(false);
  clearHeldWeek(); listen();
  // A Classic career is not installed. The match record stays where it was.
  const imported = installImportedSave(text, 1);
  expect(imported.ok).toBe(false);
  if (!imported.ok) expect(imported.message).toBe('Classic mode has been retired. Start a new League career.');
  expect(bytes.get(liveMatchKey(1))).toBe(before);
});

it('retains stale bytes if replacement storage fails after rebuilding the fixture', () => {
  save(getState()); const saved = JSON.stringify(getState()); advanceWeek();
  const stale = { ...readLiveMatch()!, engineId: undefined, tick: 40 };
  bytes.set(liveMatchKey(1), JSON.stringify(stale));
  clearHeldWeek(); listen(); setState(JSON.parse(saved));
  const original = bytes.get(liveMatchKey(1));
  // The old record stays present through every earlier hook and fixture creation.
  bus.on('state:changed', () => expect(bytes.get(liveMatchKey(1))).toBe(original));
  globalThis.localStorage.setItem = () => { throw new Error('full'); };
  advanceWeek();
  expect(bytes.get(liveMatchKey(1))).toBe(original);
  expect(starts[starts.length - 1]!.live.plans).toEqual([]);
  expect(resumePlayerMatch()).toBe(true);
  expect(notes.filter(n => n === MATCH_RESTARTED_TEXT)).toHaveLength(1);
});

it('does not replace stale bytes when an earlier week hook fails', () => {
  advanceWeek();
  const stale = { ...readLiveMatch()!, engineId: undefined, tick: 40 };
  bytes.set(liveMatchKey(1), JSON.stringify(stale));
  const original = bytes.get(liveMatchKey(1));
  clearHeldWeek(); listen();
  registerTickHook('failed-before-match', 35, () => { throw new Error('cannot proceed'); });
  expect(() => advanceWeek()).toThrow('cannot proceed');
  expect(bytes.get(liveMatchKey(1))).toBe(original);
  expect(notes).not.toContain(MATCH_RESTARTED_TEXT);
});

it('checks both fixture teams before using a record', () => {
  advanceWeek(); const rec = readLiveMatch()!;
  writeLiveMatch({ ...rec, awayId: 'different', tick: 100 });
  expect(resumePlayerMatch()).toBe(true);
  expect(starts[starts.length - 1]!.live.resumeAt).toBeUndefined();
});

it('identity follows actual rules and pack selection, ignoring display-only changes', async () => {
  const id = matchEngineIdentity();
  expect(isMatchEngineIdentity(id)).toBe(true);
  const pack = activePack(); const original = pack.vocab.sport;
  pack.vocab.sport = 'display only';
  expect(matchEngineIdentity()).toBe(id); pack.vocab.sport = original;
  const quarter = HOOPS.clock.quarter;
  try { HOOPS.clock.quarter++; expect(matchEngineIdentity()).not.toBe(id); }
  finally { HOOPS.clock.quarter = quarter; }
  expect(matchEngineIdentity()).toBe(id);
});

it('validates engine shape, finite nonnegative integral ticks and every timed input', () => {
  advanceWeek(); const rec = readLiveMatch()!;
  expect(isLiveMatchRecord(rec)).toBe(true);
  for (const engineId of [null, 3, '', 'hoops-live-0-00000000000000', 'bad']) {
    expect(isLiveMatchRecord({ ...rec, engineId })).toBe(false);
  }
  for (const tick of [NaN, Infinity, -1, 1.5]) expect(isLiveMatchRecord({ ...rec, tick })).toBe(false);
  for (const plans of [[null], [{}], [{ tick: 1, side: 'home', tactics: null }],
    [{ tick: Infinity, side: 'home', tactics: { offence: 'inside', defence: 'zone' } }],
    [{ tick: 1, side: 'home', tactics: { offence: 'unknown', defence: 'zone' } }]]) {
    expect(isLiveMatchRecord({ ...rec, plans })).toBe(false);
  }
  expect(isLiveMatchRecord({ ...rec, plans: [{ tick: 2, side: 'away', tactics: { offence: 'inside', defence: 'zone' } }] })).toBe(true);
});
