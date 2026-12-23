import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  save, load, clearSave, hasSave, enableAutosave, writeSlot,
  SAVE_KEY, CORRUPT_KEY, __setStorage, slotKey, setActiveSlot, getSlotSummaries, deleteSlot,
  migrateState, exportSave, importSave, importIntoSlot, MIGRATIONS, loadCareer,
  type StorageLike,
} from '../../src/core/save';
import { showTitleFlow, type TitleChoice } from '../../src/ui/title';
import { createNewGame, getState, SAVE_VERSION, type GameState } from '../../src/core/state';
import { initLeague } from '../../src/systems/fixtures';
import { installLocks } from '../helpers/writerLocks';
import { acquireSlotWriterSession } from '../../src/core/storage/writerSession';

function classicCareer(name: string, seed: number): GameState {
  const state = createNewGame(name, seed);
  state.league = initLeague(state);
  return state;
}
import { bus } from '../../src/core/events';
import { DEFAULT_PLAYER_COLORS, isValidColorPair } from '../../src/config';
import { leagueSlotState } from '../helpers/leagueSlot';
import { asCurrent, withoutClubLoop } from '../helpers/clubLoop';
import * as saveApi from '../../src/core/save';
import { LEGACY_SAVE_KEY, liveMatchKey, saveMetaKey } from '../../src/core/storageKeys';

// ── Map-backed fake storage (Node env has no localStorage) ───────────────────

function makeFakeStorage(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
  };
}

let storage: ReturnType<typeof makeFakeStorage>;

beforeEach(() => {
  bus.clear();
  storage = makeFakeStorage();
  __setStorage(storage);
  setActiveSlot(1);
});

afterEach(() => {
  __setStorage(null);
  vi.restoreAllMocks();
});

describe('save / load round-trip', () => {
  it('round-trips a GameState with no data loss', () => {
    const s = createNewGame('Round Trip', 42);
    save(s);
    const loaded = load();
    expect(loaded).toEqual(s);
  });

  it('persists under the slot key as JSON', () => {
    const s = createNewGame('Persist', 1);
    save(s);
    expect(storage.map.has(slotKey(1))).toBe(true);
    expect(JSON.parse(storage.map.get(slotKey(1))!)).toEqual(s);
  });

  it('keeps a club name from before the 24-character rule as it is (#616)', () => {
    const long = 'Sydney Central Business District Wombats';
    save(createNewGame(long, 3));
    expect(load()?.clubName).toBe(long);
  });
});

describe('load absence & corruption', () => {
  it('returns null when no save exists', () => {
    expect(load()).toBeNull();
  });

  it('returns null with no storage available', () => {
    __setStorage(null);
    // With no injected fake and no real localStorage (node), getStorage()->null.
    expect(load()).toBeNull();
  });

  it('unparseable JSON is corrupt: null, warns, preserves raw and source slot', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    storage.map.set(slotKey(1), '{not valid json');
    const result = load();
    expect(result).toBeNull();
    expect(warn).toHaveBeenCalledWith('nrl-sim: corrupt save, ignoring');
    expect(storage.map.get(CORRUPT_KEY)).toBe('{not valid json');
    expect(storage.map.has(slotKey(1))).toBe(true);
  });

  it('non-numeric version is corrupt', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = { ...createNewGame('V', 1), version: 'two' };
    storage.map.set(slotKey(1), JSON.stringify(bad));
    expect(load()).toBeNull();
    expect(storage.map.has(CORRUPT_KEY)).toBe(true);
  });

  it('missing required key is corrupt', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = createNewGame('M', 1) as unknown as Record<string, unknown>;
    delete s.league;
    storage.map.set(slotKey(1), JSON.stringify(s));
    expect(load()).toBeNull();
  });

  it('non-object payload is corrupt', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    storage.map.set(slotKey(1), JSON.stringify(42));
    expect(load()).toBeNull();
    expect(storage.map.get(CORRUPT_KEY)).toBe('42');
  });

  it('null payload is corrupt', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    storage.map.set(slotKey(1), JSON.stringify(null));
    expect(load()).toBeNull();
  });

  it('squad not an array is corrupt', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = createNewGame('SQ', 1) as unknown as Record<string, unknown>;
    s.squad = 'nope';
    storage.map.set(slotKey(1), JSON.stringify(s));
    expect(load()).toBeNull();
  });

  it('no exception escapes any corrupt path', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    storage.map.set(slotKey(1), '\u0000\u0000broken');
    expect(() => load()).not.toThrow();
  });
});

