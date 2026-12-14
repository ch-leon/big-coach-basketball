// Stage 3a's saved missions and the scouts' count (#992, docs/specs/club-loop-stage-3a.md,
// Save section): new careers, the v56 migration, and every shape the save boundary
// refuses on load and on import. No rule reads them yet.
import { beforeEach, describe, expect, it } from 'vitest';
import { exportSave, importSave, installImportedSave, loadSlot, migrateState, MIGRATIONS, writeSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { ACADEMY_CLUB_SAVE_VERSION, MISSIONS_SAVE_VERSION } from '../../src/core/saveVersions';
import { createNewGame, getState, openClubLoop, openMissions, SAVE_VERSION, setState, type GameState, type MissionOut, type MissionsState, openMiniMissions } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { changeCampBooking, currentSkillsCamp } from '../../src/systems/playerAssignments';
import { clubReservations } from '../../src/systems/playerAvailability';
import { withStage1ClubLoop } from '../helpers/clubLoop';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';
import { leagueSlotState } from '../helpers/leagueSlot';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
type Loose = Record<string, unknown>;

/** A career written as v55: the club loop as Stage 1 left it. */
function asV55(s: GameState): Loose {
  return { ...clone(withStage1ClubLoop(s)), version: ACADEMY_CLUB_SAVE_VERSION };
}

describe('a new career', () => {
  it('starts with no offers, nothing out, an empty log and no refreshes used', () => {
    expect(MISSIONS_SAVE_VERSION).toBeLessThan(SAVE_VERSION);
    expect(ACADEMY_CLUB_SAVE_VERSION).toBeLessThan(MISSIONS_SAVE_VERSION);
    expect(openMissions()).toEqual({ offers: [], lastOffered: {}, out: null, log: [] });
    expect(createNewGame('Loop FC', 7).clubLoop).toMatchObject({ electrolytes: 0, smarts: 0, snags: 0,
      lastPaidSlot: { season: 1, elapsedIntervals: 0 }, missions: openMissions(), recruitRefresh: { season: 1, used: 0 } });
  });

  it('starts a League career the same way', async () => {
    const s = await leagueSlotState();
    expect(s.clubLoop.missions).toEqual(openMissions());
    expect(s.clubLoop.recruitRefresh).toEqual({ season: 1, used: 0 });
  });
});

describe('v56 migration', () => {
  it('follows v55', () => {
    expect(MIGRATIONS.find(m => m.to === MISSIONS_SAVE_VERSION)?.from).toBe(ACADEMY_CLUB_SAVE_VERSION);
  });

  it('gives a v55 League career empty missions and the scouts\' count at its season, and changes nothing else', async () => {
    await leagueCareer();
    for (let i = 0; i < 3; i++) playSlot();
    const s = getState();
    const old = { ...asV55(s), clubLoop: { ...asV55(s).clubLoop as Loose, electrolytes: 12, smarts: 7 } };
    const original = JSON.stringify(old);
    const result = migrateState(old);
    if (!result.ok) throw Error(result.message);
    expect(result.state).toEqual({ ...s, clubLoop: { ...s.clubLoop, electrolytes: 12, smarts: 7 } });
    expect(result.state.clubLoop.missions).toEqual(openMissions());
    expect(result.state.clubLoop.recruitRefresh).toEqual({ season: s.season, used: 0 });
    expect(JSON.stringify(old)).toBe(original);
  });

  it('migrates a v50 save through every step to the same empty missions', () => {
    const { clubLoop: _loop, miniMissions: _track, ...old } = { ...clone(createNewGame('Old', 9)), version: 50, season: 4 };
    const result = migrateState(old);
    if (!result.ok) throw Error(result.message);
    expect(result.state.clubLoop).toEqual(openClubLoop(4, 0));
    expect(result.state.clubLoop.recruitRefresh).toEqual({ season: 4, used: 0 });
  });

  it('plays on from a migrated save exactly as from the career it came from', async () => {
    await leagueCareer(44);
    for (let i = 0; i < 2; i++) playSlot();
    // A save from before mini missions starts its draw count fresh (#1360 can count a draw by now).
    const s = clone({ ...getState(), miniMissions: openMiniMissions(getState().season) });
    const migrated = migrateState(asV55(s));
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
    // Nothing is sent and no refresh is used while slots settle. Offers turn up from
    // Week 5 (#996), the same from either save.
    expect(fromMigrated.clubLoop.missions).toMatchObject({ out: null, log: [] });
    expect(fromMigrated.clubLoop.recruitRefresh).toEqual({ season: s.season, used: 0 });
    expect(fromMigrated.rngSeed).toBe(fromOriginal.rngSeed);
  });

  it.each([
    ['missions', { missions: openMissions() }],
    ['the scouts\' count', { recruitRefresh: { season: 1, used: 0 } }],
  ])('refuses %s in a save that claims an older format', (_name, extra) => {
    const s = clone(createNewGame('Forged', 9));
    const loop = { ...(asV55(s).clubLoop as Loose), ...extra };
    for (const version of [ACADEMY_CLUB_SAVE_VERSION, 53]) {
      const forged = { ...asV55(s), version, clubLoop: loop };
      expect(migrateState(forged)).toMatchObject({ ok: false, reason: 'corrupt', message: expect.stringMatching(/missions or the scouts' count from a later format/) });
      expect(validateInput(forged, version)).toBe('Invalid save data: club loop.');
    }
  });

  it('refuses a League career that claims v55 and already holds the new keys', async () => {
    await leagueCareer();
    const forged = { ...asV55(getState()), clubLoop: getState().clubLoop };
    expect(migrateState(forged)).toMatchObject({ ok: false, message: expect.stringMatching(/from a later format/) });
  });
});

/** A League career three slots in, with a player to send. */
async function career(): Promise<GameState> {
  await leagueCareer();
  for (let i = 0; i < 3; i++) playSlot();
  return clone(getState());
}

function withMissions(s: GameState, patch: Partial<MissionsState> | Loose, refresh?: unknown): Loose {
  const loop: Loose = { ...s.clubLoop, missions: { ...s.clubLoop.missions, ...patch } };
  if (refresh !== undefined) loop.recruitRefresh = refresh;
  return { ...clone(s), clubLoop: loop };
}

function out(s: GameState, extra: Partial<MissionOut> | Loose = {}): Loose {
  const player = s.squad[0]!;
  return { missionId: 'bushBus', playerId: player.id, playerName: player.name, season: s.season,
    leftAt: s.competitions!.calendar!.elapsedIntervals, weeksToGo: 2, ask: 'forwards', smartsPaid: 16, ...extra };
}

function receipt(s: GameState, extra: Loose = {}): Loose {
  const player = s.squad[1]!;
  return { missionId: 'roundabout', playerId: player.id, playerName: player.name, season: s.season,
    leftAt: 1, backAt: 2, calledHome: false, reward: { kind: 'cash', amount: 3000 }, ...extra };
}

const offer = (extra: Loose = {}): Loose => ({ missionId: 'roundabout', offeredAt: 3, lapsesAfter: 5, why: 'random', ...extra });

describe('save validation', () => {
  it('accepts a full record: offers, history, one out, receipts and refreshes used', async () => {
    const s = await career();
    const full = withMissions(s, {
      offers: [offer()],
      lastOffered: { roundabout: { season: 1, elapsedIntervals: 3 }, bushBus: { season: 1, elapsedIntervals: 2 } },
      out: out(s),
      log: [receipt(s), receipt(s, { missionId: 'bushBus', calledHome: true, reward: null }),
        receipt(s, { missionId: 'bushBus', reward: { kind: 'recruit', playerId: 'p-found', playerName: 'Bush Recruit' } })],
    }, { season: 1, used: 2 });
    expect(validateInput(full, SAVE_VERSION)).toBeNull();
  });

  it('needs both parts at v56', async () => {
    const s = await career();
    const { missions: _m, ...noMissions } = s.clubLoop;
    const { recruitRefresh: _r, ...noRefresh } = s.clubLoop;
    expect(validateInput({ ...s, clubLoop: noMissions }, SAVE_VERSION)).toBe('Invalid save data: club loop.');
    expect(validateInput({ ...s, clubLoop: noRefresh }, SAVE_VERSION)).toBe('Invalid save data: club loop.');
  });

  type Case = [string, (s: GameState) => Loose, string];
  const cases: Case[] = [
    ['an unknown mission id on an offer', s => withMissions(s, { offers: [offer({ missionId: 'schoolFete' })] }), 'mission offers'],
    ['an unknown mission id out', s => withMissions(s, { out: out(s, { missionId: 'staffCourse' }) }), 'mission out'],
    ['an unknown mission id in the log', s => withMissions(s, { log: [receipt(s, { missionId: 'pubTrivia' })] }), 'mission log'],
    ['an unknown mission id last offered', s => withMissions(s, { lastOffered: { schoolFete: { season: 1, elapsedIntervals: 1 } } }), 'mission last offered'],
    ['an unknown reward kind', s => withMissions(s, { log: [receipt(s, { reward: { kind: 'gear', amount: 40 } })] }), 'mission log'],
    // Supporters are Show and Tell's (#1001), and no other mission's.
    ['a supporters reward on another mission', s => withMissions(s, { log: [receipt(s, { reward: { kind: 'supporters', amount: 40 } })] }), 'mission log'],
    ['an unknown offer reason', s => withMissions(s, { offers: [offer({ why: 'vibes' })] }), 'mission offers'],
    ['two offers for one mission', s => withMissions(s, { offers: [offer(), offer({ offeredAt: 2 })] }), 'mission offers'],
    ['an offer for the mission that is out', s => withMissions(s, { offers: [offer({ missionId: 'bushBus' })], out: out(s) }), 'mission offers'],
    ['a mission out for a player not in the squad', s => withMissions(s, { out: out(s, { playerId: 'nobody' }) }), 'mission player'],
    ['a mission out from another season', s => withMissions(s, { out: out(s, { season: 2 }) }), 'mission out date'],
    ['a weeks-to-go of 0', s => withMissions(s, { out: out(s, { weeksToGo: 0 }) }), 'mission out'],
    ['a weeks-to-go of 3', s => withMissions(s, { out: out(s, { weeksToGo: 3 }) }), 'mission out'],
    ['a negative calendar count', s => withMissions(s, { offers: [offer({ offeredAt: -1 })] }), 'mission offers'],
    ['a fractional calendar count', s => withMissions(s, { out: out(s, { leftAt: 1.5 }) }), 'mission out date'],
    ['a count later than the career\'s calendar', s => withMissions(s, { log: [receipt(s, { backAt: 9 })] }), 'mission log'],
    ['a last-offered count later than the career\'s calendar', s => withMissions(s, { lastOffered: { roundabout: { season: 1, elapsedIntervals: 4 } } }), 'mission last offered'],
    ['an offer that lapses before it turned up', s => withMissions(s, { offers: [offer({ lapsesAfter: 2 })] }), 'mission offers'],
    ['a receipt back before it left', s => withMissions(s, { log: [receipt(s, { leftAt: 2, backAt: 1 })] }), 'mission log'],
    ['a called-home receipt that brought something', s => withMissions(s, { log: [receipt(s, { calledHome: true })] }), 'mission log'],
    ['a receipt from a later season', s => withMissions(s, { log: [receipt(s, { season: 2 })] }), 'mission log'],
    ['a negative used', s => withMissions(s, {}, { season: 1, used: -1 }), 'club loop scouts'],
    ['a fractional used', s => withMissions(s, {}, { season: 1, used: 0.5 }), 'club loop scouts'],
    ['a scouts\' season later than the career\'s', s => withMissions(s, {}, { season: 2, used: 0 }), 'club loop scouts'],
    ['an unknown key on missions', s => withMissions(s, { offered: [] }), 'club loop missions'],
    ['an unknown key on an out mission', s => withMissions(s, { out: out(s, { recruitId: 'x' }) }), 'mission out'],
    ['an unknown ask', s => withMissions(s, { out: out(s, { ask: 'kickers' }) }), 'mission out'],
  ];

  it.each(cases)('refuses %s', async (_name, make, label) => {
    const s = await career();
    expect(validateInput(make(s), SAVE_VERSION)).toBe(`Invalid save data: ${label}.`);
  });

  it('refuses a mission that could not be back before the finals', async () => {
    await leagueCareer();
    while (getState().week < 22) playSlot();
    const at22 = clone(getState());
    expect(validateInput(withMissions(at22, { out: out(at22, { weeksToGo: 2 }) }), SAVE_VERSION)).toBeNull();
    playSlot();
    const at23 = clone(getState());
    expect(at23.week).toBe(23);
    expect(validateInput(withMissions(at23, { out: out(at23, { weeksToGo: 1 }) }), SAVE_VERSION)).toBeNull();
    expect(validateInput(withMissions(at23, { out: out(at23, { weeksToGo: 2 }) }), SAVE_VERSION))
      .toBe('Invalid save data: mission back before the finals.');
  });

  it('refuses a mission out for a player booked on the Skills Camp in a week it covers', async () => {
    await leagueCareer();
    while (getState().week < 4) playSlot();
    const s = getState();
    const camp = currentSkillsCamp(s)!;
    const player = s.squad.find(p => !p.injuredWeeks && !p.suspendedWeeks)!;
    const booked = changeCampBooking(s, camp.id, camp.revision, { kind: 'book', participantId: player.id, focus: null });
    if (!booked.ok) throw Error(booked.message);
    const b = clone(booked.state);
    const send = (weeksToGo: 1 | 2): Loose => withMissions(b, { out: out(b, { playerId: player.id, playerName: player.name, weeksToGo }) });
    // Week 4 alone is clear of the camp; weeks 4 and 5 cover its departure.
    expect(validateInput(send(1), SAVE_VERSION)).toBeNull();
    expect(validateInput(send(2), SAVE_VERSION)).toBe('Invalid save data: mission player booked.');
  });

  it('accepts a mission out now that reservations list it, and still compares it with the camp (#995)', async () => {
    await leagueCareer();
    while (getState().week < 4) playSlot();
    const s = getState();
    const camp = currentSkillsCamp(s)!;
    const [camper, goer] = s.squad.filter(p => !p.injuredWeeks && !p.suspendedWeeks);
    const booked = changeCampBooking(s, camp.id, camp.revision, { kind: 'book', participantId: camper!.id, focus: null });
    if (!booked.ok) throw Error(booked.message);
    const b = clone(booked.state);
    const away = withMissions(b, { out: out(b, { playerId: goer!.id, playerName: goer!.name, weeksToGo: 2 }) });
    // The mission's own reservation is there, covering both weeks, beside the camper's.
    expect(clubReservations(away as unknown as GameState).map(r => [r.playerId, r.title, r.week, r.lastWeek, r.away])).toEqual([
      [camper!.id, 'Skills Camp', 5, 5, false],
      [goer!.id, 'Two Weeks on the Bush Bus', 4, 5, true],
    ]);
    expect(validateInput(away, SAVE_VERSION)).toBeNull();
    expect(validateInput(withMissions(b, { out: out(b, { playerId: camper!.id, playerName: camper!.name, weeksToGo: 2 }) }), SAVE_VERSION))
      .toBe('Invalid save data: mission player booked.');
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
    const full = withMissions(s, { offers: [offer()], lastOffered: { roundabout: { season: 1, elapsedIntervals: 3 } },
      out: out(s), log: [receipt(s)] }, { season: 1, used: 1 }) as unknown as GameState;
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
