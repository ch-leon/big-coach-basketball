// Stage 2's saved supporters and outreach (#984, docs/specs/club-loop-stage-2.md, Save
// section): new careers, the v59 migration, the milestone ladder, the season start, and
// every shape the save boundary refuses on load and on import. No rule reads them yet.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportSave, importSave, installImportedSave, loadSlot, migrateState, MIGRATIONS, writeSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { SPONSORS_SAVE_VERSION, SUPPORTERS_SAVE_VERSION } from '../../src/core/saveVersions';
import { createNewGame, getState, loadState, openClubLoop, openOutreach, openSupporters, SAVE_VERSION, setState, type GameState, openMiniMissions } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { milestonesPassed, SUPPORTER_MILESTONES } from '../../src/data/supporters';
import { previewLeagueEntry } from '../../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../../src/systems/leagueEntryCommit';
import { savedSupporterCount, supporterCount, supporterMilestoneReached } from '../../src/systems/supporters';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { withStage1ClubLoop, withStage3bClubLoop } from '../helpers/clubLoop';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';
import { leagueSlotState } from '../helpers/leagueSlot';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
type Loose = Record<string, unknown>;

/** A career written as v58: the club loop as Stage 3b's sponsors left it. */
const asV58 = (s: GameState): Loose => ({ ...clone(withStage3bClubLoop(s)), version: SPONSORS_SAVE_VERSION });

const fresh = { supporters: { reached: [], seasonStart: 1200 }, outreach: { lastRun: {} } };

describe('the milestone ladder', () => {
  it('is the spec\'s five head counts and gifts, lowest first', () => {
    expect(SUPPORTER_MILESTONES.map(m => [m.id, m.supporters, m.name, m.giftSnags])).toEqual([
      ['regulars', 1350, 'The Hill Has Regulars', 20],
      ['standingRoom', 1500, 'Standing Room Only', 20],
      ['gotASong', 1800, "They've Got a Song Now", 30],
      ['awayBus', 2400, 'The Away Bus Is Full', 40],
      ['wholeTown', 3000, "The Whole Town's Here", 50],
    ]);
  });

  it('marks what a count is at or above', () => {
    expect(milestonesPassed(1200)).toEqual([]);
    expect(milestonesPassed(1350)).toEqual(['regulars']);
    expect(milestonesPassed(1560)).toEqual(['regulars', 'standingRoom']);
    expect(milestonesPassed(3300)).toEqual(['regulars', 'standingRoom', 'gotASong', 'awayBus', 'wholeTown']);
  });

  it('reads a milestone as reached once marked, whatever the count is now', () => {
    const s = createNewGame('Hill FC', 3);
    expect(supporterMilestoneReached(s, 'regulars')).toBe(false);
    const marked = { ...s, reputation: 30, clubLoop: { ...s.clubLoop, supporters: { reached: ['regulars' as const], seasonStart: 1200 } } };
    expect(supporterMilestoneReached(marked, 'regulars')).toBe(true);
    expect(supporterMilestoneReached(marked, 'standingRoom')).toBe(false);
  });
});

describe('a new career', () => {
  it('starts with nothing reached, the season at 1,200 and no outreach run', () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(SUPPORTERS_SAVE_VERSION);
    expect(SPONSORS_SAVE_VERSION).toBeLessThan(SUPPORTERS_SAVE_VERSION);
    expect(openSupporters()).toEqual(fresh.supporters);
    expect(openOutreach()).toEqual(fresh.outreach);
    expect(createNewGame('Loop FC', 7).clubLoop).toMatchObject(fresh);
    expect(openClubLoop(3)).toMatchObject(fresh);
  });

  it('gives each career its own records', () => {
    const a = openClubLoop(1);
    a.supporters.reached.push('regulars');
    a.outreach.lastRun.chaosHour = 2;
    expect(openClubLoop(1)).toMatchObject(fresh);
  });

  it('starts a League career the same way', async () => {
    const s = await leagueSlotState();
    expect(s.clubLoop).toMatchObject(fresh);
  });
});

