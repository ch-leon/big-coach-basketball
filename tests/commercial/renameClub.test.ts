// A career that was here before the paid version keeps the full game when its club is renamed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FIRST_RUN_KEY, RENAME_UNSAVED_TEXT, demoBlocked, initCommercial, isGrandfathered, recordFirstRun, setDemoSlot, __resetDemo,
} from '../../src/commercial/demo';
import { __resetEntitlementService } from '../../src/commercial/entitlements';
import { __setCommercial } from '../../src/commercial/flags';
import { bus } from '../../src/core/events';
import * as saves from '../../src/core/save';
import { createNewGame, getState, loadState, setState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import * as portraits from '../../src/art/portrait';
import { advanceWeek, clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../../src/core/time';
import { commitFirstChoice, firstChoices } from '../../src/prologue/firstDay';
import { initLeague } from '../../src/systems/fixtures';
import { renameClub } from '../../src/systems/rename';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { openKitDesigner } from '../../src/ui/screens/kit';
import { stubDocument, type StubNode } from '../ui/stubDom';
import { localClub, reopen } from '../prologue/local';
import { stubLocalStorage, type MemStorage } from './memStorage';

let storage: MemStorage;
let offers = 0;
/** Tap Play Week: whether the week played, with no offer. */
function playsOn(): boolean {
  const { week } = getState(), before = offers;
  advanceWeek();
  return getState().week === week + 1 && offers === before;
}
/** A later visit: nothing read before is remembered. */
function reload(): void {
  __resetDemo();
  setDemoSlot(1);
}
const record = () => JSON.parse(storage.map.get(FIRST_RUN_KEY)!) as { slots: { slot: number; clubName: string }[] };

/** Kit & colours: type a name and tap Rename. Returns the line under the box. */
function viaKit(name: string): string {
  openKitDesigner();
  const body = document.body as unknown as StubNode;
  const input = body.querySelector('[data-club-rename]')! as StubNode & { value: string };
  input.value = name;
  for (const fn of (input as unknown as { listeners: Record<string, (() => void)[]> }).listeners.input ?? []) fn();
  body.querySelectorAll('button').find((b: StubNode) => b.textContent === 'Rename')!.click();
  return body.querySelector('.nrl-rename-why')?.textContent ?? '';
}

function viaNamesFile(name: string): string {
  const res = renameClub(getState(), getState().clubId, name);
  return saves.applyNamesFile(saves.exportNames({ ...getState(), ...(res.ok ? res.patch : {}) })).text;
}

beforeEach(() => {
  storage = stubLocalStorage();
  __resetEntitlementService();
  __resetDemo();
  bus.clear();
  clearTickHooks();
  clearSeasonHooks();
  clearHeldWeek();
  stubDocument();
  vi.spyOn(saves, 'save').mockImplementation(() => {});
  vi.spyOn(portraits, 'portraitDataUrl').mockReturnValue('');
  vi.spyOn(portraits, 'encodeCanvas').mockReturnValue('');
  createNewGame('Old Mates', 7);
  initLeague(getState());
  setState({ week: 6 }); // past the old free weeks
  __setCommercial(true);
  offers = 0;
  initCommercial(1, () => { offers++; });
});

afterEach(() => {
  closeModal();
  closeScreen();
  setCareerNamespace(null);
  __setCommercial(null);
  __resetEntitlementService();
  __resetDemo();
  bus.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each([['Kit & colours', viaKit], ['a names file', viaNamesFile]] as const)('renaming the club through %s', (_how, rename) => {
  it('keeps the full game for a career that was here first: renamed twice, and on later visits', () => {
    recordFirstRun([{ slot: 1, status: 'ok', clubName: 'Old Mates' }]);
    expect(playsOn()).toBe(true);
    rename('Older Mates');
    expect(getState().clubName).toBe('Older Mates');
    expect(playsOn()).toBe(true);
    rename('Oldest Mates');
    expect(getState().clubName).toBe('Oldest Mates');
    expect(playsOn()).toBe(true);
    reload();
    expect(playsOn()).toBe(true);
    // An older export of the same career still counts, and the other slots gain nothing.
    expect(isGrandfathered(1, { clubName: 'Old Mates' })).toBe(true);
    expect(isGrandfathered(2, { clubName: 'Oldest Mates' })).toBe(false);
  });

  it('holds when the same career is open in two tabs', () => {
    recordFirstRun([{ slot: 1, status: 'ok', clubName: 'Old Mates' }]);
    // The other tab renames the club after this one has read the record.
    const theirs = record();
    theirs.slots.push({ slot: 1, clubName: 'Tab Two' });
    storage.map.set(FIRST_RUN_KEY, JSON.stringify(theirs));
    rename('Tab One');
    expect(playsOn()).toBe(true);
    for (const clubName of ['Tab One', 'Tab Two']) expect(isGrandfathered(1, { clubName })).toBe(true);
    // And this tab, still open at the title, then loads a save the other has just renamed.
    storage.map.set(FIRST_RUN_KEY, JSON.stringify({ ...record(), slots: [...record().slots, { slot: 1, clubName: 'Tab Three' }] }));
    setState({ clubName: 'Tab Three' });
    expect(playsOn()).toBe(true);
  });

  it('gives a new career nothing, even under the old name of another slot', () => {
    recordFirstRun([{ slot: 2, status: 'ok', clubName: 'First Mob' }]);
    const before = storage.map.get(FIRST_RUN_KEY);
    rename('First Mob');
    expect(getState().clubName).toBe('First Mob');
    expect(storage.map.get(FIRST_RUN_KEY)).toBe(before);
    expect(demoBlocked()).toBe(true);
  });

  it('known limit: a new career that skipped Grand Final Week passes in the same slot under a name the old one had', () => {
    recordFirstRun([{ slot: 1, status: 'ok', clubName: 'Old Mates' }]);
    rename('Older Mates');
    for (const [name, plays] of [['Old Mates', true], ['Older Mates', true], ['Bandits', false]] as const) {
      createNewGame(name, 8);
      initLeague(getState());
      setState({ week: 6 });
      expect(playsOn()).toBe(plays);
    }
  });

  it('leaves the name alone when the record can’t be written', () => {
    recordFirstRun([{ slot: 1, status: 'ok', clubName: 'Old Mates' }]);
    vi.mocked(storage.setItem).mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(rename('Older Mates')).toBe(RENAME_UNSAVED_TEXT);
    vi.mocked(storage.setItem).mockImplementation(() => {}); // or the write is quietly dropped
    expect(rename('Older Mates')).toBe(RENAME_UNSAVED_TEXT);
    expect(getState().clubName).toBe('Old Mates');
    reload();
    expect(playsOn()).toBe(true);
  });

  it('can’t lock the career when the record is written but the save after it isn’t', () => {
    recordFirstRun([{ slot: 1, status: 'ok', clubName: 'Old Mates' }]);
    rename('Older Mates'); // saves are stubbed out here: the slot still holds Old Mates
    setState({ clubName: 'Old Mates' });
    reload();
    expect(playsOn()).toBe(true);
  });

  it('writes nothing with the commercial flag off, or inside the finals trial', () => {
    recordFirstRun([{ slot: 1, status: 'ok', clubName: 'Old Mates' }]);
    const before = storage.map.get(FIRST_RUN_KEY);
    setCareerNamespace('nrl-sim-finals:');
    rename('Trial Name');
    setCareerNamespace(null);
    __setCommercial(false);
    rename('Free Name');
    expect(getState().clubName).toBe('Free Name');
    expect(storage.map.get(FIRST_RUN_KEY)).toBe(before);
  });
});

describe('a new player’s club, from Grand Final Week', () => {
  it.each(['Old Mates', 'Older Mates', 'Bandits'])('called %s in an existing career’s slot, gets the offer at Play Week 1, renamed or not', async (name) => {
    recordFirstRun([{ slot: 1, status: 'ok', clubName: 'Old Mates' }]);
    viaKit('Older Mates'); // the existing career had both names
    const before = storage.map.get(FIRST_RUN_KEY);
    loadState({ ...await localClub(), clubName: name });
    for (const rename of [() => '', viaKit, viaNamesFile]) {
      rename('Older Mates');
      expect(playsOn()).toBe(false);
      rename('Old Mates');
      expect(playsOn()).toBe(false);
    }
    expect(getState().week).toBe(1);
    expect(offers).toBe(6);
    expect(storage.map.get(FIRST_RUN_KEY)).toBe(before);
  });

  it('is not offered the game by the trial, or by the free building and signing', async () => {
    recordFirstRun([]);
    setCareerNamespace('nrl-sim-finals:');
    expect(playsOn()).toBe(true);
    setCareerNamespace(null);
    storage.map.set(saves.slotKey(1), JSON.stringify(await localClub()));
    reopen();
    expect(commitFirstChoice(firstChoices(getState()).builds[0]!)).toEqual({ ok: true });
    expect(commitFirstChoice(firstChoices(getState()).signings[0]!)).toEqual({ ok: true });
    expect(offers).toBe(0);
    expect(playsOn()).toBe(false);
    expect(offers).toBe(1);
  });
});
