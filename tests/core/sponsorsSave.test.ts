// Stage 3b's saved sponsors (#1017, docs/specs/club-loop-stage-3b-sponsors.md, Save
// section): new careers, the v58 migration, and every shape the save boundary refuses
// on load and on import. No rule reads them yet.
import { beforeEach, describe, expect, it } from 'vitest';
import { exportSave, importSave, installImportedSave, loadSlot, migrateState, MIGRATIONS, writeSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { GEAR_SAVE_VERSION, MISSIONS_SAVE_VERSION, SPONSORS_SAVE_VERSION } from '../../src/core/saveVersions';
import { createNewGame, getState, openClubLoop, openSponsors, SAVE_VERSION, setState, type GameState, type SponsorsState, openMiniMissions } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { withStage3aClubLoop, withStage4ClubLoop } from '../helpers/clubLoop';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';
import { leagueSlotState } from '../helpers/leagueSlot';
import { captureCampPreview, confirmCamp } from '../../src/systems/campWeek';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
type Loose = Record<string, unknown>;

/** A career written as v57: the club loop as Stage 4's kit bag left it. */
const asV57 = (s: GameState): Loose => ({ ...clone(withStage4ClubLoop(s)), version: GEAR_SAVE_VERSION });

/** A career written as v56: the club loop as Stage 3a left it. */
const asV56 = (s: GameState): Loose => ({ ...clone(withStage3aClubLoop(s)), version: MISSIONS_SAVE_VERSION });

const empty = { signed: [], renewed: {}, steps: {}, quests: { winDerby: 0, outreachDays: 0, physioCentre: 0 }, lunched: [] };

describe('a new career', () => {
  it('starts with nothing signed, no bar started and every quest at 0', () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(SPONSORS_SAVE_VERSION);
    expect(GEAR_SAVE_VERSION).toBeLessThan(SPONSORS_SAVE_VERSION);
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

describe('v58 migration', () => {
  it('follows v57', () => {
    expect(MIGRATIONS.find(m => m.to === SPONSORS_SAVE_VERSION)?.from).toBe(GEAR_SAVE_VERSION);
  });

  it('gives a v57 League career empty sponsors and changes nothing else', async () => {
    await leagueCareer();
    for (let i = 0; i < 3; i++) playSlot();
    const s = getState();
    const old = asV57(s);
    const original = JSON.stringify(old);
    const result = migrateState(old);
    if (!result.ok) throw Error(result.message);
    expect(result.state).toEqual(s);
    expect(result.state.clubLoop.sponsors).toEqual(empty);
    expect(JSON.stringify(old)).toBe(original);
  });

  it('gives a v56 League career an empty kit bag and empty sponsors on the way through', async () => {
    await leagueCareer();
    for (let i = 0; i < 3; i++) playSlot();
    const s = getState();
    const result = migrateState(asV56(s));
    if (!result.ok) throw Error(result.message);
    expect(result.state).toEqual(s);
    expect(result.state.clubLoop.sponsors).toEqual(empty);
  });

  it('migrates a v50 save through every step to the same empty sponsors', () => {
    const { clubLoop: _loop, miniMissions: _track, ...old } = { ...clone(createNewGame('Old', 9)), version: 50, season: 4 };
    const result = migrateState(old);
    if (!result.ok) throw Error(result.message);
    expect(result.state.clubLoop).toEqual(openClubLoop(4, 0));
    expect(result.state.clubLoop.sponsors).toEqual(empty);
  });

  it('plays on from a migrated save exactly as from the career it came from', async () => {
    await leagueCareer(44);
    for (let i = 0; i < 2; i++) playSlot();
    // A save from before mini missions starts its draw count fresh (#1360 can count a draw by now).
    const s = clone({ ...getState(), miniMissions: openMiniMissions(getState().season) });
    const migrated = migrateState(asV57(s));
    if (!migrated.ok) throw Error(migrated.message);
    expect(migrated.state).toEqual(s);
    const play = (from: GameState): GameState => {
      setState(clone(from));
      for (let i = 0; i < 4; i++) playSlot();
      return clone(getState());
    };
    const fromOriginal = play(s);
    const fromMigrated = play(migrated.state);
    expect(fromMigrated).toEqual(fromOriginal);
    // No sponsor signs and no bar starts during play. Quests are counted from #1018: this
    // club has no map location, so its league wins count toward the pizza quest's three.
    const { winDerby, ...otherQuests } = fromMigrated.clubLoop.sponsors.quests;
    expect({ ...fromMigrated.clubLoop.sponsors, quests: { ...otherQuests, winDerby: 0 } }).toEqual(empty);
    expect(winDerby).toBeLessThanOrEqual(3);
    expect(fromMigrated.rngSeed).toBe(fromOriginal.rngSeed);
  });

  it('refuses sponsors in a save that claims an older format', () => {
    const s = clone(createNewGame('Forged', 9));
    const forged = { ...asV57(s), clubLoop: s.clubLoop };
    for (const version of [GEAR_SAVE_VERSION, MISSIONS_SAVE_VERSION, 55, 53]) {
      expect(migrateState({ ...forged, version })).toMatchObject({ ok: false, reason: 'corrupt' });
    }
    expect(migrateState({ ...forged, version: GEAR_SAVE_VERSION }))
      .toMatchObject({ message: expect.stringMatching(/named sponsors from a later format/) });
    expect(validateInput({ ...forged, version: GEAR_SAVE_VERSION }, GEAR_SAVE_VERSION)).toBe('Invalid save data: club loop.');
    // A v56 save with sponsors and no kit bag is refused for the sponsors themselves.
    const v56 = { ...asV56(s), clubLoop: { ...(asV56(s).clubLoop as Loose), sponsors: openSponsors() } };
    expect(migrateState(v56)).toMatchObject({ ok: false, reason: 'corrupt', message: expect.stringMatching(/named sponsors from a later format/) });
    expect(validateInput(v56, MISSIONS_SAVE_VERSION)).toBe('Invalid save data: club loop.');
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
    expect(validateInput(clone(s) as unknown as Loose, SAVE_VERSION)).toBeNull();
    const full = withSponsors(s, {
      signed: ['dazzasUtes', 'wanderingDimSim', 'dummyHalfPizza', 'shedsFm', 'crackinBacks', 'studsAndDuds'],
      steps: { boltsAndAll: 4, bigRegs: 5 },
      lastSitDown: { season: 1, elapsedIntervals: 3 },
      quests: { winDerby: 1, outreachDays: 3, physioCentre: 1 },
      lunched: ['bigRegs', 'crackinBacks'],
    });
    expect(validateInput(full, SAVE_VERSION)).toBeNull();
  });

  it('accepts more signed sponsors than sign spaces, because a board can be removed', async () => {
    const s = await career();
    const all = ['dazzasUtes', 'wanderingDimSim', 'dummyHalfPizza', 'shedsFm', 'crackinBacks', 'studsAndDuds', 'boltsAndAll', 'bigRegs'];
    expect(validateInput(withSponsors(s, { signed: all }), SAVE_VERSION)).toBeNull();
    expect(validateInput({ ...withSponsors(s, { signed: all }), facilities: [] }, SAVE_VERSION)).toBeNull();
  });

  it('accepts a sit-down in this slot or an earlier one', async () => {
    const s = await career();
    const now = s.competitions!.calendar!.elapsedIntervals;
    for (const elapsedIntervals of [0, now - 1, now])
      expect(validateInput(withSponsors(s, { lastSitDown: { season: 1, elapsedIntervals } }), SAVE_VERSION)).toBeNull();
  });

  it('needs the part at v58', async () => {
    const s = await career();
    const { sponsors: _s, ...noSponsors } = s.clubLoop;
    expect(validateInput({ ...s, clubLoop: noSponsors }, SAVE_VERSION)).toBe('Invalid save data: club loop.');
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
    expect(validateInput(make(s), SAVE_VERSION)).toBe(`Invalid save data: ${label}.`);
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

it.each([62, 63])('upgrades v%i signed deals for free and rejects future and unsigned renewals', async (version) => {
  const s = await career();
  const { camp: _camp, ...loop } = s.clubLoop;
  const { renewed: _renewed, ...sponsors } = loop.sponsors;
  const { miniMissions: _track, ...before } = s;
  const old = { ...before, version, clubLoop: { ...loop, sponsors: { ...sponsors, signed: ['dazzasUtes'] } } };
  expect(migrateState(old)).toMatchObject({ ok: true, state: { version: SAVE_VERSION, clubLoop: {
    camp: { season: s.season, used: 0, startedAt: null }, sponsors: { renewed: { dazzasUtes: s.season } },
  } } });
  for (const renewed of [{ dazzasUtes: s.season + 1 }, { bigRegs: 1 }, { invalid: 1 }, null])
    expect(migrateState(withSponsors(s, { signed: ['dazzasUtes'], renewed })).ok).toBe(false);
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

  it('imports genuine v64 while preserving mini missions and balances', async () => {
    const s = await purchasedCamp();
    const { camp: _camp, ...loop } = s.clubLoop;
    const { renewed: _renewed, ...sponsors } = loop.sponsors;
    const imported = importSave(JSON.stringify({ ...s, version: 64, clubLoop: { ...loop, sponsors } }));
    if (!imported.ok) throw Error(imported.message);
    expect(imported.state).toEqual({ ...s, version: SAVE_VERSION, clubLoop: { ...s.clubLoop,
      camp: { season: s.season, used: 0, startedAt: null },
      sponsors: { ...sponsors, renewed: { dazzasUtes: s.season } } } });
  });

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

  it('rejects future economy fields before migration without spending, resetting camp or renewing sponsors', async () => {
    const s = await purchasedCamp();
    const kept = new Map(bytes);
    const { camp, ...loop } = s.clubLoop;
    const { renewed, ...sponsors } = loop.sponsors;
    for (const version of [63, 64]) {
      const { miniMissions, ...before } = s;
      const base = { ...before, version, ...(version >= 64 ? { miniMissions } : {}) };
      for (const fields of [
        { ...loop, sponsors, camp }, { ...loop, sponsors, camp: null },
        { ...loop, sponsors: { ...sponsors, renewed } },
        { ...loop, sponsors: { ...sponsors, renewed: null } }, s.clubLoop,
      ]) {
        const text = JSON.stringify({ ...base, clubLoop: fields });
        expect(importSave(text)).toMatchObject({ ok: false, reason: 'corrupt',
          message: expect.stringMatching(/sponsor renewals or camp data from a later format/) });
        expect(installImportedSave(text, 1).ok).toBe(false);
        expect(getState()).toBe(s);
        expect(getState().clubLoop).toMatchObject({ electrolytes: 240, snags: 100,
          camp: { used: 1, startedAt: camp.startedAt }, sponsors: { renewed: {} } });
        expect(bytes).toEqual(kept);
      }
    }
  });
});