describe('clearSave / hasSave', () => {
  it('clearSave removes the active slot but leaves CORRUPT_KEY', () => {
    save(createNewGame('C', 1));
    storage.map.set(CORRUPT_KEY, 'old-corrupt');
    clearSave();
    expect(storage.map.has(slotKey(1))).toBe(false);
    expect(storage.map.get(CORRUPT_KEY)).toBe('old-corrupt');
  });

  it('hasSave reflects presence', () => {
    expect(hasSave()).toBe(false);
    save(createNewGame('H', 1));
    expect(hasSave()).toBe(true);
    clearSave();
    expect(hasSave()).toBe(false);
  });
});

describe('storage error handling', () => {
  it('quota/storage errors surface via ui:notify and never throw', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const notes: Array<{ text: string; kind: string }> = [];
    bus.on('ui:notify', (p) => notes.push(p));

    const throwing: StorageLike = {
      getItem: () => null,
      setItem: () => { throw new DOMException('quota', 'QuotaExceededError'); },
      removeItem: () => {},
    };
    __setStorage(throwing);

    const s = createNewGame('Q', 1);
    expect(() => save(s)).not.toThrow();
    expect(notes).toEqual([{ text: 'Save failed: storage full', kind: 'danger' }]);
    expect(warn).toHaveBeenCalled();
  });

  it('save with no storage warns via ui:notify and does not throw', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    __setStorage(null);
    const notes: Array<{ text: string; kind: string }> = [];
    bus.on('ui:notify', (p) => notes.push(p));
    const s = createNewGame('NS', 1);
    expect(() => save(s)).not.toThrow();
    expect(notes[0].kind).toBe('danger');
  });
});

describe('enableAutosave', () => {
  it('persists on week:advanced but cannot recreate an externally deleted slot', () => {
    const s = createNewGame('AS', 1);
    const unsub = enableAutosave();

    bus.emit('week:advanced', { week: 2, season: 1 });
    expect(storage.map.has(slotKey(1))).toBe(true);
    // A stale active session must not recreate a slot deleted by another owner.
    storage.map.delete(slotKey(1));
    bus.emit('week:advanced', { week: 3, season: 1 });
    expect(storage.map.has(slotKey(1))).toBe(false);

    unsub();
    storage.map.delete(slotKey(1));
    bus.emit('week:advanced', { week: 4, season: 1 });
    expect(storage.map.has(slotKey(1))).toBe(false);
    // sanity: saved payload is the live state
    void s;
  });

  it('autosaves the current live state', () => {
    createNewGame('LIVE', 5);
    enableAutosave();
    bus.emit('week:advanced', { week: 2, season: 1 });
    const loaded = load() as GameState;
    expect(loaded).toEqual(getState());
  });
});

// ── Title flow: exercised against a tiny in-file DOM stub (node env, no jsdom) ─

interface StubEl {
  tagName: string;
  children: StubEl[];
  parentNode: StubEl | null;
  style: { cssText: string; display: string };
  attrs: Record<string, string>;
  _text: string;
  type: string;
  value: string;
  _listeners: Record<string, Array<() => void>>;
  append(...children: StubEl[]): void;
  appendChild(c: StubEl): StubEl;
  insertBefore(c: StubEl, before: StubEl | null): StubEl;
  remove(): void;
  removeChild(c: StubEl): StubEl;
  addEventListener(ev: string, fn: () => void): void;
  setAttribute(k: string, v: string): void;
  focus(): void;
  click(): void;
  replaceChildren(): void;
  set textContent(v: string);
  get textContent(): string;
  querySelector(sel: string): StubEl | null;
}

