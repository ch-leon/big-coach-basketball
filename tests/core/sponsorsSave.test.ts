// Stage 3b's saved sponsors (#1017, docs/specs/club-loop-stage-3b-sponsors.md, Save
// section): new careers, the v58 migration, and every shape the save boundary refuses
// on load and on import. No rule reads them yet.
import { beforeEach, describe, expect, it } from 'vitest';
import { exportSave, importSave, installImportedSave, loadSlot, writeSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { createNewGame, getState, openClubLoop, openSponsors, setState, type GameState, type SponsorsState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';
import { leagueSlotState } from '../helpers/leagueSlot';
import { captureCampPreview, confirmCamp } from '../../src/systems/campWeek';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
type Loose = Record<string, unknown>;



const empty = { signed: [], renewed: {}, steps: {}, quests: { winDerby: 0, outreachDays: 0, physioCentre: 0 }, lunched: [] };

describe('a new career', () => {
  it('starts with nothing signed, no bar started and every quest at 0', () => {
    expect(openSponsors()).toEqual(empty);
    expect('lastSitDown' in openSponsors()).toBe(false);
    expect(createNewGame('Loop FC', 7).clubLoop.sponsors).toEqual(empty);
    expect(openClubLoop(3).sponsors).toEqual(empty);
  });

  it('gives each career its own sponsors', () => {
    const a = openSponsors();
    a.signed.push('dazzasUtes');
    a.quests.winDerby = 1;
    expect(openSponsors()).toEqual(empty);
  });

  it('starts a League career the same way', async () => {
    const s = await leagueSlotState();
    expect(s.clubLoop.sponsors).toEqual(empty);
  });
});

/** A League career three slots in. */
async function career(): Promise<GameState> {
  await leagueCareer();
  for (let i = 0; i < 3; i++) playSlot();
  return clone(getState());
}

function withSponsors(s: GameState, patch: Partial<SponsorsState> | Loose): Loose {
  return { ...clone(s), clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, ...patch } } };
}

describe('save validation', () => {
  it('accepts the empty record and a full one', async () => {
    const s = await career();
    expect(validateInput(clone(s) as unknown as Loose)).toBeNull();
    const full = withSponsors(s, {
      signed: ['dazzasUtes', 'wanderingDimSim', 'noLookPizza', 'shedsFm', 'crackinBacks', 'dunksAndDuds'],
      steps: { boltsAndAll: 4, bigRegs: 5 },
      lastSitDown: { season: 1, elapsedIntervals: 3 },
      quests: { winDerby: 1, outreachDays: 3, physioCentre: 1 },
      lunched: ['bigRegs', 'crackinBacks'],
    });
    expect(validateInput(full)).toBeNull();
  });

  it('accepts more signed sponsors than sign spaces, because a board can be removed', async () => {
    const s = await career();
    const all = ['dazzasUtes', 'wanderingDimSim', 'noLookPizza', 'shedsFm', 'crackinBacks', 'dunksAndDuds', 'boltsAndAll', 'bigRegs'];
    expect(validateInput(withSponsors(s, { signed: all }))).toBeNull();
    expect(validateInput({ ...withSponsors(s, { signed: all }), facilities: [] })).toBeNull();
  });

  it('accepts a sit-down in this slot or an earlier one', async () => {
    const s = await career();
    const now = s.competitions!.calendar!.elapsedIntervals;
    for (const elapsedIntervals of [0, now - 1, now])
      expect(validateInput(withSponsors(s, { lastSitDown: { season: 1, elapsedIntervals } }))).toBeNull();
  });

  type Case = [string, (s: GameState) => Loose, string];
  const cases: Case[] = [
    ['an unknown sponsor id signed', s => withSponsors(s, { signed: ['bigDazzas'] }), 'sponsors signed'],
    ['a repeated signed id', s => withSponsors(s, { signed: ['dazzasUtes', 'dazzasUtes'] }), 'sponsors signed'],
    ['signed that is not a list', s => withSponsors(s, { signed: 'dazzasUtes' }), 'sponsors signed'],
    ['an unknown sponsor id part-courted', s => withSponsors(s, { steps: { bigDazzas: 1 } }), 'sponsor steps'],
    ['a sponsor both signed and part-courted', s => withSponsors(s, { signed: ['bigRegs'], steps: { bigRegs: 2 } }), 'sponsor steps'],
    ['a step count of 0', s => withSponsors(s, { steps: { bigRegs: 0 } }), 'sponsor steps'],
    ['a fractional step count', s => withSponsors(s, { steps: { bigRegs: 1.5 } }), 'sponsor steps'],
    ['a negative step count', s => withSponsors(s, { steps: { bigRegs: -1 } }), 'sponsor steps'],
    ['a step count at the sponsor\'s total', s => withSponsors(s, { steps: { dazzasUtes: 2 } }), 'sponsor steps'],
    ['a step count past the sponsor\'s total', s => withSponsors(s, { steps: { bigRegs: 9 } }), 'sponsor steps'],
    ['an unknown quest id', s => withSponsors(s, { quests: { winDerby: 0, outreachDays: 0, physioCentre: 0, longLunch: 0 } }), 'sponsor quests'],
    ['a missing quest', s => withSponsors(s, { quests: { winDerby: 0, outreachDays: 0 } }), 'sponsor quests'],
    ['a negative quest count', s => withSponsors(s, { quests: { winDerby: -1, outreachDays: 0, physioCentre: 0 } }), 'sponsor quests'],
    ['a fractional quest count', s => withSponsors(s, { quests: { winDerby: 0, outreachDays: 0.5, physioCentre: 0 } }), 'sponsor quests'],
    // The saved winDerby counter tracks up to three league wins (#1148).
    ['a derby count past three', s => withSponsors(s, { quests: { winDerby: 4, outreachDays: 0, physioCentre: 0 } }), 'sponsor quests'],
    ['a quest count past its target', s => withSponsors(s, { quests: { winDerby: 0, outreachDays: 0, physioCentre: 2 } }), 'sponsor quests'],
    ['an outreach count past three', s => withSponsors(s, { quests: { winDerby: 0, outreachDays: 4, physioCentre: 0 } }), 'sponsor quests'],
    ['a repeated lunched id', s => withSponsors(s, { lunched: ['bigRegs', 'bigRegs'] }), 'sponsor lunches'],
    ['a lunched id that is not a lunch sponsor', s => withSponsors(s, { lunched: ['dazzasUtes'] }), 'sponsor lunches'],
    ['an unknown lunched id', s => withSponsors(s, { lunched: ['nobody'] }), 'sponsor lunches'],
    ['a sit-down later than the career\'s calendar', s => withSponsors(s, { lastSitDown: { season: 1, elapsedIntervals: 9 } }), 'sponsor sit-down'],
    ['a sit-down from a later season', s => withSponsors(s, { lastSitDown: { season: 2, elapsedIntervals: 0 } }), 'sponsor sit-down'],
    ['a fractional sit-down count', s => withSponsors(s, { lastSitDown: { season: 1, elapsedIntervals: 1.5 } }), 'sponsor sit-down'],
    ['a sit-down that is a bare number', s => withSponsors(s, { lastSitDown: 2 }), 'sponsor sit-down'],
    ['an unknown key on sponsors', s => withSponsors(s, { renewals: [] }), 'sponsors'],
    ['sponsors with a part missing', s => {
      const { lunched: _l, ...rest } = s.clubLoop.sponsors;
      return { ...clone(s), clubLoop: { ...s.clubLoop, sponsors: rest } };
    }, 'sponsors'],
    ['sponsors that is not a record', s => ({ ...clone(s), clubLoop: { ...s.clubLoop, sponsors: [] } }), 'sponsors'],
  ];

  it.each(cases)('refuses %s', async (_name, make, label) => {
    const s = await career();
    expect(validateInput(make(s))).toBe(`Invalid save data: ${label}.`);
  });

  it('refuses each bad shape on load and on import, and leaves the career in the slot untouched', async () => {
    const s = await career();
    expect(writeSlot(1, s)).toBe(true);
    const kept = bytes.get(slotKey(1))!;
    for (const [name, make] of cases) {
      const text = JSON.stringify(make(s));
      expect(importSave(text).ok, name).toBe(false);
      expect(installImportedSave(text, 1).ok, name).toBe(false);
      expect(bytes.get(slotKey(1)), name).toBe(kept);
      bytes.set(slotKey(2), text);
      expect(loadSlot(2).status, name).toBe('corrupt');
      expect(bytes.get(slotKey(2)), name).toBe(text);
    }
    const loaded = loadSlot(1);
    if (loaded.status !== 'ok') throw Error(JSON.stringify(loaded));
    expect(loaded.state).toEqual(s);
  });
});

