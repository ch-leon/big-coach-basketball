import { readFileSync } from 'node:fs';
import { createLegacyGame as createNewGame } from '../helpers/legacyGame';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutosave, exportRecoverySaves, exportSave, deleteSlot, downloadSave, EXPORT_HELD_FAILED_TEXT, getActiveSlot, getSlotMeta, getSlotSummaries, capturePlayerSlot, importIntoSlot, importIntoSlotForPlayer, importSave, load, loadCareer, retryRogueliteProfile, save, saveSettledLeagueMatch, setActiveSlot, slotKey, __setStorage, type StorageLike } from '../../src/core/save';
import { installLocks } from '../helpers/writerLocks';
import { acquireSlotWriterSession, canWriteSlot } from '../../src/core/storage/writerSession';
import { bus, type Events } from '../../src/core/events';
import { readLiveMatch, writeLiveMatch } from '../../src/systems/liveMatchRecord';
import { liveMatchKey, saveMetaKey, ROGUELITE_CARD_PREFIX } from '../../src/core/storageKeys';
import { getState, loadState, setState } from '../../src/core/state';
import { leagueSlotState } from '../helpers/leagueSlot';
import { academySeasonFixture } from '../helpers/academyCareer';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { closeLeagueSeason } from '../../src/systems/leagueCareer';
import { prepareLeagueCareer, startLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { playerMatchPending, registerPlayerMatchSystem } from '../../src/systems/matchday';

// The careers these imports install are League ones: a Classic file is refused on import (#819).
const leagueCareer = await leagueSlotState('Autosave');
const asLeague = (): void => {
  // Past the preseason, as createLegacyGame leaves its round-based career.
  const { preseason: _phase, ...state } = structuredClone(leagueCareer);
  loadState(state);
};
import { advanceWeek, clearHeldWeek, clearTickHooks, registerTickHook, resumeWeek, weekHeld } from '../../src/core/time';

// QA finding 21: a change made between weeks (here, money) was saved only by the next
// week's advance, so a phone that dropped the tab lost it. The page going away saves it,
// unless a week is held (its state is half-ticked).

/** A page stand-in: listeners by event type, and the document's visibility. */
function fakePage() {
  type Transition = { isTrusted?: boolean; persisted?: boolean };
  const listeners = new Map<string, Set<(event?: Transition) => void>>();
  const target = {
    addEventListener: (type: string, fn: (event?: Transition) => void) => { listeners.set(type, (listeners.get(type) ?? new Set()).add(fn)); },
    removeEventListener: (type: string, fn: (event?: Transition) => void) => { listeners.get(type)?.delete(fn); },
  };
  const doc = { ...target, visibilityState: 'visible' };
  const fire = (type: string, event?: Transition) => { for (const fn of listeners.get(type) ?? []) fn(event); };
  const count = () => [...listeners.values()].reduce((t, s) => t + s.size, 0);
  return { doc, win: target, fire, count };
}

let store: Map<string, string>;
let storage: StorageLike;
let writes = 0;
let off: (() => void) | undefined;
beforeEach(() => {
  store = new Map();
  writes = 0;
  storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => { writes++; store.set(k, v); },
    removeItem: (k) => void store.delete(k),
  };
  __setStorage(storage);
  setActiveSlot(1);
  createNewGame('Autosave', 21);
});
afterEach(() => {
  off?.();
  off = undefined;
  clearHeldWeek();
  clearTickHooks();
  __setStorage(null);
});