function makeStubEl(tagName: string): StubEl {
  const el: StubEl = {
    tagName,
    children: [],
    parentNode: null,
    style: new Proxy({ cssText: '', display: '' } as { cssText: string; display: string }, {
      get: (t, p: string) => (p in t ? (t as Record<string, string>)[p] : ''),
      set: (t, p: string, v) => { (t as Record<string, string>)[p] = String(v); return true; },
    }),
    attrs: {},
    _text: '',
    type: '',
    value: '',
    _listeners: {},
    append(...children) { for (const c of children) el.appendChild(c); },
    appendChild(c) { c.remove(); c.parentNode = el; el.children.push(c); return c; },
    insertBefore(c, before) {
      if (!before) return el.appendChild(c);
      if (before.parentNode !== el) throw Error('Missing reference child');
      if (before === c) return c;
      c.remove();
      c.parentNode = el;
      el.children.splice(el.children.indexOf(before), 0, c);
      return c;
    },
    remove() { el.parentNode?.removeChild(el); },
    removeChild(c) {
      const i = el.children.indexOf(c);
      if (i >= 0) el.children.splice(i, 1);
      c.parentNode = null;
      return c;
    },
    addEventListener(ev, fn) { (el._listeners[ev] ||= []).push(fn); },
    setAttribute(k, v) { el.attrs[k] = v; },
    focus() {},
    replaceChildren() { for (const c of el.children) c.parentNode = null; el.children = []; },
    click() { for (const fn of el._listeners.click ?? []) fn(); },
    set textContent(v: string) { el._text = v; },
    get textContent(): string { return el._text; },
    querySelector(sel: string): StubEl | null {
      // supports only [data-attr] selectors used in tests
      const m = sel.match(/^\[([^\]=]+)(?:="([^"]*)")?\]$/);
      const key = m ? m[1] : sel;
      const want = m?.[2];
      const walk = (node: StubEl): StubEl | null => {
        if (key in node.attrs && (want === undefined || node.attrs[key] === want)) return node;
        for (const c of node.children) {
          const found = walk(c);
          if (found) return found;
        }
        return null;
      };
      for (const c of el.children) {
        const found = walk(c);
        if (found) return found;
      }
      return null;
    },
  };
  return el;
}

