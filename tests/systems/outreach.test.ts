// Outreach days (#985) on a saved week-6 League career (a home game against the
// Diggers this week): the catalogue, each day's unlock, both waits, the home-game
// rule, too few Snags, the 3,300 top, a milestone a day reaches, the one verified
// save through the active slot, the drill holds, and nothing else moving.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { getState, loadState, newCardWeek, setState, type GameState, type PlacedFacility } from '../../src/core/state';
import { liveMatchKey, slotKey } from '../../src/core/storageKeys';
import { advanceWeek, clearHeldWeek, clearSeasonHooks, clearTickHooks, registerTickHook, weekHeld } from '../../src/core/time';
import { OUTREACH_DAY_IDS, OUTREACH_DAYS, type OutreachDayId } from '../../src/data/outreach';
import { advanceWeekAsTapped, registerAllSystems } from '../../src/qa/soak';
import { homeGameThisWeek, outreachBlockText, outreachOptions, outreachRestWeeks, outreachWaitWeeks, previewOutreach, type OutreachPreview } from '../../src/systems/outreach';
import { captureOutreachPreview, confirmOutreach } from '../../src/systems/outreachCommit';
import { bookCheapestOutreach } from '../../src/qa/personas/policy';
import { parkedLeagueFixture } from '../../src/systems/parkedLeagueFixture';
import { supporterCount } from '../../src/systems/supporters';

const fixture = (path: string) => readFileSync(new URL(`../fixtures/saves/league-career/${path}`, import.meta.url), 'utf8');
const building = (defId: PlacedFacility['defId'], i = 0): PlacedFacility => ({ id: `outreach-${defId}-${i}`, defId, level: 1, x: i * 4, y: 14 });

/** A saved week-6 League career (calendar count 5) with `snags` and `extra` written into the save. */
function setup(snags = 200, extra: (s: GameState) => Partial<GameState> = () => ({})) {
  const bytes = new Map<string, string>();
  const store = {
    getItem: (k: string) => bytes.get(k) ?? null,
    setItem: vi.fn((k: string, v: string) => { bytes.set(k, v); }),
    removeItem: (k: string) => { bytes.delete(k); },
  };
  vi.stubGlobal('localStorage', store);
  __setStorage(store);
  __unlockSaves();
  setActiveSlot(1);
  const result = installImportedSave(fixture('v32-au-week-6.json'), 1);
  if (!result.ok) throw Error(result.message);
  const s = result.state;
  const installed: GameState = { ...s, clubLoop: { ...s.clubLoop, snags }, ...extra(s) };
  const reinstalled = installImportedSave(JSON.stringify(installed), 1);
  if (!reinstalled.ok) throw Error(reinstalled.message);
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('expected the career');
  loadState(loaded.state);
  return { bytes, store };
}

function capture(id: OutreachDayId): OutreachPreview {
  const r = captureOutreachPreview(id);
  if (!r.ok) throw Error(r.message);
  return r.preview;
}

const blockOf = (id: OutreachDayId) => outreachOptions(getState()).find(o => o.day.id === id)!.block;

/** The club's fixture this week, played at the other club's ground instead. */
function awayThisWeek(s: GameState): Partial<GameState> {
  const c = s.competitions!;
  return { competitions: { ...c, instances: c.instances.map(i => ({ ...i, fixtures: i.fixtures.map(f =>
    f.slot === s.week && f.homeId === s.clubId ? { ...f, homeId: f.awayId, awayId: f.homeId } : f) })) } };
}

