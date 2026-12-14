// Stage 4's saved kit bag (#1006, docs/specs/club-loop-stage-4.md, Save section):
// new careers, the v57 migration, and every shape the save boundary refuses on load
// and on import. Nothing in play reads it yet.
import { beforeEach, describe, expect, it } from 'vitest';
import { exportSave, importSave, installImportedSave, loadSlot, migrateState, MIGRATIONS, writeSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { GEAR_SAVE_VERSION, MISSIONS_SAVE_VERSION } from '../../src/core/saveVersions';
import { createNewGame, getState, openClubLoop, openGear, openMiniMissions, SAVE_VERSION, setState, type GameState, type GearState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { withStage1ClubLoop, withStage3aClubLoop } from '../helpers/clubLoop';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';
import { leagueSlotState } from '../helpers/leagueSlot';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
type Loose = Record<string, unknown>;

/** A career written as v56: the club loop without the kit bag. */
const asV56 = (s: GameState): Loose => ({ ...clone(withStage3aClubLoop(s)), version: MISSIONS_SAVE_VERSION });

describe('a new career', () => {
  it('starts with an empty kit bag', () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(GEAR_SAVE_VERSION);
    expect(MISSIONS_SAVE_VERSION).toBeLessThan(GEAR_SAVE_VERSION);
    expect(openGear(3)).toEqual({ owned: [], worn: {}, season: { season: 3, whiteBootsPaid: 0 } });
    expect(createNewGame('Loop FC', 7).clubLoop.gear).toEqual(openGear(1));
  });

  it('starts a League career the same way', async () => {
    const s = await leagueSlotState();
    expect(s.clubLoop.gear).toEqual(openGear(1));
    // Nothing is saved on the player.
    expect(s.squad.every(p => !('gear' in p))).toBe(true);
  });
});

describe('v57 migration', () => {
  it('follows v56', () => {
    expect(MIGRATIONS.find(m => m.to === GEAR_SAVE_VERSION)?.from).toBe(MISSIONS_SAVE_VERSION);
  });

  it('gives a v56 League career an empty kit bag at its season, and changes nothing else', async () => {
    await leagueCareer();
    for (let i = 0; i < 3; i++) playSlot();
    const s = getState();
    const old = asV56(s);
    const original = JSON.stringify(old);
    const result = migrateState(old);
    if (!result.ok) throw Error(result.message);
    expect(result.state).toEqual(s);
    expect(result.state.clubLoop.gear).toEqual(openGear(s.season));
    expect(JSON.stringify(old)).toBe(original);
  });

  it('migrates a v50 save through every step to the same empty kit bag', () => {
    const { clubLoop: _loop, miniMissions: _track, ...old } = { ...clone(createNewGame('Old', 9)), version: 50, season: 4 };
    const result = migrateState(old);
    if (!result.ok) throw Error(result.message);
    expect(result.state.clubLoop).toEqual(openClubLoop(4, 0));
    expect(result.state.clubLoop.gear).toEqual(openGear(4));
  });

  it('plays on from a migrated save exactly as from the career it came from', async () => {
    await leagueCareer(44);
    for (let i = 0; i < 2; i++) playSlot();
    // A save from before mini missions starts its draw count fresh (#1360 can count a draw by now).
    const s = clone({ ...getState(), miniMissions: openMiniMissions(getState().season) });
    const migrated = migrateState(asV56(s));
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
    // Nothing hands gear out while slots settle.
    expect(fromMigrated.clubLoop.gear).toEqual(openGear(s.season));
    expect(fromMigrated.rngSeed).toBe(fromOriginal.rngSeed);
  });

  it('refuses a kit bag in a save that claims an older format', () => {
    const s = clone(createNewGame('Forged', 9));
    const v56 = { ...asV56(s), clubLoop: { ...(asV56(s).clubLoop as Loose), gear: openGear(1) } };
    expect(migrateState(v56)).toMatchObject({ ok: false, reason: 'corrupt', message: expect.stringMatching(/kit bag from a later format/) });
    expect(validateInput(v56, MISSIONS_SAVE_VERSION)).toBe('Invalid save data: club loop.');
    const v53 = { ...clone(withStage1ClubLoop(s)), version: 53 };
    const forged = { ...v53, clubLoop: { ...v53.clubLoop, gear: openGear(1) } };
    expect(migrateState(forged)).toMatchObject({ ok: false, reason: 'corrupt' });
    expect(validateInput(forged, 53)).toBe('Invalid save data: club loop.');
  });

  it('refuses a League career that claims v56 and already holds the kit bag', async () => {
    await leagueCareer();
    const forged = { ...asV56(getState()), clubLoop: getState().clubLoop };
    expect(migrateState(forged)).toMatchObject({ ok: false, message: expect.stringMatching(/kit bag from a later format/) });
  });
});

/** A League career three slots in, so calendar counts 0 to 3 are this season's past. */
async function career(): Promise<GameState> {
  await leagueCareer();
  for (let i = 0; i < 3; i++) playSlot();
  const s = clone(getState());
  expect(s.competitions!.calendar!.elapsedIntervals).toBe(3);
  return s;
}

function withGear(s: GameState, patch: Partial<GearState> | Loose): Loose {
  return { ...clone(s), clubLoop: { ...s.clubLoop, gear: { ...s.clubLoop.gear, ...patch } } };
}

const item = (extra: Loose = {}): Loose => ({ gearId: 'nogginBucket', season: 1, elapsedIntervals: 2, source: 'openCupTie', ...extra });
const wearer = (s: GameState, i = 0, extra: Loose = {}): Loose => ({ playerId: s.squad[i]!.id, season: 1, elapsedIntervals: 3, ...extra });

/** Two items owned and both worn, by different players. */
function full(s: GameState): Loose {
  return withGear(s, {
    owned: [item(), item({ gearId: 'whiteBoots', source: 'micksInvitational', elapsedIntervals: 3 })],
    worn: { nogginBucket: wearer(s, 0), whiteBoots: wearer(s, 1, { elapsedIntervals: 2 }) },
    season: { season: 1, whiteBootsPaid: 2 },
  });
}

describe('save validation', () => {
  it('accepts a full kit bag: items owned, worn and White Boots paid twice', async () => {
    const s = await career();
    expect(validateInput(full(s), SAVE_VERSION)).toBeNull();
  });

  it('accepts an item from any source, as a Card Week gear card may hand one out', async () => {
    const s = await career();
    expect(validateInput(withGear(s, { owned: [item({ source: 'leagueTitle' })] }), SAVE_VERSION)).toBeNull();
  });

  it('needs the kit bag from v57', async () => {
    const s = await career();
    const { gear: _gear, ...noGear } = s.clubLoop;
    expect(validateInput({ ...s, clubLoop: noGear }, SAVE_VERSION)).toBe('Invalid save data: club loop.');
  });

  it('accepts last season\'s counts later than this season\'s calendar, and last season\'s White Boots count', () => {
    // A career on season 2 with no calendar: this season's count is 0.
    const next = { ...clone(createNewGame('Next FC', 12)), season: 2, miniMissions: openMiniMissions(2) };
    expect(validateInput(withGear(next, { owned: [item({ season: 2, elapsedIntervals: 1 })] }), SAVE_VERSION)).toBe('Invalid save data: gear owned date.');
    expect(validateInput(withGear(next, {
      owned: [item({ elapsedIntervals: 20 })],
      worn: { nogginBucket: wearer(next, 0, { elapsedIntervals: 22 }) },
      season: { season: 1, whiteBootsPaid: 2 },
    }), SAVE_VERSION)).toBeNull();
  });

  type Case = [string, (s: GameState) => Loose, string];
  const cases: Case[] = [
    ['an unknown gear id', s => withGear(s, { owned: [item({ gearId: 'kevsLastPair' })] }), 'gear owned'],
    ['an unknown source', s => withGear(s, { owned: [item({ source: 'bootShop' })] }), 'gear owned'],
    ['an item owned twice', s => withGear(s, { owned: [item(), item({ source: 'leagueTitle' })] }), 'gear owned twice'],
    ['an unknown key on an owned item', s => withGear(s, { owned: [item({ wornBy: 'p1' })] }), 'gear owned'],
    ['an unknown gear id worn', s => withGear(s, { owned: [item()], worn: { kevsLastPair: wearer(s) } }), 'gear worn'],
    ['a worn item that is not owned', s => withGear(s, { owned: [item()], worn: { whiteBoots: wearer(s) } }), 'gear worn not owned'],
    ['a wearer not in the squad', s => withGear(s, { owned: [item()], worn: { nogginBucket: { ...wearer(s), playerId: 'nobody' } } }), 'gear wearer'],
    ['a wearer who is an Academy junior waiting to be signed', s => {
      const junior = { ...s, squad: s.squad.map((p, i) => i === 0 ? { ...p, junior: true } : p) };
      return withGear(junior, { owned: [item()], worn: { nogginBucket: wearer(junior, 0) } });
    }, 'gear wearer'],
    ['two items on one player', s => withGear(s, { owned: [item(), item({ gearId: 'moonBoot', source: 'longInjury' })],
      worn: { nogginBucket: wearer(s, 0), moonBoot: wearer(s, 0) } }), 'gear wearer twice'],
    ['a negative arrival count', s => withGear(s, { owned: [item({ elapsedIntervals: -1 })] }), 'gear owned date'],
    ['a fractional arrival count', s => withGear(s, { owned: [item({ elapsedIntervals: 1.5 })] }), 'gear owned date'],
    ['an arrival count later than the career\'s calendar', s => withGear(s, { owned: [item({ elapsedIntervals: 4 })] }), 'gear owned date'],
    ['an arrival in a later season', s => withGear(s, { owned: [item({ season: 2, elapsedIntervals: 0 })] }), 'gear owned date'],
    ['a negative worn count', s => withGear(s, { owned: [item()], worn: { nogginBucket: wearer(s, 0, { elapsedIntervals: -1 }) } }), 'gear worn date'],
    ['a fractional worn count', s => withGear(s, { owned: [item()], worn: { nogginBucket: wearer(s, 0, { elapsedIntervals: 2.5 }) } }), 'gear worn date'],
    ['a worn count later than the career\'s calendar', s => withGear(s, { owned: [item()], worn: { nogginBucket: wearer(s, 0, { elapsedIntervals: 4 }) } }), 'gear worn date'],
    ['an unknown key on a worn item', s => withGear(s, { owned: [item()], worn: { nogginBucket: wearer(s, 0, { since: 1 }) } }), 'gear worn'],
    ['a White Boots count below 0', s => withGear(s, { season: { season: 1, whiteBootsPaid: -1 } }), 'white boots'],
    ['a White Boots count above 2', s => withGear(s, { season: { season: 1, whiteBootsPaid: 3 } }), 'white boots'],
    ['a fractional White Boots count', s => withGear(s, { season: { season: 1, whiteBootsPaid: 0.5 } }), 'white boots'],
    ['a White Boots count for a later season', s => withGear(s, { season: { season: 2, whiteBootsPaid: 0 } }), 'white boots'],
    ['an unknown key on the kit bag', s => withGear(s, { shop: [] }), 'kit bag'],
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

describe('the kit bag survives the save boundary', () => {
  it.each([
    ['empty', (s: GameState) => s],
    ['full', (s: GameState) => full(s) as unknown as GameState],
  ])('%s, through save, reload, export and import', async (_name, make) => {
    const bag = make(await career());
    expect(writeSlot(1, bag)).toBe(true);
    const loaded = loadSlot(1);
    if (loaded.status !== 'ok') throw Error(JSON.stringify(loaded));
    expect(loaded.state).toEqual(bag);
    const text = exportSave(loaded.state);
    const imported = importSave(text);
    if (!imported.ok) throw Error(imported.message);
    expect(imported.state.clubLoop.gear).toEqual(bag.clubLoop.gear);
    const installed = installImportedSave(text, 2);
    if (!installed.ok) throw Error(installed.message);
    const reloaded = loadSlot(2);
    if (reloaded.status !== 'ok') throw Error(JSON.stringify(reloaded));
    expect(reloaded.state.clubLoop.gear).toEqual(bag.clubLoop.gear);
  });
});