describe('showTitleFlow', () => {
  beforeEach(() => {
    // Install a minimal document global for the title flow.
    (globalThis as unknown as { document: { createElement(t: string): StubEl } }).document = {
      createElement: (t: string) => makeStubEl(t),
    };
  });

  afterEach(() => {
    delete (globalThis as unknown as { document?: unknown }).document;
  });

  it('with no save: goes straight to New Game form and resolves {new, clubName}', async () => {
    // ensure no save present
    clearSave();
    const root = makeStubEl('div');
    const p: Promise<TitleChoice> = showTitleFlow(root as unknown as HTMLElement);
    await vi.dynamicImportSettled();

    const input = root.querySelector('[data-nrl-clubname]');
    const start = root.querySelector('[data-nrl-start]');
    expect(input).not.toBeNull();
    expect(start).not.toBeNull();

    input!.value = '  Sharks  ';
    start!.click();

    const choice = await p;
    expect(choice).toMatchObject({ mode: 'new', clubName: 'Sharks' }); // trimmed
    expect(root.children.length).toBe(0); // overlay removed
  });

  it('scrolls instead of clipping when taller than a landscape phone, inside the safe area (QA, #347)', () => {
    clearSave();
    const root = makeStubEl('div');
    void showTitleFlow(root as unknown as HTMLElement);
    const overlay = root.querySelector('[data-nrl-title]')!;
    const css = overlay.children.find((c) => c.tagName === 'style')!.textContent;
    const rule = (sel: string): string => css.match(new RegExp(`\\${sel} \\{([^}]*)\\}`))![1]!;
    expect(rule('.nrl-title')).toContain('overflow-y: auto');
    expect(rule('.nrl-title')).not.toContain('justify-content: center');
    for (const side of ['top', 'right', 'bottom', 'left']) expect(rule('.nrl-title')).toContain(`env(safe-area-inset-${side}`);
    expect(rule('.nrl-title-main')).toContain('margin: auto 0');
  });

  it('empty club name falls back to default', async () => {
    clearSave();
    const root = makeStubEl('div');
    const p = showTitleFlow(root as unknown as HTMLElement);
    await vi.dynamicImportSettled();
    root.querySelector('[data-nrl-clubname]')!.value = '   ';
    root.querySelector('[data-nrl-start]')!.click();
    expect(await p).toMatchObject({ mode: 'new', clubName: 'Cavehole Crushers' });
  });

  it('with a save: Continue resolves {continue}', async () => {
    writeSlot(1, await leagueSlotState('Existing'));
    const root = makeStubEl('div');
    const p = showTitleFlow(root as unknown as HTMLElement);
    await vi.dynamicImportSettled();

    const cont = root.querySelector('[data-nrl-continue-1]');
    expect(cont).not.toBeNull();
    cont!.click();
    expect(await p).toEqual({ mode: 'continue' });
    expect(root.children.length).toBe(0);
  });

  it('ignores a Classic save that needs a lineup repair: no Continue, and its bytes stay', () => {
    const s = classicCareer('Missing selection', 525);
    delete (s.lineup as unknown as Record<string, unknown>).captain;
    const original = JSON.stringify(s, null, 2);
    storage.map.set(slotKey(1), original);
    const root = makeStubEl('div');
    void showTitleFlow(root as unknown as HTMLElement);
    expect(root.querySelector('[data-nrl-continue-1]')).toBeNull();
    expect(storage.map.get(slotKey(1))).toBe(original);
  });

  it('with a save: New game opens the setup step, and Start asks before replacing the season (#350 T2)', async () => {
    writeSlot(1, await leagueSlotState('Existing'));
    const root = makeStubEl('div');
    let settled = false;
    const p = showTitleFlow(root as unknown as HTMLElement).then((c) => { settled = true; return c; });
    await vi.dynamicImportSettled();

    // The slot cards, no setup yet.
    expect(root.querySelector('[data-nrl-clubname]')).toBeNull();
    root.querySelector('[data-nrl-new-1]')!.click();
    await vi.dynamicImportSettled();
    // The setup step replaces the cards.
    expect(root.querySelector('[data-nrl-slot-1]')).toBeNull();
    const input = root.querySelector('[data-nrl-clubname]');
    expect(input).not.toBeNull();
    input!.value = 'Bulldogs';
    root.querySelector('[data-nrl-start]')!.click();
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(root.querySelector('[data-nrl-confirm]')!.textContent).toContain('This replaces Existing (S1 W1)');
    root.querySelector('[data-nrl-start-cancel]')!.click();
    expect(root.querySelector('[data-nrl-confirm]')).toBeNull();
    root.querySelector('[data-nrl-start]')!.click();
    root.querySelector('[data-nrl-start-confirm]')!.click();
    expect(await p).toMatchObject({ mode: 'new', clubName: 'Bulldogs' });
  });

  it('Back from the setup step returns to the slot cards', async () => {
    writeSlot(1, await leagueSlotState('Existing'));
    const root = makeStubEl('div');
    void showTitleFlow(root as unknown as HTMLElement);
    root.querySelector('[data-nrl-new-1]')!.click();
    root.querySelector('[data-nrl-back]')!.click();
    expect(root.querySelector('[data-nrl-clubname]')).toBeNull();
    expect(root.querySelector('[data-nrl-continue-1]')).not.toBeNull();
  });

  it('names every kit swatch (#351 T3)', () => {
    clearSave();
    const root = makeStubEl('div');
    void showTitleFlow(root as unknown as HTMLElement);
    expect(root.querySelector('[data-nrl-primary="#c0392b"]')!.attrs['aria-label']).toBe('Primary Crimson');
    expect(root.querySelector('[data-nrl-secondary="#1a1a2e"]')!.attrs['aria-label']).toBe('Secondary Navy-black');
    expect(root.querySelector('[data-nrl-primary="#f4d03f"]')!.attrs['aria-pressed']).toBe('true');
  });

  it('resolves exactly once (double click ignored)', async () => {
    clearSave();
    const root = makeStubEl('div');
    const p = showTitleFlow(root as unknown as HTMLElement);
    await vi.dynamicImportSettled();
    const start = root.querySelector('[data-nrl-start]')!;
    start.click();
    start.click(); // second click after removal must be a no-op
    expect(await p).toMatchObject({ mode: 'new', clubName: 'Cavehole Crushers' });
  });
});

// ── Migration, future versions, export/import, slots ─────────────────────────