describe('v59 migration', () => {
  it('follows v58', () => {
    expect(MIGRATIONS.find(m => m.to === SUPPORTERS_SAVE_VERSION)?.from).toBe(SPONSORS_SAVE_VERSION);
  });

  it('gives a v58 League career its passed milestones, the count now as the season start, and nothing else', async () => {
    await leagueCareer();
    for (let i = 0; i < 3; i++) playSlot();
    // 1,560 supporters: past The Hill Has Regulars and Standing Room Only.
    const s = { ...clone(getState()), reputation: 42 };
    expect(supporterCount(s.reputation)).toBe(1560);
    const old = asV58(s);
    const original = JSON.stringify(old);
    const result = migrateState(old);
    if (!result.ok) throw Error(result.message);
    expect(result.state.clubLoop.supporters).toEqual({ reached: ['regulars', 'standingRoom'], seasonStart: 1560 });
    expect(result.state.clubLoop.outreach).toEqual({ lastRun: {} });
    // No gift: the Snags balance stays as saved.
    expect(result.state.clubLoop.snags).toBe(s.clubLoop.snags);
    const { supporters: _a, outreach: _b, ...rest } = result.state.clubLoop;
    const { supporters: _c, outreach: _d, ...was } = s.clubLoop;
    expect(rest).toEqual(was);
    expect({ ...result.state, clubLoop: null }).toEqual({ ...s, clubLoop: null });
    expect(JSON.stringify(old)).toBe(original);
  });

  it('migrates a new club at 1,200 to exactly a new career\'s records', async () => {
    await leagueCareer();
    for (let i = 0; i < 3; i++) playSlot();
    const s = clone(getState());
    const result = migrateState(asV58(s));
    if (!result.ok) throw Error(result.message);
    expect(result.state).toEqual(s);
  });

  it('migrates a v50 save through every step', () => {
    const { clubLoop: _loop, miniMissions: _track, ...old } = { ...clone(createNewGame('Old', 9)), version: 50, season: 4, reputation: 70 };
    const result = migrateState(old);
    if (!result.ok) throw Error(result.message);
    expect(result.state.clubLoop.supporters).toEqual({ reached: ['regulars', 'standingRoom', 'gotASong', 'awayBus'], seasonStart: 2400 });
    expect(result.state.clubLoop.outreach).toEqual({ lastRun: {} });
  });

  it('plays on from a migrated save exactly as from the career it came from', async () => {
    await leagueCareer(44);
    for (let i = 0; i < 2; i++) playSlot();
    // A save from before mini missions starts its draw count fresh (#1360 can count a draw by now).
    const s = clone({ ...getState(), miniMissions: openMiniMissions(getState().season) });
    const migrated = migrateState(asV58(s));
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
    // Nothing changes during play: no milestone marked, no outreach run.
    expect(fromMigrated.clubLoop).toMatchObject(fresh);
  });

  it('refuses supporters or outreach in a save that claims an older format', () => {
    const s = clone(createNewGame('Forged', 9));
    const v58 = asV58(s);
    for (const part of ['supporters', 'outreach'] as const) {
      const forged = { ...v58, clubLoop: { ...(v58.clubLoop as Loose), [part]: s.clubLoop[part] } };
      expect(migrateState(forged)).toMatchObject({ ok: false, reason: 'corrupt',
        message: expect.stringMatching(/supporter milestones or outreach days from a later format/) });
      expect(validateInput(forged, SPONSORS_SAVE_VERSION)).toBe('Invalid save data: club loop.');
    }
    const v53 = { ...clone(withStage1ClubLoop(s)), version: 53 };
    const forged53 = { ...v53, clubLoop: { ...v53.clubLoop, supporters: s.clubLoop.supporters } };
    expect(migrateState(forged53)).toMatchObject({ ok: false, reason: 'corrupt' });
  });
});

describe('the season start', () => {
  it('is the count when the next season is entered', () => {
    const fixture = readFileSync(new URL('../fixtures/saves/league-career/v32-au-next-season-choice.json', import.meta.url), 'utf8');
    const installed = installImportedSave(fixture, 1);
    if (!installed.ok) throw Error(installed.message);
    loadState({ ...installed.state, reputation: 52 });
    const preview = previewLeagueEntry(getState(), getState().competitions!.leagueCareer!.access[0]!.leagueId);
    if (!preview.ok) throw Error(preview.message);
    const entered = confirmLeagueEntry(preview.preview);
    if (!entered.ok) throw Error(entered.message);
    const s = getState();
    expect(s.season).toBe(installed.state.season + 1);
    expect(s.clubLoop.supporters.seasonStart).toBe(savedSupporterCount(s.reputation));
    expect(s.clubLoop.supporters.seasonStart).toBe(300 + 30 * s.reputation);
    expect(validateInput(clone(s) as unknown as Loose, SAVE_VERSION)).toBeNull();
  });

  it('keeps the saved count a possible one for any reputation', () => {
    expect(savedSupporterCount(1)).toBe(330);
    expect(savedSupporterCount(100)).toBe(3300);
    expect(savedSupporterCount(41.6)).toBe(1560);
  });
});

/** A League career three slots in. */
async function career(): Promise<GameState> {
  await leagueCareer();
  for (let i = 0; i < 3; i++) playSlot();
  return clone(getState());
}

