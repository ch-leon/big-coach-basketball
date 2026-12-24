// The club loop's saved balances (#963): new careers, the v53 migration, the save
// boundary, and the payout as League slots settle (#965; clubLoopPayout.test.ts has every case).
import { beforeEach, describe, expect, it } from 'vitest';
import { exportSave, importSave, installImportedSave, loadSlot, writeSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { createNewGame, getState, openClubLoop, setState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { addFacility } from '../../src/data/club';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';
import { leagueSlotState } from '../helpers/leagueSlot';
import { supporterSnags } from '../../src/systems/clubLoop';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe('a new career', () => {
  it('starts with nothing banked and its opening slot marked as paid', () => {
    expect(createNewGame('Loop FC', 7).clubLoop).toMatchObject({ electrolytes: 0, smarts: 0, snags: 0, lastPaidSlot: { season: 1, elapsedIntervals: 0 } });
  });

  it('starts a League career the same way', async () => {
    const s = await leagueSlotState();
    expect(s.competitions!.calendar!.elapsedIntervals).toBe(0);
    expect(s.clubLoop).toEqual(openClubLoop(1));
  });
});

describe('save validation', () => {
  const fresh = (): GameState => clone(createNewGame('Valid', 11));

  it.each([
    ['a negative balance', { electrolytes: -1 }],
    ['a fractional balance', { smarts: 1.5 }],
    ['a missing balance', { snags: undefined }],
    ['a text balance', { snags: '4' }],
    ['an unknown key', { cash: 0 }],
    ['no paid-slot marker', { lastPaidSlot: undefined }],
    ['a marker in a later season', { lastPaidSlot: { season: 2, elapsedIntervals: 0 } }],
    ['a marker before season 1', { lastPaidSlot: { season: 0, elapsedIntervals: 0 } }],
    ['a negative slot', { lastPaidSlot: { season: 1, elapsedIntervals: -1 } }],
    ['a marker with an extra key', { lastPaidSlot: { season: 1, elapsedIntervals: 0, week: 1 } }],
  ])('refuses %s', (_name, patch) => {
    const s = fresh();
    const clubLoop = JSON.parse(JSON.stringify({ ...s.clubLoop, ...patch }));
    expect(validateInput({ ...s, clubLoop } as never)).toBe('Invalid save data: club loop.');
  });
});

describe('the balances and marker survive the save boundary', () => {
  const banked = { ...openClubLoop(1), electrolytes: 37, smarts: 12, snags: 5 };

  it('through save and reload', async () => {
    const s = { ...(await leagueSlotState()), clubLoop: banked };
    expect(writeSlot(1, s)).toBe(true);
    const loaded = loadSlot(1);
    if (loaded.status !== 'ok') throw Error(JSON.stringify(loaded));
    expect(loaded.state.clubLoop).toEqual(banked);
    expect(loaded.state).toEqual(s);
  });

  it('through export and import', async () => {
    const s = { ...(await leagueSlotState()), clubLoop: banked };
    const text = exportSave(s);
    const imported = importSave(text);
    if (!imported.ok) throw Error(imported.message);
    expect(imported.state.clubLoop).toEqual(banked);
    const installed = installImportedSave(text, 2);
    if (!installed.ok) throw Error(installed.message);
    expect(installed.state.clubLoop).toEqual(banked);
    const reloaded = loadSlot(2);
    if (reloaded.status !== 'ok') throw Error(JSON.stringify(reloaded));
    expect(reloaded.state.clubLoop).toEqual(banked);
  });
});

// #963 asserted Stage 1 paid nothing while slots settled. #965 switches the payout on:
// each settled slot pays one week, and the balance saves with its marker.
it('pays each settled League slot once, saved with its marker (#965)', async () => {
  await leagueCareer(43);
  expect(addFacility('trainingPaddock', 0, 0, 3)).not.toBeNull();
  expect(addFacility('videoRoom', 3, 0, 2)).not.toBeNull();
  setState({ clubLoop: { ...getState().clubLoop, electrolytes: 9 } });
  let snags = 0;
  // No Snags buildings: the supporters' 1 for every 400, at the count each slot settled at (#986).
  for (let i = 0; i < 4; i++) { playSlot(); snags += supporterSnags(getState().reputation); }
  const paid = { ...openClubLoop(1), electrolytes: 9 + 4 * 6, smarts: 4 * 5, snags, lastPaidSlot: { season: 1, elapsedIntervals: 4 } };
  expect(getState().clubLoop).toEqual(paid);
  // The settled slots were autosaved with the balances and the marker together.
  expect(JSON.parse(bytes.get(slotKey(1))!).clubLoop).toEqual(paid);
});