describe('the record survives the save boundary', () => {
  it('through save, reload, export and import', async () => {
    const s = await career();
    const full = withSponsors(s, {
      signed: ['dazzasUtes', 'wanderingDimSim'],
      steps: { crackinBacks: 2, bigRegs: 5 },
      lastSitDown: { season: 1, elapsedIntervals: 3 },
      quests: { winDerby: 1, outreachDays: 2, physioCentre: 0 },
      lunched: ['bigRegs'],
    }) as unknown as GameState;
    expect(writeSlot(1, full)).toBe(true);
    const loaded = loadSlot(1);
    if (loaded.status !== 'ok') throw Error(JSON.stringify(loaded));
    expect(loaded.state).toEqual(full);
    const text = exportSave(loaded.state);
    const imported = importSave(text);
    if (!imported.ok) throw Error(imported.message);
    expect(imported.state.clubLoop).toEqual(full.clubLoop);
    const installed = installImportedSave(text, 2);
    if (!installed.ok) throw Error(installed.message);
    const reloaded = loadSlot(2);
    if (reloaded.status !== 'ok') throw Error(JSON.stringify(reloaded));
    expect(reloaded.state.clubLoop).toEqual(full.clubLoop);
  });

  it('keeps a career with no sit-down yet free of the key', async () => {
    const s = await career();
    expect(writeSlot(1, s)).toBe(true);
    const loaded = loadSlot(1);
    if (loaded.status !== 'ok') throw Error(JSON.stringify(loaded));
    expect('lastSitDown' in loaded.state.clubLoop.sponsors).toBe(false);
  });
});

describe('v65 economy save boundary', () => {
  async function purchasedCamp(): Promise<GameState> {
    await career();
    const s = getState();
    setState({ clubLoop: { ...s.clubLoop, electrolytes: 360, snags: 100,
      sponsors: { ...s.clubLoop.sponsors, signed: ['dazzasUtes'], renewed: {} } } });
    const preview = captureCampPreview();
    if (!preview.ok) throw Error(preview.message);
    expect(confirmCamp(preview.preview)).toEqual({ ok: true });
    return getState();
  }

  it('round trips a v65 paid camp and lapsed sponsor without resetting or renewing either', async () => {
    const s = await purchasedCamp();
    const text = exportSave(s);
    const imported = importSave(text);
    if (!imported.ok) throw Error(imported.message);
    expect(imported.state).toEqual(s);
    const installed = installImportedSave(text, 2);
    if (!installed.ok) throw Error(installed.message);
    expect(installed.state).toEqual(s);
    expect(loadSlot(2)).toMatchObject({ status: 'ok', state: s });
  });
});