function withParts(s: GameState, supporters: Loose | null, outreach: Loose | null = null): Loose {
  return { ...clone(s), clubLoop: { ...s.clubLoop,
    supporters: supporters ? { ...s.clubLoop.supporters, ...supporters } : s.clubLoop.supporters,
    outreach: outreach ? { ...s.clubLoop.outreach, ...outreach } : s.clubLoop.outreach } };
}

describe('save validation', () => {
  it('accepts the fresh records and full ones', async () => {
    const s = await career();
    const now = s.competitions!.calendar!.elapsedIntervals;
    expect(validateInput(clone(s) as unknown as Loose, SAVE_VERSION)).toBeNull();
    const full = withParts(s, { reached: ['regulars', 'standingRoom', 'gotASong', 'awayBus', 'wholeTown'], seasonStart: 3300 },
      { lastRun: { chaosHour: 0, sausageSizzle: now, autographs: now - 1, nanDay: 1, karaoke: 2 } });
    expect(validateInput(full, SAVE_VERSION)).toBeNull();
  });

  it('accepts a count past a milestone not yet marked, a milestone kept after the count fell, and a gap in the ladder', async () => {
    const s = await career();
    expect(validateInput({ ...withParts(s, { reached: [] }), reputation: 90 }, SAVE_VERSION)).toBeNull();
    expect(validateInput({ ...withParts(s, { reached: ['regulars', 'standingRoom'] }), reputation: 1 }, SAVE_VERSION)).toBeNull();
    expect(validateInput(withParts(s, { reached: ['regulars', 'gotASong'] }), SAVE_VERSION)).toBeNull();
    expect(validateInput(withParts(s, { seasonStart: 330 }), SAVE_VERSION)).toBeNull();
  });

  it('needs both parts from v59', async () => {
    const s = await career();
    for (const part of ['supporters', 'outreach'] as const) {
      const { [part]: _gone, ...loop } = s.clubLoop;
      expect(validateInput({ ...s, clubLoop: loop }, SAVE_VERSION)).toBe('Invalid save data: club loop.');
    }
  });

  type Case = [string, (s: GameState) => Loose, string];
  const cases: Case[] = [
    ['an unknown milestone id', s => withParts(s, { reached: ['bigCrowd'] }), 'supporter milestones'],
    ['a repeated milestone', s => withParts(s, { reached: ['regulars', 'regulars'] }), 'supporter milestones order'],
    ['milestones out of ladder order', s => withParts(s, { reached: ['standingRoom', 'regulars'] }), 'supporter milestones order'],
    ['reached that is not a list', s => withParts(s, { reached: 'regulars' }), 'supporter milestones'],
    ['a season start between possible counts', s => withParts(s, { seasonStart: 1210 }), 'supporters season start'],
    ['a season start below 330', s => withParts(s, { seasonStart: 300 }), 'supporters season start'],
    ['a season start above 3,300', s => withParts(s, { seasonStart: 3330 }), 'supporters season start'],
    ['a fractional season start', s => withParts(s, { seasonStart: 1200.5 }), 'supporters season start'],
    ['a missing season start', s => ({ ...clone(s), clubLoop: { ...s.clubLoop, supporters: { reached: [] } } }), 'supporters'],
    ['an extra supporters key', s => withParts(s, { count: 1200 }), 'supporters'],
    ['supporters that is not a record', s => ({ ...clone(s), clubLoop: { ...s.clubLoop, supporters: [] } }), 'supporters'],
    ['an unknown outreach id', s => withParts(s, null, { lastRun: { fanDay: 1 } }), 'outreach last run'],
    ['a negative last run', s => withParts(s, null, { lastRun: { chaosHour: -1 } }), 'outreach last run'],
    ['a fractional last run', s => withParts(s, null, { lastRun: { chaosHour: 1.5 } }), 'outreach last run'],
    ['a last run later than the calendar', s => withParts(s, null, { lastRun: { chaosHour: 99 } }), 'outreach last run'],
    ['a slot-shaped last run', s => withParts(s, null, { lastRun: { chaosHour: { season: 1, elapsedIntervals: 1 } } }), 'outreach last run'],
    ['an extra outreach key', s => withParts(s, null, { days: 1 }), 'outreach'],
    ['outreach that is not a record', s => ({ ...clone(s), clubLoop: { ...s.clubLoop, outreach: [] } }), 'outreach'],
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

describe('the records survive the save boundary', () => {
  it('through save, reload, export and import', async () => {
    const s = await career();
    const full = withParts(s, { reached: ['regulars'], seasonStart: 1380 },
      { lastRun: { chaosHour: 1, sausageSizzle: 2 } }) as unknown as GameState;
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
});
