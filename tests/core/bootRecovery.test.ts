import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { afterEach, expect, it, vi } from 'vitest';
import { __setStorage, __unlockSaves, getSlotSummaries, loadCareer, setActiveSlot } from '../../src/core/save';
import { installLocks } from '../helpers/writerLocks';
import { acquireSlotWriterSession, canWriteSlot, releaseSlotWriterSession } from '../../src/core/storage/writerSession';
import { leagueSlotState } from '../helpers/leagueSlot';
import { liveMatchKey, slotKey } from '../../src/core/storageKeys';

afterEach(() => { __setStorage(null); vi.restoreAllMocks(); });

it('the actual boot Continue loop returns to recovery when a selected save becomes rejected (#522)', async () => {
  installLocks();
  const bytes = new Map([[slotKey(1), JSON.stringify(await leagueSlotState('Continue'))], [liveMatchKey(1), 'parked match original']]);
  __setStorage({ getItem: k => bytes.get(k) ?? null, setItem: (k, v) => { bytes.set(k, v); }, removeItem: k => { bytes.delete(k); } });
  __unlockSaves(); setActiveSlot(1);
  expect(getSlotSummaries()[0].status).toBe('ok');
  const reachedRecovery = new Error('recovery shown');
  const remove = vi.fn();
  const showLeagueLoading = vi.fn(() => ({ remove }));
  const showTitleFlow = vi.fn().mockImplementationOnce(async () => {
    // Another tab/storage change after the title offered Continue.
    bytes.set(slotKey(1), '{rejected after Continue');
    expect(await acquireSlotWriterSession(1, null)).toBe('acquired');
    return { mode: 'continue' };
  }).mockImplementationOnce(async () => {
    expect(canWriteSlot(1, null)).toBe(false);
    expect(remove).toHaveBeenCalledOnce();
    throw reachedRecovery;
  });
  const startErrorReporting = vi.fn(); const defaults = vi.fn(); const clearLiveMatch = vi.fn(); const loadState = vi.fn(); const preparePack = vi.fn();
  const warmInitialGroundsArt = vi.fn(() => vi.fn());
  // Execute the real boot section in isolation: importing main itself would boot
  // Phaser and register every system. No copy of the guard under test lives here.
  const main = readFileSync(new URL('../../src/main.ts', import.meta.url), 'utf8');
  const section = main.slice(main.indexOf('  const firstTitle = playtest'), main.indexOf('  if (getState().league.clubs.length === 0)'));
  const js = ts.transpileModule(section, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext } }).outputText;
  const dependencies = { showTitleFlow, showLeagueLoading, nextFrame: vi.fn(), document: { hidden: false },
    warmInitialGroundsArt, startErrorReporting, loadCareer, createNewGame: defaults,
    clearLiveMatch, loadState, preparePack, releaseSlotWriterSession };
  const run = new Function(...Object.keys(dependencies), `return (async () => { const playtest = null; const uiRoot = {}; ${js} })();`);
  await expect(run(...Object.values(dependencies))).rejects.toBe(reachedRecovery);
  expect(showTitleFlow).toHaveBeenCalledTimes(2);
  expect(showLeagueLoading).toHaveBeenCalledWith(expect.anything(), 'continue');
  expect(defaults).not.toHaveBeenCalled(); expect(loadState).not.toHaveBeenCalled(); expect(clearLiveMatch).not.toHaveBeenCalled(); expect(preparePack).not.toHaveBeenCalled();
  expect(bytes.get(slotKey(1))).toBe('{rejected after Continue');
  expect(bytes.get(liveMatchKey(1))).toBe('parked match original');
  expect(getSlotSummaries()[0].status).toBe('corrupt');
});