describe('enableAutosave (QA finding 21)', () => {
  it('does not let a failed import inspection transfer save authority to newer slot bytes', async () => {
    asLeague();
    save(getState());
    const key = slotKey(1);
    const other = exportSave({ ...getState(), clubName: 'Other FC' });
    store.set(key, other);
    store.set(liveMatchKey(1), 'newer parked match');
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    const setItem = storage.setItem.bind(storage);
    let importWriteAttempted = false;
    storage.setItem = (k, v) => {
      if (k === key && v.includes('Incoming FC')) { importWriteAttempted = true; throw new Error('quota'); }
      setItem(k, v);
    };
    expect(await importIntoSlotForPlayer(exportSave({ ...getState(), clubName: 'Incoming FC' }), 1)).toBeNull();
    expect(importWriteAttempted).toBe(true);
    storage.setItem = setItem;
    page.doc.visibilityState = 'hidden';
    page.fire('visibilitychange');
    expect(JSON.parse(store.get(key)!).clubName).toBe('Other FC');
    expect(store.get(liveMatchKey(1))).toBe('newer parked match');
  });

  it('title inspection, cancelled replacement and profile retry do not authorize overwriting a newer career', async () => {
    asLeague();
    save(getState());
    const key = slotKey(1);
    const other = exportSave({ ...getState(), clubName: 'Other FC' });
    store.set(key, other);
    getSlotSummaries();
    capturePlayerSlot(1);
    const replacement = startLeagueCareer({ clubName: 'Cancelled FC', seed: 42 }, { slot: 1, expectedOriginal: other });
    loadState(structuredClone(getState())); // leaving setup cancels the pending replacement
    expect(await replacement).toMatchObject({ ok: false });
    getSlotSummaries();
    retryRogueliteProfile();
    store.set(liveMatchKey(1), 'newer parked match');
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    page.doc.visibilityState = 'hidden';
    page.fire('visibilitychange');
    expect(store.get(key)).toBe(other);
    expect(store.get(liveMatchKey(1))).toBe('newer parked match');
  });

  it('does not let opening a retired Classic slot authorize stale League autosaves', () => {
    asLeague();
    save(getState());
    const key = slotKey(1);
    const classic = JSON.stringify(createNewGame('Classic from another tab', 22));
    asLeague(); // the old League career remains the running in-memory session
    store.set(key, classic);
    store.set(liveMatchKey(1), 'Classic parked bytes');
    expect(loadCareer(1).status).toBe('empty');
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    page.doc.visibilityState = 'hidden';
    page.fire('visibilitychange');
    expect(store.get(key)).toBe(classic);
    expect(store.get(liveMatchKey(1))).toBe('Classic parked bytes');
  });

  it('does not resurrect an occupied slot deleted externally before a lifecycle save', () => {
    asLeague();
    save(getState());
    const key = slotKey(1);
    store.delete(key);
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    page.doc.visibilityState = 'hidden';
    page.fire('visibilitychange');
    expect(store.has(key)).toBe(false);
  });

  it('keeps slot authority separate when the player switches away and back', () => {
    asLeague();
    save(getState());
    const slotOne = slotKey(1);
    const slotTwo = slotKey(2);
    setActiveSlot(2);
    save(getState());
    const otherSlot = store.get(slotTwo)!;
    setActiveSlot(1);
    const newer = exportSave({ ...getState(), clubName: 'Other FC' });
    store.set(slotOne, newer);
    getSlotSummaries();

    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    page.doc.visibilityState = 'hidden';
    page.fire('visibilitychange');
    expect(store.get(slotOne)).toBe(newer);
    expect(store.get(slotTwo)).toBe(otherSlot);
  });

  it('does not rewrite settled bytes, but still saves a later week listener edit', () => {
    asLeague();
    off = enableAutosave({});
    const event = { season: getState().season, week: getState().week };
    const key = slotKey(getActiveSlot());
    save(getState());
    const settledBytes = store.get(key);
    writes = 0;
    bus.emit('week:advanced', event);
    expect(writes).toBe(0);
    expect(store.get(key)).toBe(settledBytes);
    setState({ money: getState().money + 1 });
    bus.emit('week:advanced', event);
    expect(writes).toBe(1);
    expect(JSON.parse(store.get(key)!).money).toBe(getState().money);
  });

  it('does not overwrite bytes replaced externally before the week event', () => {
    asLeague();
    off = enableAutosave({});
    save(getState());
    const key = slotKey(getActiveSlot());
    const other = JSON.stringify({ ...getState(), clubName: 'Other career' });
    store.set(key, other);
    writes = 0;
    bus.emit('week:advanced', { season: getState().season, week: getState().week });
    expect(writes).toBe(0);
    expect(store.get(key)).toBe(other);
  });

  it('keeps a hidden career locked, flushes before release and reloads a cached page', async () => {
    installLocks();
    expect(await acquireSlotWriterSession(1, null)).toBe('acquired');
    asLeague();
    const page = fakePage();
    const reload = vi.fn();
    off = enableAutosave({ doc: page.doc, win: { ...page.win, location: { reload } } });
    page.doc.visibilityState = 'hidden';
    page.fire('visibilitychange');
    page.fire('pagehide', { isTrusted: false });
    expect(canWriteSlot(1, null)).toBe(true);
    const setItem = storage.setItem;
    const owned: boolean[] = [];
    storage.setItem = (key, value) => {
      if (key === slotKey(1) || key === saveMetaKey(1)) owned.push(canWriteSlot(1, null));
      setItem(key, value);
    };
    const stop = bus.on('match:save-progress', () => {
      expect(owned).toHaveLength(0);
      owned.push(canWriteSlot(1, null));
    });
    try {
      setState({ money: 654_321 });
      page.fire('pagehide', { isTrusted: true });
      page.fire('visibilitychange');
    } finally { stop(); }
    expect(owned).toEqual([true, true, true]);
    expect(JSON.parse(store.get(slotKey(1))!).money).toBe(654_321);
    expect(canWriteSlot(1, null)).toBe(false);
    page.fire('pageshow', { persisted: false });
    expect(reload).not.toHaveBeenCalled();
    page.fire('pageshow', { persisted: true });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('writes only changed bytes across hidden and pagehide, without extra revisions', () => {
    asLeague();
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    const key = slotKey(1);
    const setItem = storage.setItem;
    let payloadWrites = 0;
    storage.setItem = (k, v) => {
      if (k === key) payloadWrites++;
      setItem(k, v);
    };
    save(getState());
    page.doc.visibilityState = 'hidden';
    page.fire('visibilitychange');
    page.fire('pagehide');
    expect(payloadWrites).toBe(1);
    expect(getSlotMeta(1)?.revision).toBe(1);

    setState({ money: 123_456 });
    page.fire('visibilitychange');
    page.fire('pagehide');
    expect(payloadWrites).toBe(2);
    expect(getSlotMeta(1)?.revision).toBe(2);
    expect(JSON.parse(store.get(key)!).money).toBe(123_456);

    setState({ money: 444_444 });
    page.fire('visibilitychange');
    setState({ money: 654_321 });
    page.fire('pagehide');
    expect(payloadWrites).toBe(4);
    expect(getSlotMeta(1)?.revision).toBe(4);
    expect(JSON.parse(store.get(key)!).money).toBe(654_321);
  });

  it('retries a missed profile reward even when the career is already saved', async () => {
    const s = await prepareLeagueCareer({ clubName: 'Local', seed: 574, roguelite: true });
    // A profile receipt must come from an actual completed League season.
    const opening = s.roguelite!.opening;
    opening.confirmed = true;
    opening.remaining = opening.pack.map(c => c.cardId);
    const leagueId = s.competitions!.world!.profile.startingDivisionId;
    const preview = previewLeagueEntry(s, leagueId);
    if (!preview.ok) throw new Error(preview.message);
    const entered = acceptLeagueEntry(s, { leagueId, previewKey: preview.preview.previewKey });
    if (!entered.ok) throw new Error(entered.message);
    const closed = closeLeagueSeason(academySeasonFixture(entered.state, false));
    expect(closed.roguelite?.libraryEarned).toBe(true);
    loadState(closed);
    const reward = ROGUELITE_CARD_PREFIX + s.roguelite!.opening.pack[0]!.cardId;
    const setItem = storage.setItem;
    storage.setItem = (k, v) => {
      if (k === reward) throw new Error('profile quota');
      setItem(k, v);
    };
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    page.doc.visibilityState = 'hidden';
    page.fire('visibilitychange');
    expect(store.has(reward)).toBe(false);
    storage.setItem = setItem;
    page.fire('pagehide');
    expect(store.get(reward)).toBe('1');
    expect(getSlotMeta(1)?.revision).toBe(1);
  });

  it('keeps the original pre-migration bytes when both lifecycle events fire', () => {
    const raw = readFileSync('tests/fixtures/saves/league-career/v32-au-week-19.json', 'utf8');
    store.set(slotKey(1), raw);
    const result = loadCareer(1);
    if (result.status !== 'ok') throw Error(result.status);
    loadState(result.state);
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    page.doc.visibilityState = 'hidden';
    page.fire('visibilitychange');
    page.fire('pagehide');
    expect(exportRecoverySaves(1)).toContain(raw);
    expect(store.get(slotKey(1)) === JSON.stringify(result.state)).toBe(true);
    expect(getSlotMeta(1)?.revision).toBe(1);
  });

  it('retries a pending settlement before retiring its parked match exactly once', () => {
    asLeague();
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    const setItem = storage.setItem;
    storage.setItem = (k, v) => {
      if (k === slotKey(1)) throw new Error('temporary quota');
      setItem(k, v);
    };
    const source = getState();
    let retired = 0;
    expect(saveSettledLeagueMatch(source, { source, slot: 1, namespace: null }, () => retired++)).toBe(false);
    expect(retired).toBe(0);
    storage.setItem = setItem;
    page.doc.visibilityState = 'hidden';
    page.fire('visibilitychange');
    page.fire('pagehide');
    expect(retired).toBe(1);
    expect(getSlotMeta(1)?.revision).toBe(1);
  });

  it('saves a change made between weeks when the page is hidden or unloaded', () => {
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    setState({ money: 123_456 });
    expect(load()).toBeNull(); // nothing saved yet: no week has advanced

    page.fire('visibilitychange'); // still visible: no save
    expect(load()).toBeNull();
    page.doc.visibilityState = 'hidden';
    page.fire('visibilitychange');
    expect(load()?.money).toBe(123_456);

    setState({ money: 654_321 });
    page.fire('pagehide');
    expect(load()?.money).toBe(654_321);

    off();
    off = undefined;
    expect(page.count()).toBe(0);
    setState({ money: 1 });
    page.fire('pagehide');
    expect(load()?.money).toBe(654_321);
  });

  it('does not save a held week, whose state is half-ticked', () => {
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    setState({ money: 500 });
    page.fire('pagehide');
    expect(load()?.week).toBe(1);

    let release: (() => void) | undefined;
    registerTickHook('test-hold', 0, (ctx) => { setState({ money: 999 }); ctx.hold?.(); release = resumeWeek; });
    advanceWeek();
    expect(weekHeld()).toBe(true);
    page.fire('pagehide');
    expect(load()?.money).toBe(500); // the held week's half-ticked state is not written

    release?.(); // the week finishes: week:advanced saves it
    expect(weekHeld()).toBe(false);
    expect(load()?.week).toBe(2);
  });

  it('does not save over a save imported into the active slot (Settings → Import save, then reload)', () => {
    asLeague();
    const page = fakePage();
    save(getState());
    expect(store.has(slotKey(1))).toBe(true);
    off = enableAutosave({ doc: page.doc, win: page.win });
    const file = (clubName: string): string => exportSave({ ...getState(), clubName });

    // Into another slot: this game still owns its own, so the page going away saves it.
    expect(importIntoSlot(file('Other FC'), getActiveSlot() + 1)).not.toBeNull();
    setState({ money: 777 });
    page.fire('pagehide');
    expect(load()?.money).toBe(777);

    // Into this game's slot: Settings reloads to the title screen, and the pagehide on the
    // way must not write the game being left over the import (#295's checker).
    expect(importIntoSlot(file('Imported FC'), getActiveSlot())?.clubName).toBe('Imported FC');
    page.fire('pagehide');
    expect(load()?.clubName).toBe('Imported FC');
    page.doc.visibilityState = 'hidden';
    page.fire('visibilitychange');
    advanceWeek();
    save(getState()); // a screen that saves at once (the squad's focus) in the 600 ms before the reload
    expect(load()?.clubName).toBe('Imported FC');
    expect(load()?.week).toBe(1);
  });
});

// QA finding 22: the Lineup, the squad's focus and the fixture settings save straight after
// a change, and the HUD is live again while the rival round finishes. A change then wrote the
// held week's half-ticked state: the week's money and results in, the week counter not moved.
describe('save() during a held week (QA finding 22)', () => {
  it('writes nothing while the week is held; the week\'s end saves the change with the rest', () => {
    setState({ money: 500 });
    save(getState());
    registerTickHook('test-hold', 0, (ctx) => { setState({ money: 999 }); ctx.hold?.(); });
    advanceWeek();
    expect(weekHeld()).toBe(true);

    setState({ settings: { ...getState().settings, coachCalls: false } }); // a fixture setting, mid-hold
    save(getState());
    expect(load()).toMatchObject({ week: 1, money: 500 }); // the slot still holds the week's start

    resumeWeek();
    save(getState()); // the week's end (enableAutosave's week save)
    expect(load()).toMatchObject({ week: 2, money: 999 });
    expect(load()?.settings.coachCalls).toBe(false);
  });
});

// QA finding 21's follow-up: a held week is never written, so a change made between weeks was
// lost if the tab died while the week held (the live match, the rival round): the slot kept the
// previous week's end. The week's start saves it, before any hook can hold.
describe('the week-start save', () => {
  it('saves a change made between weeks before the week can hold', () => {
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    advanceWeek(); // week 1 → 2, saved at its end
    setState({ money: 600 }); // a hire between weeks
    registerTickHook('test-hold', 40, (ctx) => { setState({ money: 999 }); ctx.hold?.(); });
    advanceWeek();
    expect(weekHeld()).toBe(true);
    // The tab dies here, mid-match: no pagehide reaches a page the phone has already dropped.
    expect(load()).toMatchObject({ week: 2, money: 600 });
    resumeWeek();
    expect(load()).toMatchObject({ week: 3, money: 999 });
  });

  it('writes nothing at the week start when nothing changed since the last save', () => {
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    save(getState()); // a new game is saved at its first week's start (or its first hide), like any change
    writes = 0;
    advanceWeek();
    advanceWeek();
    expect(writes).toBe(2); // each week's end, no more
    setState({ money: 600 });
    advanceWeek();
    expect(writes).toBe(4); // the change at the week's start, then the week's end
    off();
    off = undefined;
    setState({ money: 700 });
    advanceWeek();
    expect(writes).toBe(4); // unsubscribed: the week-start hook is gone too
  });
});

/** The live-match record uses localStorage; point it at the same map as the slot. */
function shareLocalStorage(): void {
  const storage: StorageLike = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, v),
    removeItem: (k) => void store.delete(k),
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
}

describe('export and import during a held week', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'localStorage');
  });

  function loadLeagueMatchWeek(): void {
    const raw = readFileSync('tests/fixtures/saves/league-career/v32-au-week-6.json', 'utf8');
    const loaded = importSave(raw);
    if (!loaded.ok) throw new Error(loaded.message);
    loadState(loaded.state);
    registerPlayerMatchSystem();
  }

  function watchLeagueMatch(kickoff: () => void = advanceWeek): Events['match:started'] {
    let watched: Events['match:started'] | undefined;
    const stop = bus.on('match:started', match => { watched = match; });
    try { kickoff(); }
    finally { stop(); }
    if (!watched) throw new Error('Expected a watched League match');
    return watched;
  }

  it('keeps a queued kickoff from taking over the imported match before reload', async () => {
    shareLocalStorage();
    loadLeagueMatchWeek();
    let kickoff: (() => void) | undefined;
    advanceWeek(resume => { kickoff = resume; });
    expect(kickoff).toBeTypeOf('function');
    expect(store.get(liveMatchKey(1))).toBeUndefined();

    const original = JSON.parse(store.get(slotKey(1))!);
    const nrlLiveMatch = { season: original.season, week: original.week, round: 1, homeId: 'imported', awayId: 'rival', seed: 7, calls: [], tick: 800 };
    const incoming = { ...original, clubName: 'Imported FC', nrlLiveMatch };
    const installed = await importIntoSlotForPlayer(JSON.stringify(incoming), 1);
    expect(installed?.clubName).toBe('Imported FC');
    const outgoing = watchLeagueMatch(kickoff!);
    expect(store.get(liveMatchKey(1))).toBe(JSON.stringify(nrlLiveMatch));
    expect(outgoing.live.onProgress!([], 481, [])).toBe(false);

    const loaded = loadCareer(1);
    if (loaded.status !== 'ok') throw new Error(loaded.status);
    loadState(loaded.state);
    const current = watchLeagueMatch();
    expect(current.live.onProgress!([], 833, [])).toBe(true);
    expect(readLiveMatch()?.tick).toBe(833);
  });

  it.each([true, false])('retires outgoing writes from a watched match when the replacement has a match: %s', async hasMatch => {
    shareLocalStorage();
    installLocks();
    expect(await acquireSlotWriterSession(1, null)).toBe('acquired');
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    loadLeagueMatchWeek();
    const watched = watchLeagueMatch();
    const progress = watched.live.onProgress!;
    expect(progress([], 25, [])).toBe(true);
    const saved = JSON.parse(store.get(slotKey(1))!);
    const incomingMatch = { ...readLiveMatch()!, tick: 800, playbackSpeed: 4 };
    const incoming = { ...saved, clubName: 'Imported FC', ...(hasMatch ? { nrlLiveMatch: incomingMatch } : {}) };
    const expectedMatch = hasMatch ? JSON.stringify(incomingMatch) : undefined;
    const checkpoint = bus.on('match:save-progress', () => progress([], 61, []));
    try {
      expect((await importIntoSlotForPlayer(JSON.stringify(incoming), 1))?.clubName).toBe('Imported FC');
      expect(store.get(liveMatchKey(1))).toBe(expectedMatch);
      expect(canWriteSlot(1, null)).toBe(true);

      expect(progress([], 49, [])).toBe(false);
      expect(store.get(liveMatchKey(1))).toBe(expectedMatch);
      page.doc.visibilityState = 'hidden';
      page.fire('visibilitychange');
      expect(store.get(liveMatchKey(1))).toBe(expectedMatch);

      const result: Events['match:finished']['result'] = {
        homeScore: 12, awayScore: 6, events: [], injuries: [], weather: 'clear', momentumTimeline: [],
        stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] },
      };
      const outgoing = getState();
      bus.emit('match:finished', { fixture: watched.fixture, result });
      expect(getState()).toBe(outgoing);
      expect(playerMatchPending()).toBe(false);
      expect(store.get(liveMatchKey(1))).toBe(expectedMatch);
      page.fire('pagehide', { isTrusted: true });
      expect(canWriteSlot(1, null)).toBe(false);
      expect(store.get(liveMatchKey(1))).toBe(expectedMatch);
      expect(load()?.clubName).toBe('Imported FC');
    } finally { checkpoint(); }
  });

  it('keeps the watched match writable after refusal, rollback and import into another slot', async () => {
    shareLocalStorage();
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    loadLeagueMatchWeek();
    const progress = watchLeagueMatch().live.onProgress!;
    expect(progress([], 25, [])).toBe(true);
    const original = store.get(slotKey(1))!;
    const originalMatch = store.get(liveMatchKey(1));
    const incoming = JSON.stringify({ ...JSON.parse(original), clubName: 'Imported FC' });
    expect(await importIntoSlotForPlayer('{invalid', 1)).toBeNull();
    const setItem = storage.setItem;
    storage.setItem = (key, value) => {
      if (key === slotKey(1)) throw new Error('quota');
      setItem(key, value);
    };
    expect(await importIntoSlotForPlayer(incoming, 1)).toBeNull();
    storage.setItem = setItem;
    expect(store.get(slotKey(1))).toBe(original);
    expect(store.get(liveMatchKey(1))).toBe(originalMatch);

    expect((await importIntoSlotForPlayer(incoming, 2))?.clubName).toBe('Imported FC');
    expect(progress([], 49, [])).toBe(true);
    const checkpoint = bus.on('match:save-progress', () => expect(progress([], 61, [])).toBe(true));
    try { page.fire('pagehide'); }
    finally { checkpoint(); }
    expect(readLiveMatch()?.tick).toBe(61);
    expect(store.get(liveMatchKey(2))).toBeUndefined();
  });

  it('exports the week-start save and the match, not the half-ticked week', () => {
    shareLocalStorage();
    const page = fakePage();
    off = enableAutosave({ doc: page.doc, win: page.win });
    const money = getState().money;
    registerTickHook('hold', 40, (ctx) => { setState({ money: 1 }); ctx.hold?.(); });
    advanceWeek();
    expect(weekHeld()).toBe(true);
    expect(getState().money).toBe(1);
    const record = {
      season: getState().season, week: getState().week, round: 1, homeId: 'p', awayId: 'r', seed: 9,
      calls: [{ tick: 4, side: 'home' as const, call: 'rush' as const }], tick: 80,
    };
    expect(writeLiveMatch(record)).toBe(true);
    const parsed = JSON.parse(exportSave(getState())) as { money: number; nrlLiveMatch?: { tick: number; calls: unknown[] } };
    expect(parsed.money).toBe(money);
    expect(parsed.nrlLiveMatch?.tick).toBe(80);
    expect(parsed.nrlLiveMatch?.calls).toEqual(record.calls);

    // This round-based career is Classic, so its file is refused on import (#819) and the
    // slot keeps its bytes; the same export envelope around a League career installs.
    const before = store.get(slotKey(1));
    expect(importIntoSlot(JSON.stringify(parsed), getActiveSlot())).toBeNull();
    expect(store.get(slotKey(1))).toBe(before);
    const league = { ...structuredClone(leagueCareer), money, nrlLiveMatch: parsed.nrlLiveMatch };
    expect(importIntoSlot(JSON.stringify(league), getActiveSlot())?.money).toBe(money);
    expect(load()?.money).toBe(money);
    expect(load()).not.toHaveProperty('nrlLiveMatch');
    expect(JSON.parse(store.get(slotKey(1))!)).not.toHaveProperty('nrlLiveMatch');
    expect(readLiveMatch()?.tick).toBe(80);
  });

  it('importing a save with no match clears a stale record, and a bad record is refused', () => {
    asLeague();
    shareLocalStorage();
    save(getState());
    expect(writeLiveMatch({
      season: 1, week: 1, round: 1, homeId: 'p', awayId: 'r', seed: 3, calls: [], tick: 40,
    })).toBe(true);
    const plain = exportSave(getState());
    expect(JSON.parse(plain)).not.toHaveProperty('nrlLiveMatch');
    expect(importIntoSlot(plain, getActiveSlot())).not.toBeNull();
    expect(readLiveMatch()).toBeNull();

    const bad = JSON.parse(plain) as Record<string, unknown>;
    bad.nrlLiveMatch = { tick: 'nope' };
    expect(importIntoSlot(JSON.stringify(bad), getActiveSlot())).toBeNull();
    expect(load()?.clubName).toBe('Autosave');
  });

  it('refuses to export a held week whose last landed save is another week', () => {
    save(getState()); // week 1 landed; nothing saves the week-2 kick-off
    advanceWeek();
    registerTickHook('hold', 40, (ctx) => { setState({ money: 1 }); ctx.hold?.(); });
    advanceWeek();
    expect(weekHeld()).toBe(true);
    expect(getState().week).toBe(2);
    const notes: string[] = [];
    const offNote = bus.on('ui:notify', (n) => notes.push(n.text));
    downloadSave(getState());
    offNote();
    expect(notes).toContain(EXPORT_HELD_FAILED_TEXT);
  });

  it.each([[1, 2], [2, 0]] as const)('refuses a held phase %s snapshot when phase %s is now playing in week 1', (saved, current) => {
    setState({ preseason: saved });
    save(getState());
    setState({ preseason: current });
    registerTickHook('hold-phase', 40, (ctx) => { ctx.hold?.(); }, { trials: true });
    advanceWeek();
    expect(weekHeld()).toBe(true);
    expect(getState().week).toBe(1);
    const notes: string[] = [];
    const offNote = bus.on('ui:notify', (n) => notes.push(n.text));
    downloadSave(getState());
    offNote();
    expect(notes).toContain(EXPORT_HELD_FAILED_TEXT);
  });

  it('deletes the live-match record with the slot', () => {
    shareLocalStorage();
    save(getState());
    writeLiveMatch({ season: 1, week: 1, round: 1, homeId: 'p', awayId: 'r', seed: 3, calls: [], tick: 40 });
    expect(readLiveMatch()?.tick).toBe(40);
    deleteSlot(1);
    expect(readLiveMatch()).toBeNull();
    expect(store.has('nrl-live-match-1')).toBe(false);
    expect(store.has(slotKey(1))).toBe(false);
  });
});