describe('migrateState', () => {
  it.each(Array.from({ length: 23 }, (_, i) => i + 1))('rejects v%i without migration or mutation', version => {
    const raw = { ...createNewGame('Old', 7), version };
    const before = JSON.stringify(raw);
    const result = migrateState(raw);
    expect(result).toMatchObject({ ok: false, outcome: 'unrecoverable', message: expect.stringMatching(/older version.*start a new career/i) });
    expect(JSON.stringify(raw)).toBe(before);
  });
  it('has no migration from 23 to 24', () => {
    expect(MIGRATIONS.some(m => m.from === 23)).toBe(false);
  });
  it('migrates a v35 Classic save to v36 untouched, with no card week', () => {
    const raw = { ...withoutClubLoop(createNewGame('Old', 7)), version: 35 };
    const before = JSON.stringify(raw);
    const result = migrateState(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state).toEqual(asCurrent(raw));
    expect(result.state.cardWeek).toBeUndefined();
    expect(JSON.stringify(raw)).toBe(before);
    expect(MIGRATIONS.find(m => m.from === 35)).toMatchObject({ to: 36 });
  });
  it('migrates a v35 League career to v36 with no card week', () => {
    const raw = JSON.parse(readFileSync(new URL('../fixtures/saves/v34-challenges/v34-au-week-5.json', import.meta.url), 'utf8'));
    const result = migrateState({ ...raw, version: 35 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.version).toBe(SAVE_VERSION);
    expect(result.state.cardWeek).toBeUndefined();
  });
  it('refuses a v35 save that carries a card week', () => {
    const raw = { ...createNewGame('Old', 7), version: 35, cardWeek: { rng: 1, owed: 3, offer: null, history: [], cardPlayers: [] } };
    expect(migrateState(raw)).toMatchObject({ ok: false, message: expect.stringMatching(/card week/i) });
  });
  it('refuses a future version with a clear message', () => {
    expect(migrateState({ version: SAVE_VERSION + 1 })).toMatchObject({ ok: false, reason: 'future', message: expect.stringMatching(/newer version/i) });
  });
  it.each([null, 42, [], {}, { version: '23' }])('rejects malformed input %j', raw => {
    expect(migrateState(raw)).toMatchObject({ ok: false, reason: 'corrupt' });
  });
});

describe('load: legacy and future saves', () => {
  it('a future-version save is refused, notified, and left untouched', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const notes: Array<{ text: string; kind: string }> = [];
    bus.on('ui:notify', (p) => notes.push(p));
    const raw = JSON.stringify({ ...createNewGame('Fut', 1), version: SAVE_VERSION + 1 });
    storage.map.set(slotKey(1), raw);
    expect(load()).toBeNull();
    expect(storage.map.get(slotKey(1))).toBe(raw);
    expect(storage.map.has(CORRUPT_KEY)).toBe(false);
    expect(notes[0].kind).toBe('danger');
    expect(notes[0].text).toMatch(/newer version/i);
  });

  it('the legacy single save appears in slot 1, then the legacy key is removed', async () => {
    const s = await leagueSlotState('Legacy');
    const raw = JSON.stringify(s);
    storage.map.set(SAVE_KEY, raw);
    const sums = getSlotSummaries();
    expect(sums[0]).toMatchObject({ slot: 1, status: 'ok', clubName: 'Legacy' });
    expect(sums[1].status).toBe('empty');
    expect(sums[2].status).toBe('empty');
    expect(storage.map.get(slotKey(1))).toBe(raw);
    expect(storage.map.has(SAVE_KEY)).toBe(false);
    expect(load()).toEqual({ ...s, version: SAVE_VERSION });
  });

  it('leaves legacy bytes during unlocked title inspection and promotes them on locked Continue', async () => {
    const raw = JSON.stringify(await leagueSlotState('Locked legacy'));
    storage.map.set(SAVE_KEY, raw);
    installLocks();
    expect(getSlotSummaries()[0]).toMatchObject({ status: 'ok', clubName: 'Locked legacy' });
    expect(storage.map.get(SAVE_KEY)).toBe(raw);
    expect(storage.map.has(slotKey(1))).toBe(false);
    expect(await acquireSlotWriterSession(1, null)).toBe('acquired');
    expect(loadCareer()).toMatchObject({ status: 'ok', state: { clubName: 'Locked legacy' } });
    expect(storage.map.get(slotKey(1))).toBe(raw);
    expect(storage.map.has(SAVE_KEY)).toBe(false);
  });

  it('adds the ladder place the caller reads, and leaves it off at 0 or when the read throws (SuperCOOKED 11)', async () => {
    storage.map.set(slotKey(1), JSON.stringify(await leagueSlotState('Placed')));
    expect(getSlotSummaries()[0]).not.toHaveProperty('ladder');
    expect(getSlotSummaries(() => 4)[0]).toMatchObject({ status: 'ok', clubName: 'Placed', ladder: 4 });
    expect(getSlotSummaries(() => 0)[0]).not.toHaveProperty('ladder');
    const broken = getSlotSummaries(() => { throw new Error('no ladder'); })[0];
    expect(broken).toMatchObject({ status: 'ok', clubName: 'Placed' });
    expect(broken).not.toHaveProperty('ladder');
  });

  it('keeps the legacy key when the slot write fails, and still shows it in slot 1', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const raw = JSON.stringify(await leagueSlotState('Keep'));
    storage.map.set(SAVE_KEY, raw);
    const failing: StorageLike = {
      getItem: (k) => storage.getItem(k),
      setItem: () => { throw new DOMException('quota', 'QuotaExceededError'); },
      removeItem: (k) => storage.removeItem(k),
    };
    __setStorage(failing);
    expect(getSlotSummaries()[0]).toMatchObject({ status: 'ok', clubName: 'Keep' });
    expect(storage.map.get(SAVE_KEY)).toBe(raw);
    expect(load()).not.toBeNull();
  });

  it('never overwrites an occupied slot 1 with the legacy save', () => {
    const slot1 = JSON.stringify(createNewGame('Slot1', 1));
    const legacy = JSON.stringify({ ...createNewGame('Legacy', 2), version: 1 });
    storage.map.set(slotKey(1), slot1);
    storage.map.set(SAVE_KEY, legacy);
    getSlotSummaries();
    expect(storage.map.get(slotKey(1))).toBe(slot1);
    expect(storage.map.get(SAVE_KEY)).toBe(legacy);
  });
});