afterEach(() => {
  clearHeldWeek();
  clearTickHooks();
  clearSeasonHooks();
  bus.clear();
  __setStorage(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the catalogue', () => {
  it('is the spec\'s five days, prices and gains', () => {
    expect(OUTREACH_DAY_IDS.map(id => { const d = OUTREACH_DAYS[id]; return [d.name, d.unlock, d.cost, d.supporters, d.needsHomeGame]; })).toEqual([
      ['Under-9s Chaos Hour', { kind: 'always' }, 36, 30, false],
      ['Sausage Sizzle Open Day', { kind: 'building', building: 'canteen' }, 30, 30, false],
      ['Autographs at the Servo', { kind: 'building', building: 'sponsorBoard' }, 30, 30, false],
      ['Bring Your Nan Day', { kind: 'building', building: 'grandstand' }, 45, 60, true],
      ['Club Song Karaoke Night', { kind: 'milestone', milestone: 'gotASong' }, 20, 30, false],
    ]);
  });
});

describe('what can run', () => {
  it('opens only the Chaos Hour at a club with no buildings', () => {
    setup();
    expect(homeGameThisWeek(getState())).toBe(true);
    expect(outreachOptions(getState()).map(o => [o.day.id, o.block])).toEqual([
      ['chaosHour', null], ['sausageSizzle', { reason: 'locked' }], ['autographs', { reason: 'locked' }],
      ['nanDay', { reason: 'locked' }], ['karaoke', { reason: 'locked' }],
    ]);
    expect(outreachBlockText(OUTREACH_DAYS.sausageSizzle, { reason: 'locked' })).toBe('Needs a Canteen');
    expect(outreachBlockText(OUTREACH_DAYS.karaoke, { reason: 'locked' })).toBe('Needs 1,800 supporters');
  });

  it('opens a building\'s day at any level while any copy is placed, and the Karaoke Night with They\'ve Got a Song Now', () => {
    setup(200, s => ({ facilities: [...s.facilities, building('canteen'), { ...building('sponsorBoard', 1), level: 3 }, building('grandstand', 2)],
      clubLoop: { ...s.clubLoop, snags: 200, supporters: { reached: ['regulars', 'standingRoom', 'gotASong'], seasonStart: 1200 } } }));
    expect(outreachOptions(getState()).every(o => o.block === null)).toBe(true);
    // Kept once reached: the count is back at 1,200 and the Karaoke Night stays open.
    expect(supporterCount(getState().reputation)).toBe(1200);
    setState({ facilities: getState().facilities.filter(f => f.defId !== 'canteen') });
    expect(blockOf('sausageSizzle')).toEqual({ reason: 'locked' });
  });

  it('waits three slots after any day, and rests the same day six', () => {
    setup(200, s => ({ facilities: [...s.facilities, building('canteen')], clubLoop: { ...s.clubLoop, snags: 200, outreach: { lastRun: { chaosHour: 3 } } } }));
    // Calendar count 5: two slots since the Chaos Hour.
    expect(blockOf('sausageSizzle')).toEqual({ reason: 'too-soon', weeks: 1 });
    expect(blockOf('chaosHour')).toEqual({ reason: 'too-soon', weeks: 1 });
    setState({ clubLoop: { ...getState().clubLoop, outreach: { lastRun: { chaosHour: 2 } } } });
    expect(blockOf('sausageSizzle')).toBeNull();
    expect(blockOf('chaosHour')).toEqual({ reason: 'resting', weeks: 3 });
    expect(outreachBlockText(OUTREACH_DAYS.chaosHour, { reason: 'resting', weeks: 3 })).toBe('Resting 3 more weeks');
    setState({ clubLoop: { ...getState().clubLoop, outreach: { lastRun: { chaosHour: 0, sausageSizzle: 1 } } } });
    expect(blockOf('chaosHour')).toEqual({ reason: 'resting', weeks: 1 });
    expect(blockOf('sausageSizzle')).toEqual({ reason: 'resting', weeks: 2 });
  });

  it('counts the wait on the calendar count, which carries on across a season\'s end', () => {
    setup(200, s => ({ facilities: [...s.facilities, building('canteen')] }));
    // A day run on the old season's last slots still counts on the new season's count.
    const s = getState(); const c = s.competitions!;
    const at = (count: number): Partial<GameState> => ({ competitions: { ...c, calendar: { ...c.calendar!, elapsedIntervals: count } } });
    setState({ ...at(27), clubLoop: { ...s.clubLoop, outreach: { lastRun: { chaosHour: 25 } } } });
    expect(outreachWaitWeeks(getState())).toBe(1);
    expect(outreachRestWeeks(getState(), 'chaosHour')).toBe(4);
    setState(at(31));
    expect(outreachWaitWeeks(getState())).toBe(0);
    expect(outreachRestWeeks(getState(), 'chaosHour')).toBe(0);
  });

  it('runs Bring Your Nan Day only in a home week', () => {
    setup(200, s => ({ facilities: [...s.facilities, building('grandstand')] }));
    expect(blockOf('nanDay')).toBeNull();
    setState(awayThisWeek(getState()));
    expect(homeGameThisWeek(getState())).toBe(false);
    expect(blockOf('nanDay')).toEqual({ reason: 'no-home-game' });
    expect(blockOf('chaosHour')).toBeNull();
  });

  it('says how many more Snags a day needs', () => {
    setup(35);
    expect(blockOf('chaosHour')).toEqual({ reason: 'short', need: 1 });
    expect(outreachBlockText(OUTREACH_DAYS.chaosHour, { reason: 'short', need: 1 })).toBe('Need 1 more Snags');
  });

  it('runs nothing at 3,300 supporters', () => {
    setup(200, () => ({ reputation: 100 }));
    expect(outreachOptions(getState()).every(o => o.block?.reason === 'full')).toBe(true);
    expect(captureOutreachPreview('chaosHour')).toMatchObject({ ok: false, reason: 'full' });
  });

  it('a Card Week career runs none', () => {
    setup(200);
    setState({ cardWeek: newCardWeek(5) });
    expect(captureOutreachPreview('chaosHour')).toMatchObject({ ok: false, reason: 'off' });
  });
});

describe('running a day', () => {
  it('adds exactly the previewed supporters, takes the price, marks the day and survives reload', () => {
    setup(40);
    const before = getState();
    const preview = capture('chaosHour');
    expect(preview).toEqual({ dayId: 'chaosHour', at: 5, cost: 36, snagsBefore: 40, snagsAfter: 4,
      supportersBefore: 1200, supportersAfter: 1230, reputationAfter: 31, milestones: [], gift: 0 });
    const result = confirmOutreach(preview);
    expect(result.ok).toBe(true);
    const after = getState();
    expect(supporterCount(after.reputation)).toBe(1230);
    expect(after.clubLoop.snags).toBe(4);
    expect(after.clubLoop.outreach.lastRun).toEqual({ chaosHour: 5 });
    // Supporters only: no cash, morale, players, Protein or Electrolytes.
    expect(after.money).toBe(before.money);
    expect(after.squad).toEqual(before.squad);
    // The radio's sponsor quest counts the day (#1018).
    const counted = { ...before.clubLoop.sponsors, quests: { ...before.clubLoop.sponsors.quests, outreachDays: 1 } };
    expect({ ...after.clubLoop, snags: 0, outreach: null }).toEqual({ ...before.clubLoop, snags: 0, outreach: null, sponsors: counted });
    expect(after.rngSeed).toBe(before.rngSeed);
    expect(validateInput(JSON.parse(JSON.stringify(after)), after.version)).toBeNull();
    const reloaded = loadSlot(1);
    if (reloaded.status !== 'ok') throw Error('expected the saved career');
    expect(reloaded.state.reputation).toBe(31);
    expect(reloaded.state.clubLoop).toEqual(after.clubLoop);
  });

  it('marks a milestone the day reaches and pays its gift once, in the same change', () => {
    // 1,320 supporters: a Nan Day's +60 takes the count to 1,380, past The Hill Has Regulars.
    setup(45, s => ({ reputation: 34, facilities: [...s.facilities, building('grandstand')] }));
    const preview = capture('nanDay');
    expect(preview).toMatchObject({ supportersBefore: 1320, supportersAfter: 1380, gift: 20, snagsAfter: 20,
      milestones: [{ id: 'regulars', giftSnags: 20 }] });
    expect(confirmOutreach(preview).ok).toBe(true);
    expect(getState().clubLoop).toMatchObject({ snags: 20, supporters: { reached: ['regulars'] } });
    const reloaded = loadSlot(1);
    if (reloaded.status !== 'ok') throw Error('expected the saved career');
    expect(reloaded.state.clubLoop.supporters.reached).toEqual(['regulars']);
    // Already reached: the next day past it pays nothing more.
    setState({ competitions: { ...getState().competitions!, calendar: { ...getState().competitions!.calendar!, elapsedIntervals: 11 } } });
    expect(previewOutreach(getState(), 'chaosHour')).toMatchObject({ ok: false, reason: 'short' });
    setState({ clubLoop: { ...getState().clubLoop, snags: 36 } });
    expect(previewOutreach(getState(), 'chaosHour')).toMatchObject({ ok: true, preview: { gift: 0, milestones: [] } });
  });

  it('reaches two milestones at once, kept in ladder order, and stops at 3,300', () => {
    setup(100, s => ({ reputation: 99, facilities: [...s.facilities, building('grandstand')],
      clubLoop: { ...s.clubLoop, snags: 100, supporters: { reached: ['regulars', 'standingRoom', 'gotASong'], seasonStart: 1200 } } }));
    // 3,270: Nan Day's +60 stops at the top, 3,300; The Away Bus Is Full and The Whole Town's Here.
    const preview = capture('nanDay');
    expect(preview).toMatchObject({ supportersAfter: 3300, reputationAfter: 100, gift: 90, snagsAfter: 100 - 45 + 90 });
    expect(preview.milestones.map(m => m.id)).toEqual(['awayBus', 'wholeTown']);
    expect(confirmOutreach(preview).ok).toBe(true);
    expect(getState().clubLoop.supporters.reached).toEqual(['regulars', 'standingRoom', 'gotASong', 'awayBus', 'wholeTown']);
  });

  it('leaves the shared dice and the next match exactly as they were', () => {
    const play = (run: boolean) => {
      setup(40);
      if (run) expect(confirmOutreach(capture('chaosHour')).ok).toBe(true);
      const seed = getState().rngSeed;
      registerAllSystems();
      const finished: Events['match:finished'][] = [];
      const off = bus.on('match:finished', m => { finished.push(m); });
      advanceWeekAsTapped();
      off();
      return { seed, result: finished.map(m => m.result), squad: getState().squad, rngSeed: getState().rngSeed };
    };
    const without = play(false);
    clearHeldWeek(); clearTickHooks(); clearSeasonHooks(); bus.clear();
    const withDay = play(true);
    expect(without.result).toHaveLength(1);
    expect(withDay).toEqual(without);
  }, 30_000);
});

describe('confirming', () => {
  it('a second confirm of the same preview is refused and spends nothing more', () => {
    const { bytes } = setup(200);
    const preview = capture('chaosHour');
    expect(confirmOutreach(preview).ok).toBe(true);
    const saved = bytes.get(slotKey(1));
    const live = getState();
    expect(confirmOutreach(preview)).toMatchObject({ ok: false, reason: 'too-soon' });
    expect(getState()).toBe(live);
    expect(bytes.get(slotKey(1))).toBe(saved);
  });

  it.each(['snags', 'supporters'] as const)('returns the new preview when the %s changed since the preview', change => {
    const { bytes } = setup(100);
    const preview = capture('chaosHour');
    const s = getState();
    if (change === 'snags') setState({ clubLoop: { ...s.clubLoop, snags: 120 } });
    if (change === 'supporters') setState({ reputation: 40 });
    const saved = bytes.get(slotKey(1));
    const live = getState();
    expect(confirmOutreach(preview)).toMatchObject({ ok: false, reason: 'changed' });
    expect(getState()).toBe(live);
    expect(bytes.get(slotKey(1))).toBe(saved);
  });

  it('refuses a preview it did not capture, even when it matches', () => {
    setup(40);
    const copy = JSON.parse(JSON.stringify(capture('chaosHour'))) as OutreachPreview;
    expect(confirmOutreach(copy)).toMatchObject({ ok: false, reason: 'changed' });
    expect(getState().clubLoop.snags).toBe(40);
  });

  it('refuses on confirm when the Snags went since the preview', () => {
    const { bytes } = setup(40);
    const preview = capture('chaosHour');
    setState({ clubLoop: { ...getState().clubLoop, snags: 35 } });
    const saved = bytes.get(slotKey(1));
    expect(confirmOutreach(preview)).toMatchObject({ ok: false, reason: 'short' });
    expect(getState().clubLoop.snags).toBe(35);
    expect(bytes.get(slotKey(1))).toBe(saved);
  });

  it.each(['quota', 'readback', 'source change'] as const)('a failed save (%s) spends nothing and changes nothing', fault => {
    const { bytes, store } = setup(40);
    const original = bytes.get(slotKey(1))!;
    const preview = capture('chaosHour');
    const live = getState();
    store.setItem.mockImplementation((k, v) => {
      if (k === slotKey(1) && v !== original) {
        if (fault === 'quota') throw Error('quota');
        if (fault === 'source change') setState({ clubName: 'Changed while saving' });
        bytes.set(k, fault === 'readback' ? 'damaged bytes' : v);
      } else bytes.set(k, v);
    });
    expect(confirmOutreach(preview)).toMatchObject({ ok: false, reason: 'storage' });
    expect(bytes.get(slotKey(1))).toBe(original);
    expect(getState().clubLoop).toEqual(live.clubLoop);
    expect(getState().reputation).toBe(live.reputation);
  });

  it('the QA coaches book the cheapest day through the same confirm, and report a refused save (#989)', () => {
    const { bytes, store } = setup(40);
    const original = bytes.get(slotKey(1))!;
    store.setItem.mockImplementation((k, v) => {
      if (k === slotKey(1) && v !== original) throw Error('quota');
      bytes.set(k, v);
    });
    expect(bookCheapestOutreach()).toEqual({ refused: expect.stringMatching(/^chaosHour confirm: /) });
    expect(getState().clubLoop.snags).toBe(40);
    store.setItem.mockImplementation((k, v) => { bytes.set(k, v); });
    const before = supporterCount(getState().reputation);
    expect(bookCheapestOutreach()).toEqual({ booked: 'chaosHour' });
    expect(getState().clubLoop.snags).toBe(4);
    expect(supporterCount(getState().reputation)).toBe(before + 30);
    expect(bookCheapestOutreach()).toBeNull();
  });

  it('refuses confirm while a slot is settling', () => {
    setup(40);
    const preview = capture('chaosHour');
    const attempted = vi.fn();
    registerTickHook('outreach-in-interval', 0, ctx => {
      attempted(weekHeld(), confirmOutreach(preview));
      ctx.hold!();
    });
    advanceWeek();
    expect(attempted).toHaveBeenCalledWith(false, expect.objectContaining({ ok: false, reason: 'held' }));
    clearHeldWeek();
    expect(getState().clubLoop.snags).toBe(40);
  });

  it('refuses confirm while a parked match owns the career', () => {
    const { bytes } = setup(40);
    const preview = capture('chaosHour');
    bytes.set(liveMatchKey(1), fixture('live-matches/v32-au-week-6.json'));
    expect(parkedLeagueFixture(getState())).toBe(true);
    const saved = bytes.get(slotKey(1));
    expect(confirmOutreach(preview)).toMatchObject({ ok: false, reason: 'held', message: expect.stringContaining('outreach') });
    expect(bytes.get(slotKey(1))).toBe(saved);
    expect(getState().clubLoop.snags).toBe(40);
  });
});
