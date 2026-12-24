import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __setStorage, __unlockSaves, importIntoSlot, loadCareer, lockSaves, save, saveIfChanged, saveSettledLeagueMatch } from '../../src/core/save';
import { getState, loadState, setState } from '../../src/core/state';
import { liveMatchKey, slotKey } from '../../src/core/storageKeys';
import { acquireSlotWriterSession, releaseSlotWriterSession } from '../../src/core/storage/writerSession';
import { advanceWeek, clearHeldWeek, clearTickHooks, failedIntervalProblem, registerTickHook, weekHeld } from '../../src/core/time';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { _resetAudioForTest, initAudioUi } from '../../src/fx/audio';
import { closeModal, dialogOpen } from '../../src/ui/dom';
import { createNav } from '../../src/ui/nav';
import { registerSaveAndQuit } from '../../src/ui/saveAndQuit';
import { leagueSlotState } from '../helpers/leagueSlot';
import { installLocks } from '../helpers/writerLocks';
import { stubDocument, type StubNode } from './stubDom';

const key = slotKey(1);
const matchKey = liveMatchKey(1);

describe('Save & quit from the game menu', () => {
  let bytes: Map<string, string>;
  let refuseWrite: boolean;
  let ignoreWrite: boolean;
  let competingWrite: string | undefined;
  let careerWrites: number;
  let nav: ReturnType<typeof createNav>;
  let reload: ReturnType<typeof vi.fn<() => void>>;
  const find = (selector: string): StubNode | null => (document.body as unknown as StubNode).querySelector(selector);
  const quit = (): void => {
    find('[data-nav-gear]')!.click();
    find('[data-screen="quit"]')!.click();
  };
  const retry = (): void => find('[data-confirm="yes"]')!.click();

  function enterLeague(): void {
    const opening = getState();
    const leagueId = opening.competitions!.world!.profile.startingDivisionId;
    const preview = previewLeagueEntry(opening, leagueId);
    if (!preview.ok) throw new Error(preview.message);
    const entry = acceptLeagueEntry(opening, { leagueId, previewKey: preview.preview.previewKey });
    if (!entry.ok) throw new Error(entry.message);
    loadState(entry.state);
    save(getState());
  }

  function failWeek(): void {
    enterLeague();
    registerTickHook('test-fail', 0, () => {
      setState({ money: 999 });
      throw new Error('interval failed');
    }, { trials: true });
    advanceWeek();
    expect(failedIntervalProblem()).toBeTruthy();
    expect(weekHeld()).toBe(false);
  }

  beforeEach(async () => {
    stubDocument();
    bytes = new Map();
    refuseWrite = false;
    ignoreWrite = false;
    competingWrite = undefined;
    careerWrites = 0;
    __setStorage({
      getItem: k => bytes.get(k) ?? null,
      setItem: (k, value) => {
        if (k === key) {
          careerWrites++;
          if (refuseWrite) throw new Error('quota');
          if (ignoreWrite) return;
          if (competingWrite !== undefined) value = competingWrite;
        }
        bytes.set(k, value);
      },
      removeItem: k => void bytes.delete(k),
    });
    loadState(await leagueSlotState());
    save(getState());
    reload = vi.fn<() => void>();
    nav = createNav();
    registerSaveAndQuit(nav, reload);
  });

  afterEach(() => {
    closeModal();
    nav?.destroy();
    _resetAudioForTest();
    clearHeldWeek();
    clearTickHooks();
    __unlockSaves();
    __setStorage(null);
    vi.unstubAllGlobals();
  });

  it.each(['refused', 'ignored'])('keeps a changed setting in the open club when the save is %s and persists it on retry', failure => {
    const initial = bytes.get(key);
    refuseWrite = failure === 'refused';
    ignoreWrite = failure === 'ignored';
    nav.registerScreen('settings', 'Settings', initAudioUi(), { gear: true });
    find('[data-nav-gear]')!.click();
    find('[data-screen="settings"]')!.click();
    const summary = find('[aria-label="Week start"]') ?? find('[aria-label="Weekly summary"]')!;
    summary.checked = false;
    const writesBeforeChange = careerWrites;
    summary.change();
    expect(careerWrites).toBe(writesBeforeChange + 1);
    closeModal();

    quit();

    expect(reload).not.toHaveBeenCalled();
    expect(getState().settings.weekSummary).toBe(false);
    expect(bytes.get(key)).toBe(initial);
    expect(find('[role="alertdialog"]')?.getAttribute('aria-label')).toBe('Couldn’t save & quit');
    expect(find('[data-confirm="yes"]')?.textContent).toBe('Retry save & quit');

    refuseWrite = false;
    ignoreWrite = false;
    retry();

    expect(dialogOpen()).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
    expect(loadCareer()).toMatchObject({ status: 'ok', state: { settings: { weekSummary: false } } });
  });

  it('retries a silently dropped direct save after storage recovers', () => {
    const checkpoint = bytes.get(key);
    setState({ settings: { ...getState().settings, weekSummary: true } });
    ignoreWrite = true;
    const saved = saveIfChanged(getState());
    expect(bytes.get(key)).toBe(checkpoint);

    quit();
    expect(reload).not.toHaveBeenCalled();

    ignoreWrite = false;
    retry();

    expect(reload).toHaveBeenCalledOnce();
    expect(loadCareer()).toMatchObject({ status: 'ok', state: { settings: { weekSummary: true } } });
    expect(saved).toBe(false);
  });

  it('does not overwrite a competing career that lands during a direct save', () => {
    const competing = JSON.stringify({ ...getState(), clubName: 'Newer FC' });
    competingWrite = competing;
    setState({ money: 111 });
    const saved = saveIfChanged(getState());
    competingWrite = undefined;

    quit();

    expect(saved).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(bytes.get(key)).toBe(competing);
  });

  it('writes a changed career before quitting and preserves its parked match', () => {
    bytes.set(matchKey, 'parked match');
    setState({ settings: { ...getState().settings, weekSummary: true } });
    reload.mockImplementation(() => {
      expect(JSON.parse(bytes.get(key)!).settings.weekSummary).toBe(true);
      expect(bytes.get(matchKey)).toBe('parked match');
    });

    quit();

    expect(reload).toHaveBeenCalledOnce();
    expect(dialogOpen()).toBe(false);
  });

  it('quits without a write when the career is unchanged', () => {
    const writesAtStart = careerWrites;
    refuseWrite = true;

    quit();

    expect(reload).toHaveBeenCalledOnce();
    expect(careerWrites).toBe(writesAtStart);
    expect(dialogOpen()).toBe(false);
  });

  it('keeps playing after dismissing a failed quit', () => {
    setState({ money: 101 });
    refuseWrite = true;
    quit();

    const keepPlaying = find('[data-confirm="no"]');
    expect(keepPlaying?.textContent).toBe('Keep playing');
    keepPlaying!.click();

    expect(dialogOpen()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(getState().money).toBe(101);
  });

  it('keeps the saved checkpoint and parked match while a week is held', () => {
    enterLeague();
    const checkpoint = bytes.get(key);
    bytes.set(matchKey, 'parked match');
    const writesAtStart = careerWrites;
    registerTickHook('test-hold', 0, ctx => {
      setState({ money: 999 });
      ctx.hold?.();
    }, { trials: true });
    advanceWeek();
    expect(weekHeld()).toBe(true);

    quit();

    expect(reload).not.toHaveBeenCalled();
    expect(careerWrites).toBe(writesAtStart);
    expect(bytes.get(key)).toBe(checkpoint);
    expect(bytes.get(matchKey)).toBe('parked match');
  });

  it('reopens the saved checkpoint only after the player confirms a quarantined week', () => {
    failWeek();
    const checkpoint = bytes.get(key);
    bytes.set(matchKey, 'parked match');
    const writesAtStart = careerWrites;

    quit();

    expect(reload).not.toHaveBeenCalled();
    expect(find('[data-confirm="yes"]')?.textContent).toBe('Reopen saved career');
    expect(find('.nrl-confirm-line')?.textContent).toMatch(/unsaved changes/i);
    find('[data-confirm="no"]')!.click();
    expect(dialogOpen()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(getState().money).toBe(999);

    quit();
    find('[data-confirm="yes"]')!.click();

    expect(reload).toHaveBeenCalledOnce();
    expect(careerWrites).toBe(writesAtStart);
    expect(bytes.get(key)).toBe(checkpoint);
    expect(bytes.get(matchKey)).toBe('parked match');
  });

  it.each(['locks', 'changes in storage'])('refuses a quarantined-week reopen if the career %s before confirmation', change => {
    failWeek();
    quit();
    expect(find('[data-confirm="yes"]')?.textContent).toBe('Reopen saved career');
    if (change === 'locks') lockSaves();
    else bytes.set(key, JSON.stringify({ ...getState(), clubName: 'Newer FC' }));
    const checkpoint = bytes.get(key);

    find('[data-confirm="yes"]')!.click();

    expect(reload).not.toHaveBeenCalled();
    expect(getState().money).toBe(999);
    expect(bytes.get(key)).toBe(checkpoint);
  });

  it('retries a pending settlement before retiring its parked match or quitting', () => {
    const checkpoint = bytes.get(key);
    bytes.set(matchKey, 'parked match');
    const source = getState();
    setState({ money: 111 });
    const settled = getState();
    const retire = vi.fn(() => {
      expect(JSON.parse(bytes.get(key)!).money).toBe(111);
      bytes.delete(matchKey);
      setState({ settings: { ...getState().settings, weekSummary: true } });
    });
    refuseWrite = true;
    expect(saveSettledLeagueMatch(settled, { source, slot: 1, namespace: null }, retire)).toBe(false);

    quit();

    expect(reload).not.toHaveBeenCalled();
    expect(retire).not.toHaveBeenCalled();
    expect(bytes.get(key)).toBe(checkpoint);
    expect(bytes.get(matchKey)).toBe('parked match');

    refuseWrite = false;
    retry();

    expect(retire).toHaveBeenCalledOnce();
    expect(bytes.has(matchKey)).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
    expect(loadCareer()).toMatchObject({ status: 'ok', state: { money: 111, settings: { weekSummary: true } } });
  });

  it('keeps a later edit open when only the match settlement can be saved', () => {
    bytes.set(matchKey, 'parked match');
    const source = getState();
    setState({ money: 111 });
    const settled = getState();
    refuseWrite = true;
    const retire = vi.fn(() => {
      bytes.delete(matchKey);
      refuseWrite = true;
    });
    expect(saveSettledLeagueMatch(settled, { source, slot: 1, namespace: null }, retire)).toBe(false);
    setState({ money: 222 });

    refuseWrite = false;
    quit();

    expect(reload).not.toHaveBeenCalled();
    expect(retire).toHaveBeenCalledOnce();
    expect(bytes.has(matchKey)).toBe(false);
    expect(getState().money).toBe(222);
    expect(JSON.parse(bytes.get(key)!).money).toBe(111);

    refuseWrite = false;
    retry();
    expect(reload).toHaveBeenCalledOnce();
    expect(retire).toHaveBeenCalledOnce();
    expect(JSON.parse(bytes.get(key)!).money).toBe(222);
  });

  it('keeps a competing career and its parked match intact', () => {
    const competing = JSON.stringify({ ...getState(), clubName: 'Newer FC' });
    bytes.set(key, competing);
    bytes.set(matchKey, 'newer parked match');
    setState({ money: 111 });

    quit();

    expect(reload).not.toHaveBeenCalled();
    expect(bytes.get(key)).toBe(competing);
    expect(bytes.get(matchKey)).toBe('newer parked match');
  });

  it('checks the writer lease even when no new write would be needed', async () => {
    installLocks();
    expect(await acquireSlotWriterSession(1, null)).toBe('acquired');
    releaseSlotWriterSession();

    quit();

    expect(reload).not.toHaveBeenCalled();
    expect(dialogOpen()).toBe(true);
  });

  it('blocks the outgoing career and allows saving and quitting after opening the imported career', () => {
    const replacement = JSON.stringify({ ...getState(), clubName: 'Imported FC' });
    expect(importIntoSlot(replacement, 1)?.clubName).toBe('Imported FC');
    setState({ money: 111 });

    quit();

    expect(reload).not.toHaveBeenCalled();
    expect(getState().clubName).toBe('League FC');
    expect(JSON.parse(bytes.get(key)!).clubName).toBe('Imported FC');

    closeModal();
    const imported = loadCareer();
    expect(imported.status).toBe('ok');
    if (imported.status !== 'ok') throw new Error('Imported career could not be opened');
    loadState(imported.state);
    setState({ money: 222 });
    quit();

    expect(reload).toHaveBeenCalledOnce();
    expect(loadCareer()).toMatchObject({ status: 'ok', state: { clubName: 'Imported FC', money: 222 } });
  });

  it('keeps the club open while career saves are locked', () => {
    const writesAtStart = careerWrites;
    setState({ money: 111 });
    lockSaves();

    quit();

    expect(reload).not.toHaveBeenCalled();
    expect(careerWrites).toBe(writesAtStart);
  });
});