describe('slots', () => {
  it('saves to the active slot independently', async () => {
    save(await leagueSlotState('A'));
    setActiveSlot(2);
    save(await leagueSlotState('B'));
    expect(getSlotSummaries().map((s) => s.clubName)).toEqual(['A', 'B', undefined]);
    expect(load()!.clubName).toBe('B');
    setActiveSlot(1);
    expect(load()!.clubName).toBe('A');
  });

  it('deleteSlot clears only that slot', () => {
    save(createNewGame('A', 1));
    setActiveSlot(3);
    save(createNewGame('C', 3));
    deleteSlot(3);
    expect(hasSave(3)).toBe(false);
    expect(hasSave(1)).toBe(true);
  });

  it('rejects out-of-range slots', () => {
    expect(() => setActiveSlot(0)).toThrow();
    expect(() => setActiveSlot(4)).toThrow();
  });
});

describe('export / import', () => {
  it('export then import round-trips to an identical state', () => {
    const s = createNewGame('Round', 99);
    const res = importSave(exportSave(s));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.state).toEqual(s);
  });

  it('import rejects garbage, wrong shape and future versions without writing', () => {
    expect(importSave('not json').ok).toBe(false);
    expect(importSave('{"version":1}').ok).toBe(false);
    const fut = importSave(JSON.stringify({ ...createNewGame('F', 1), version: 99 }));
    expect(fut.ok).toBe(false);
    if (!fut.ok) expect(fut.message).toMatch(/newer version/i);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(importIntoSlot('not json', 2)).toBeNull();
    expect(storage.map.has(slotKey(2))).toBe(false);
  });

  it('importIntoSlot writes a current state to the slot', async () => {
    const s = await leagueSlotState('Imp');
    const out = importIntoSlot(JSON.stringify(s), 2);
    expect(out).toEqual(s);
    setActiveSlot(2);
    expect(load()).toEqual(s);
  });
});

describe('title flow new-game options', () => {
  beforeEach(() => {
    (globalThis as unknown as { document: { createElement(t: string): StubEl } }).document = {
      createElement: (t: string) => makeStubEl(t),
    };
  });
  afterEach(() => {
    delete (globalThis as unknown as { document?: unknown }).document;
  });

  it('returns the picked colours and difficulty', async () => {
    clearSave();
    const root = makeStubEl('div');
    const p: Promise<TitleChoice> = showTitleFlow(root as unknown as HTMLElement);
    await vi.dynamicImportSettled();
    root.querySelector('[data-nrl-primary="#c0392b"]')!.click();
    root.querySelector('[data-nrl-difficulty-hard]')!.click();
    root.querySelector('[data-nrl-start]')!.click();
    const choice = await p;
    expect(choice.difficulty).toBe('hard');
    expect(choice.colors?.[0]).toBe('#c0392b');
    expect(isValidColorPair(choice.colors![0], choice.colors![1])).toBe(true);
  });

  it('defaults to Normal and the default kit', async () => {
    clearSave();
    const root = makeStubEl('div');
    const p: Promise<TitleChoice> = showTitleFlow(root as unknown as HTMLElement);
    await vi.dynamicImportSettled();
    root.querySelector('[data-nrl-start]')!.click();
    expect(await p).toMatchObject({ difficulty: 'normal', colors: DEFAULT_PLAYER_COLORS });
  });
});

describe('title flow slots', () => {
  beforeEach(() => {
    (globalThis as unknown as { document: { createElement(t: string): StubEl } }).document = {
      createElement: (t: string) => makeStubEl(t),
    };
  });
  afterEach(() => {
    delete (globalThis as unknown as { document?: unknown }).document;
  });

  it('shows three slots; Continue on slot 2 makes it the active slot', async () => {
    writeSlot(1, await leagueSlotState('One'));
    writeSlot(2, await leagueSlotState('Two'));
    setActiveSlot(1);
    const root = makeStubEl('div');
    const p = showTitleFlow(root as unknown as HTMLElement);
    await vi.dynamicImportSettled();
    for (const n of [1, 2, 3]) expect(root.querySelector(`[data-nrl-slot-${n}]`)).not.toBeNull();
    expect(root.querySelector('[data-nrl-continue-3]')).toBeNull();
    root.querySelector('[data-nrl-continue-2]')!.click();
    expect(await p).toEqual({ mode: 'continue' });
    expect(load()!.clubName).toBe('Two');
  });

  it('New Game on an empty slot targets that slot', async () => {
    writeSlot(1, await leagueSlotState('One'));
    const root = makeStubEl('div');
    const p = showTitleFlow(root as unknown as HTMLElement);
    await vi.dynamicImportSettled();
    root.querySelector('[data-nrl-new-3]')!.click();
    await vi.dynamicImportSettled();
    root.querySelector('[data-nrl-clubname]')!.value = 'Third';
    root.querySelector('[data-nrl-start]')!.click();
    expect(await p).toMatchObject({ mode: 'new', clubName: 'Third' });
    save(createNewGame('Third', 3));
    expect(hasSave(3)).toBe(true);
  });

  it('Delete needs a second click and then empties the slot', async () => {
    writeSlot(1, await leagueSlotState('One'));
    const root = makeStubEl('div');
    void showTitleFlow(root as unknown as HTMLElement);
    root.querySelector('[data-nrl-delete-1]')!.click();
    expect(hasSave(1)).toBe(true);
    root.querySelector('[data-nrl-delete-1]')!.click();
    expect(hasSave(1)).toBe(false);
    expect(root.querySelector('[data-nrl-delete-1]')).toBeNull();
    expect(root.querySelector('[data-nrl-new-1]')!.textContent).toBe('New club ▸');
  });

  it('cancels a stale two-tap delete and leaves replacement bytes, parked match, and metadata untouched', async () => {
    const original = await leagueSlotState('Original');
    const replacement = await leagueSlotState('Replacement');
    writeSlot(1, original);
    const root = makeStubEl('div');
    void showTitleFlow(root as unknown as HTMLElement);
    const del = root.querySelector('[data-nrl-delete-1]')!;
    del.click();

    storage.map.set(slotKey(1), JSON.stringify(replacement));
    storage.map.set(saveMetaKey(1), 'replacement meta');
    storage.map.set(liveMatchKey(1), 'replacement parked match');
    del.click();

    expect(storage.map.get(slotKey(1))).toBe(JSON.stringify(replacement));
    expect(storage.map.get(saveMetaKey(1))).toBe('replacement meta');
    expect(storage.map.get(liveMatchKey(1))).toBe('replacement parked match');
    expect(root.querySelector('[data-nrl-slot-label-1]')!.textContent).toBe('Replacement');
    expect(root.querySelector('[data-nrl-delete-1]')!.textContent).toBe('Delete');
  });

  it('refreshes instead of arming Delete when the rendered slot changed before the first tap', async () => {
    writeSlot(1, await leagueSlotState('Rendered career'));
    const root = makeStubEl('div');
    void showTitleFlow(root as unknown as HTMLElement);
    const replacement = JSON.stringify(await leagueSlotState('Replacement before tap'));
    storage.map.set(slotKey(1), replacement);
    storage.map.set(saveMetaKey(1), 'replacement meta');
    storage.map.set(liveMatchKey(1), 'replacement parked match');

    root.querySelector('[data-nrl-delete-1]')!.click();

    expect(storage.map.get(slotKey(1))).toBe(replacement);
    expect(storage.map.get(saveMetaKey(1))).toBe('replacement meta');
    expect(storage.map.get(liveMatchKey(1))).toBe('replacement parked match');
    expect(root.querySelector('[data-nrl-slot-label-1]')!.textContent).toBe('Replacement before tap');
    expect(root.querySelector('[data-nrl-delete-1]')!.textContent).toBe('Delete');
  });

  it.each([liveMatchKey(1), saveMetaKey(1), LEGACY_SAVE_KEY])('cancels if only %s changes between taps', async key => {
    writeSlot(1, await leagueSlotState('Original'));
    const original = storage.map.get(slotKey(1));
    const root = makeStubEl('div');
    void showTitleFlow(root as unknown as HTMLElement);
    const del = root.querySelector('[data-nrl-delete-1]')!;
    del.click();
    const replacement = JSON.stringify({ version: SAVE_VERSION + 1, clubName: 'Future club' });
    storage.map.set(key, replacement);
    del.click();
    expect(storage.map.get(key)).toBe(replacement);
    expect(storage.map.get(slotKey(1))).toBe(original);
    expect(root.querySelector('[data-nrl-delete-1]')!.textContent).toBe('Delete');
  });

  it('revokes a pending native delete if the title flow settles', async () => {
    writeSlot(1, await leagueSlotState('Waiting career'));
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const remove = vi.spyOn(saveApi, 'deleteSlotForPlayer').mockReturnValue(pending);
    const root = makeStubEl('div');
    const choice = showTitleFlow(root as unknown as HTMLElement);
    root.querySelector('[data-nrl-delete-1]')!.click();
    root.querySelector('[data-nrl-delete-1]')!.click();
    expect(remove).toHaveBeenCalledOnce();
    const owns = remove.mock.calls[0]![2]!;
    expect(owns()).toBe(true);

    root.querySelector('[data-nrl-continue-1]')!.click();
    expect(await choice).toMatchObject({ mode: 'continue' });
    expect(owns()).toBe(false);
    finish();
    await pending;
    await Promise.resolve();
    expect(root.querySelector('[data-nrl-slot-1]')).toBeNull();
  });

  it('an unreadable slot stays put when Start is pressed, with its export, until it is deleted', async () => {
    const raw = 'original rejected bytes';
    storage.map.set(slotKey(1), raw);
    const root = makeStubEl('div');
    void showTitleFlow(root as unknown as HTMLElement);
    expect(root.querySelector('[data-nrl-slot-label-1]')!.textContent).toBe('Unreadable save');
    expect(root.querySelector('[data-nrl-recover-1]')).not.toBeNull();
    expect(root.querySelector('[data-nrl-continue-1]')).toBeNull();
    root.querySelector('[data-nrl-new-1]')!.click();
    await vi.dynamicImportSettled();
    root.querySelector('[data-nrl-start]')!.click();
    // A new League career does not overwrite an unreadable save. Delete does, on the second tap.
    expect(storage.map.get(slotKey(1))).toBe(raw);
    expect(root.querySelector('[data-nrl-slot-label-1]')!.textContent).toBe('Unreadable save');
    root.querySelector('[data-nrl-delete-1]')!.click();
    root.querySelector('[data-nrl-delete-1]')!.click();
    expect(storage.map.get(slotKey(1))).toBeUndefined();
  });

  it('a future-version slot offers Delete but not Continue or New', () => {
    storage.map.set(slotKey(1), JSON.stringify({
      ...createNewGame('F', 1), version: 99, competitions: { leagueCareer: { phase: 'active' } },
    }));
    const root = makeStubEl('div');
    void showTitleFlow(root as unknown as HTMLElement);
    expect(root.querySelector('[data-nrl-continue-1]')).toBeNull();
    expect(root.querySelector('[data-nrl-new-1]')).toBeNull();
    expect(root.querySelector('[data-nrl-recover-1]')).not.toBeNull();
    expect(root.querySelector('[data-nrl-delete-1]')).not.toBeNull();
  });
});
